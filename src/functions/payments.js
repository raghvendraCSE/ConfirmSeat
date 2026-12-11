// ConfirmSeat — server-side payments (NEW FILE: src/functions/payments.js)
//
// Add to the END of src/functions/index.js:
//     Object.assign(exports, require("./payments"));
// (index.js already calls initializeApp(), so require this after that line.)
//
// One-time setup (needs the Firebase Blaze plan):
//   firebase functions:secrets:set RAZORPAY_KEY_ID
//   firebase functions:secrets:set RAZORPAY_KEY_SECRET
//   Razorpay dashboard -> Settings -> Payment capture: automatic.
//
// What this closes:
//   * P0 #3  The client can no longer invent a "pay_..." id. The booking /
//            activation is written HERE, after the Razorpay signature of
//            (order_id|payment_id) is verified with the secret key.
//   * P0 #4  The fare is computed on the server; the client sends no amounts.
//   * P0 #5  Refund amount comes from a fixed formula and the money is moved
//            by the Razorpay refund API, not just recorded.
//
// NOT TESTED against a live Razorpay account — run it in test mode
// (rzp_test_ keys) end to end before you switch to live keys.

const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onDocumentUpdated } = require("firebase-functions/v2/firestore");
const { defineSecret } = require("firebase-functions/params");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const crypto = require("crypto");

const REGION = "asia-south1";
const KEY_ID = defineSecret("RAZORPAY_KEY_ID");
const KEY_SECRET = defineSecret("RAZORPAY_KEY_SECRET");
const SECRETS = [KEY_ID, KEY_SECRET];

const ADVANCE_PER_SEAT = 20; // rupees
const ACTIVATION_RUPEES = 49;
const ACTIVATION_MS = 24 * 60 * 60 * 1000;

// Keep identical to AUTHORIZED_STOPS in src/data/seedData.js.
const STOPS = {
  LKO: { km: 0, seq: 0 }, BBK: { km: 38, seq: 1 }, AMH: { km: 82, seq: 2 },
  SLN: { km: 124, seq: 3 }, AYD: { km: 168, seq: 4 }, AKB: { km: 215, seq: 5 },
  AZM: { km: 278, seq: 6 }, MAU: { km: 312, seq: 7 }, GZP: { km: 341, seq: 8 },
  TND: { km: 341, seq: 9 },
};

// Same formula as calculateFare() in bookingLogic.js.
function perSeatFare(trip, originId, destId) {
  const o = STOPS[originId];
  const d = STOPS[destId];
  if (!o || !d || d.seq <= o.seq) throw new HttpsError("invalid-argument", "Invalid route.");
  const raw = Math.abs(d.km - o.km) * (Number(trip.farePerKm) || 1.2) + (Number(trip.baseFare) || 50);
  return Math.round(raw / 10) * 10;
}

function requireVerified(request) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Please sign in.");
  if (request.auth.token.email_verified !== true) {
    throw new HttpsError("permission-denied", "Verified email is required.");
  }
  return request.auth.uid;
}

async function rzp(path, body) {
  const basic = Buffer.from(`${KEY_ID.value()}:${KEY_SECRET.value()}`).toString("base64");
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error("Razorpay error", path, res.status, json?.error);
    throw new HttpsError("internal", json?.error?.description || "Payment provider error.");
  }
  return json;
}

function validSignature(orderId, paymentId, signature) {
  if (![orderId, paymentId, signature].every((v) => typeof v === "string" && v)) return false;
  const expected = crypto
    .createHmac("sha256", KEY_SECRET.value())
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function operatorIsActive(db, operatorId) {
  if (!operatorId) return true;
  const snap = await db.doc(`operatorStatus/${operatorId}`).get();
  return snap.exists && Number(snap.data().activeUntil) > Date.now();
}

// ---------------------------------------------------------------------------
// 1) createPaymentOrder — the server decides the amount and creates the order.
//    data: { purpose: "ADVANCE", tripId, seats:[int], originId, destinationId }
//       or { purpose: "ACTIVATION" }
// ---------------------------------------------------------------------------
exports.createPaymentOrder = onCall(
  { region: REGION, secrets: SECRETS, timeoutSeconds: 30 },
  async (request) => {
    const uid = requireVerified(request);
    const db = getFirestore();
    const d = request.data || {};
    let amountRupees;
    const record = { uid, purpose: d.purpose, status: "CREATED", createdAt: FieldValue.serverTimestamp() };

    if (d.purpose === "ACTIVATION") {
      const app = await db.doc(`operatorApplications/${uid}`).get();
      if (!app.exists || app.data().status !== "APPROVED") {
        throw new HttpsError("permission-denied", "Only approved operators can activate.");
      }
      amountRupees = ACTIVATION_RUPEES;
    } else if (d.purpose === "ADVANCE") {
      const seats = d.seats;
      if (!Array.isArray(seats) || !seats.length || seats.length > 12 ||
          !seats.every((s) => Number.isInteger(s) && s > 0) || new Set(seats).size !== seats.length) {
        throw new HttpsError("invalid-argument", "Invalid seats.");
      }
      const tripSnap = await db.doc(`trips/${String(d.tripId)}`).get();
      if (!tripSnap.exists || tripSnap.data().status !== "SCHEDULED") {
        throw new HttpsError("failed-precondition", "Trip is not open for booking.");
      }
      const trip = tripSnap.data();
      const veh = await db.doc(`vehicles/${trip.vehicleId}`).get();
      if (!veh.exists || veh.data().status !== "APPROVED" || veh.data().operatorId !== trip.operatorId) {
        throw new HttpsError("failed-precondition", "Vehicle is not approved.");
      }
      if (Math.max(...seats) > Number(veh.data().approvedCapacity)) {
        throw new HttpsError("invalid-argument", "Seat number exceeds vehicle capacity.");
      }
      if (!(await operatorIsActive(db, trip.operatorId))) {
        throw new HttpsError("failed-precondition", "Operator is not active.");
      }
      perSeatFare(trip, d.originId, d.destinationId); // validates the route
      amountRupees = ADVANCE_PER_SEAT * seats.length;
      Object.assign(record, {
        tripId: tripSnap.id, seats, originId: d.originId, destinationId: d.destinationId,
      });
    } else {
      throw new HttpsError("invalid-argument", "Unknown purpose.");
    }

    const order = await rzp("/orders", {
      amount: amountRupees * 100,
      currency: "INR",
      receipt: `${d.purpose.slice(0, 3)}-${uid.slice(0, 8)}-${Date.now()}`.slice(0, 40),
      notes: { uid, purpose: d.purpose, tripId: record.tripId || "" },
    });
    await db.doc(`paymentOrders/${order.id}`).set({ ...record, amountRupees });
    return { orderId: order.id, amountPaise: order.amount, keyId: KEY_ID.value() };
  }
);

// ---------------------------------------------------------------------------
// 2) confirmPayment — verifies the signature, then writes the booking (or the
//    operator activation) with the Admin SDK. Idempotent per order.
//    data: { razorpay_order_id, razorpay_payment_id, razorpay_signature,
//            passenger: { fullName, phone, email } }
// ---------------------------------------------------------------------------
exports.confirmPayment = onCall(
  { region: REGION, secrets: SECRETS, timeoutSeconds: 60 },
  async (request) => {
    const uid = requireVerified(request);
    const db = getFirestore();
    const {
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
      passenger = {},
    } = request.data || {};

    if (!validSignature(orderId, paymentId, signature)) {
      throw new HttpsError("permission-denied", "Payment signature is invalid.");
    }

    const orderRef = db.doc(`paymentOrders/${orderId}`);
    let refundNeeded = false;

    const result = await db.runTransaction(async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) throw new HttpsError("not-found", "Unknown order.");
      const order = orderSnap.data();
      if (order.uid !== uid) throw new HttpsError("permission-denied", "Not your order.");
      if (order.status === "USED") return { already: true, bookingId: order.bookingId || null };
      if (order.status !== "CREATED") throw new HttpsError("failed-precondition", "Order cannot be used.");

      if (order.purpose === "ACTIVATION") {
        const app = await tx.get(db.doc(`operatorApplications/${uid}`));
        if (!app.exists || app.data().status !== "APPROVED") {
          throw new HttpsError("permission-denied", "Operator is not approved.");
        }
        const activeUntil = Date.now() + ACTIVATION_MS;
        tx.set(db.doc(`operatorStatus/${uid}`), {
          operatorId: uid,
          activeUntil,
          businessName: app.data().operatorProfile?.businessName || "",
          razorpayPaymentId: paymentId,
          updatedAt: FieldValue.serverTimestamp(),
        }, { merge: true });
        tx.update(orderRef, { status: "USED", paymentId, usedAt: FieldValue.serverTimestamp() });
        return { activeUntil };
      }

      // ADVANCE
      const tripRef = db.doc(`trips/${order.tripId}`);
      const mapRef = db.doc(`seatMaps/${order.tripId}`);
      const [tripSnap, mapSnap] = await Promise.all([tx.get(tripRef), tx.get(mapRef)]);
      const trip = tripSnap.data();
      const fromSeq = STOPS[order.originId].seq;
      const toSeq = STOPS[order.destinationId].seq;
      const keys = [];
      order.seats.forEach((s) => { for (let u = fromSeq; u < toSeq; u += 1) keys.push(`${s}_${u}`); });
      const claims = mapSnap.exists ? mapSnap.data().claims || {} : {};
      const stillValid =
        tripSnap.exists && trip.status === "SCHEDULED" &&
        !keys.some((k) => Object.prototype.hasOwnProperty.call(claims, k));
      if (!stillValid) {
        tx.update(orderRef, { status: "NEEDS_REFUND", paymentId });
        refundNeeded = true;
        return null;
      }

      const bookingId = "CS-" + crypto.randomBytes(5).toString("hex").toUpperCase();
      const totalFare = perSeatFare(trip, order.originId, order.destinationId) * order.seats.length;
      const advancePaid = ADVANCE_PER_SEAT * order.seats.length;
      const booking = {
        id: bookingId,
        passengerId: uid,
        operatorId: trip.operatorId || "",
        tripId: order.tripId,
        vehicleId: trip.vehicleId,
        passengerName: String(passenger.fullName || "").slice(0, 80),
        passengerPhone: String(passenger.phone || "").slice(0, 20),
        passengerEmail: String(passenger.email || "").slice(0, 120),
        seats: order.seats,
        originId: order.originId,
        destinationId: order.destinationId,
        originSeq: fromSeq,
        destSeq: toSeq,
        totalFare,
        advancePaid,
        balanceDue: totalFare - advancePaid,
        paymentStatus: "ADVANCE_PAID",
        balanceStatus: "PENDING",
        balanceMethod: trip.acceptedPaymentMethods === "APP" ? "APP" : "ON_BOARD",
        operatorReportedCollected: false,
        bookingTime: new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().replace("T", " ").substring(0, 16),
        groupSize: order.seats.length,
        razorpayPaymentId: paymentId,
        paymentMode: "RAZORPAY",
        status: "CONFIRMED",
        utr: "",
        cashCollected: false,
        updatedAt: FieldValue.serverTimestamp(),
      };
      const claimMap = {};
      keys.forEach((k) => { claimMap[k] = bookingId; });
      tx.set(db.doc(`bookings/${bookingId}`), booking);
      // set+merge deep-merges the nested claims map, so other claims survive.
      tx.set(mapRef, {
        tripId: order.tripId, claims: claimMap, lastBookingId: bookingId,
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
      tx.update(orderRef, { status: "USED", paymentId, bookingId, usedAt: FieldValue.serverTimestamp() });
      return { bookingId, booking: { ...booking, updatedAt: undefined } };
    });

    if (refundNeeded) {
      try {
        const o = (await orderRef.get()).data();
        await rzp(`/payments/${paymentId}/refund`, { amount: o.amountRupees * 100, notes: { reason: "seat unavailable", orderId } });
        await orderRef.update({ status: "REFUNDED" });
      } catch (e) {
        console.error("AUTO-REFUND FAILED — refund manually", { orderId, paymentId });
      }
      // Seat was taken by someone else: free this passenger's temporary hold
      // so the seats are immediately bookable by others (Batch 1).
      await releaseSeatHold(db, (await orderRef.get()).data().tripId, uid);
      throw new HttpsError("failed-precondition", "SEAT_ALREADY_BOOKED_REFUNDED");
    }
    return result;
  }
);

// ---------------------------------------------------------------------------
// 3) Refund money when a RAZORPAY booking is cancelled. The refund amount is
//    pinned by firestore rules to max(0, advance - ₹10 x seats); this trigger
//    moves the money exactly once.
// ---------------------------------------------------------------------------
exports.refundCancelledBooking = onDocumentUpdated(
  { document: "bookings/{bookingId}", region: REGION, secrets: SECRETS },
  async (event) => {
    const before = event.data.before.data();
    const after = event.data.after.data();
    if (before.status === "CANCELLED" || after.status !== "CANCELLED") return;
    if (after.paymentMode !== "RAZORPAY" || !after.razorpayPaymentId) return;
    const amount = Number(after.refundAmount) || 0;
    if (amount <= 0) return;

    const db = getFirestore();
    const ref = event.data.after.ref;
    const claimed = await db.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (s.data().refundStatus) return false;
      tx.update(ref, { refundStatus: "PROCESSING" });
      return true;
    });
    if (!claimed) return;
    try {
      const r = await rzp(`/payments/${after.razorpayPaymentId}/refund`, {
        amount: amount * 100,
        notes: { bookingId: event.params.bookingId },
      });
      await ref.update({ refundStatus: "REFUNDED", refundId: r.id });
    } catch (e) {
      await ref.update({ refundStatus: "FAILED" });
    }
  }
);

// ---------------------------------------------------------------------------
// 4) Seat-lock release on payment failure / abandonment (added 12 Dec 2026,
//    Batch 1 — the Claude reference did not cover this).
//
//    Temporary holds live in seatLocks/{tripId}.holds.{uid} (see
//    src/lib/seatLocks.js) with a 10-minute TTL. When a Razorpay order
//    fails, expires, or the passenger abandons checkout, the hold would
//    otherwise block that seat for other passengers until the TTL runs out.
//    This callable releases ONLY the caller's own hold, and only while the
//    order has not been USED (a USED order means the seats are confirmed
//    claims in seatMaps, which must never be released here).
//    Server-side only; no client change. Best-effort: a missing lock doc
//    (already expired / never created) is a successful no-op.
// ---------------------------------------------------------------------------
async function releaseSeatHold(db, tripId, uid) {
  if (!tripId || !uid) return false;
  try {
    await db.doc(`seatLocks/${tripId}`).update({
      [`holds.${uid}`]: FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return true;
  } catch (e) {
    // not-found = nothing was held; anything else is logged, not fatal.
    if (e.code !== 5 && e.code !== "not-found") console.error("releaseSeatHold failed", { tripId, uid, code: e.code });
    return false;
  }
}

exports.releaseSeatLockForOrder = onCall(
  { region: REGION, timeoutSeconds: 30 },
  async (request) => {
    const uid = requireVerified(request);
    const db = getFirestore();
    const orderId = request.data?.orderId;
    if (typeof orderId !== "string" || !orderId) {
      throw new HttpsError("invalid-argument", "orderId is required.");
    }
    const orderSnap = await db.doc(`paymentOrders/${orderId}`).get();
    if (!orderSnap.exists) throw new HttpsError("not-found", "Unknown order.");
    const order = orderSnap.data();
    if (order.uid !== uid) throw new HttpsError("permission-denied", "Not your order.");
    if (order.status === "USED") {
      throw new HttpsError("failed-precondition", "Order already used; seats are confirmed.");
    }
    const released = await releaseSeatHold(db, order.tripId, uid);
    return { released, tripId: order.tripId || null };
  }
);
