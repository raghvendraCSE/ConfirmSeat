const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");

initializeApp();
const db = getFirestore();

// Server-side Razorpay payments (Batch 1, 12 Dec 2026): createOrder,
// signature verify, webhook-free confirm, refunds, seat-lock release.
// Secrets RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET stay in Secret Manager;
// nothing is deployed until the Blaze plan is enabled.
if (process.env.ENABLE_PAYMENTS === "1") Object.assign(exports, require("./payments"));

// Trip-change alerts + operator-cancel reconciliation (13 Dec 2026):
// onTripChanged cancels bookings on operator cancel, sends FCM push
// (free) and WhatsApp (Meta Cloud API, only when its secrets are set).
// Same deploy note as payments: nothing runs until functions deploy.
if (process.env.ENABLE_NOTIFICATIONS === "1") Object.assign(exports, require("./notifications"));
if (process.env.ENABLE_RC === "1") Object.assign(exports, require("./rc"));
Object.assign(exports, require("./ocr"));

const REGION = "asia-south1";
const TIME_ZONE = "Asia/Kolkata";

function parseDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split("-").map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  return { y, m, d };
}

function parseTime(value) {
  if (typeof value !== "string" || !/^\d{2}:\d{2}$/.test(value)) return null;
  const [hour, minute] = value.split(":").map(Number);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

function localIndiaDateTime(dateString, timeString, nextDay = false) {
  const date = parseDate(dateString);
  const time = parseTime(timeString);
  if (!date || !time) return null;

  const utcBase = new Date(Date.UTC(date.y, date.m - 1, date.d + (nextDay ? 1 : 0)));
  const y = utcBase.getUTCFullYear();
  const m = String(utcBase.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utcBase.getUTCDate()).padStart(2, "0");
  // India is UTC+05:30; explicit offset avoids dependence on host timezone.
  return new Date(`${y}-${m}-${d}T${String(time.hour).padStart(2, "0")}:${String(time.minute).padStart(2, "0")}:00+05:30`);
}

function tripArrivalUtc(trip) {
  const departure = parseTime(trip.departureTime);
  const arrival = parseTime(trip.estimatedArrivalTime);
  if (!parseDate(trip.date) || !departure || !arrival) return null;
  const nextDay =
    arrival.hour * 60 + arrival.minute <
    departure.hour * 60 + departure.minute;
  return localIndiaDateTime(trip.date, trip.estimatedArrivalTime, nextDay);
}

exports.updateTripLifecycle = onSchedule(
  {
    schedule: "every 5 minutes",
    timeZone: TIME_ZONE,
    region: REGION,
    timeoutSeconds: 300,
    memory: "256MiB",
  },
  async () => {
    const now = new Date(); // trusted Cloud Functions server clock
    const indiaParts = new Intl.DateTimeFormat("en-CA", {
      timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
    }).format(now);

    const scheduled = await db.collection("trips")
      .where("status", "==", "SCHEDULED")
      .where("date", "<=", indiaParts)
      .get();

    let expired = 0;
    let invalid = 0;

    for (const item of scheduled.docs) {
      const trip = item.data();
      const departure = localIndiaDateTime(trip.date, trip.departureTime);
      if (!departure) { invalid += 1; continue; }
      if (now < departure) continue;

      const changed = await db.runTransaction(async (tx) => {
        const fresh = await tx.get(item.ref);
        if (!fresh.exists || fresh.data().status !== "SCHEDULED") return false;
        tx.update(item.ref, {
          status: "EXPIRED",
          expiredAt: FieldValue.serverTimestamp(),
        });
        return true;
      });
      if (changed) expired += 1;
    }

    const active = await db.collection("trips")
      .where("status", "==", "IN_PROGRESS")
      .get();

    let awaiting = 0;
    for (const item of active.docs) {
      const trip = item.data();
      const arrival = tripArrivalUtc(trip);
      if (!arrival) { invalid += 1; continue; }
      if (now < arrival) continue;

      const changed = await db.runTransaction(async (tx) => {
        const fresh = await tx.get(item.ref);
        if (!fresh.exists || fresh.data().status !== "IN_PROGRESS") return false;
        tx.update(item.ref, {
          status: "AWAITING_COMPLETION",
          arrivalReachedAt: FieldValue.serverTimestamp(),
        });
        return true;
      });
      if (changed) awaiting += 1;
    }

    console.log("Trip lifecycle update", {
      expired,
      awaitingCompletion: awaiting,
      invalidSchedules: invalid,
      serverTime: now.toISOString(),
      indiaDate: indiaParts,
    });
  }
);

exports.confirmTripCompletion = onCall(
  { region: REGION, timeoutSeconds: 60, memory: "256MiB" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Please sign in.");
    }
    if (request.auth.token.email_verified !== true) {
      throw new HttpsError("permission-denied", "Verified email is required.");
    }

    const tripId = request.data?.tripId;
    if (typeof tripId !== "string" || !tripId.trim()) {
      throw new HttpsError("invalid-argument", "A valid trip ID is required.");
    }

    const ref = db.collection("trips").doc(tripId);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new HttpsError("not-found", "Trip not found.");

      const trip = snap.data();
      if (trip.operatorId !== request.auth.uid) {
        throw new HttpsError("permission-denied", "Only the assigned operator can complete this trip.");
      }
      if (trip.status !== "AWAITING_COMPLETION") {
        throw new HttpsError("failed-precondition", "Trip is not awaiting completion confirmation.");
      }

      const arrival = tripArrivalUtc(trip);
      if (!arrival) {
        throw new HttpsError("failed-precondition", "Trip date or estimated arrival time is invalid.");
      }
      if (new Date() < arrival) {
        throw new HttpsError("failed-precondition", "Estimated arrival time has not passed yet.");
      }

      tx.update(ref, {
        status: "COMPLETED",
        completedAt: FieldValue.serverTimestamp(),
        completedBy: request.auth.uid,
      });
    });

    return { success: true, tripId };
  }
);
