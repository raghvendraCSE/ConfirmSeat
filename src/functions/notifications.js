// ConfirmSeats — trip-change alerts + operator-cancel reconciliation
// (13 Dec 2026, passenger High-5 work).
//
// WATCH: onTripChanged fires on every trips/{tripId} update (Cloud
// Functions v2, asia-south1). It does three things the client cannot do
// reliably on its own:
//
// 1. OPERATOR CANCEL: when a trip becomes CANCELLED, every CONFIRMED
//    booking on it is cancelled too, with the FULL advance refunded
//    (policy: 100% on operator cancel; CASH bookings paid nothing, so
//    their refund is 0), refundStatus INITIATED, and the seat claims
//    released so the seats return to inventory. The passenger's My
//    Bookings view also reconciles this client-side (App.jsx) until
//    functions are deployed — either path reaching the booking first is
//    fine; the second one finds nothing left to cancel.
//
// 2. PUSH (free): FCM multicast to the booked passengers' tokens
//    (fcmTokens/{uid}, written by the client opt-in). FCM sending is a
//    no-cost Firebase product — no per-message charge.
//
// 3. WHATSAPP (paid, ~₹0.115/message + GST at Meta India rates):
//    utility-template messages via the Meta WhatsApp Cloud API. Runs
//    ONLY when the owner has set the secrets (firebase
//    functions:secrets:set WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID /
//    WHATSAPP_TEMPLATE_TRIP_UPDATE). The template must exist and be
//    APPROVED in Meta, with ONE body parameter {{1}} holding the full
//    update text. No provider is picked here and no money is spent
//    until the owner configures it — without secrets this step is
//    skipped and logged, nothing fails.
//
// DEPLOY NOTE: Cloud Functions are currently UNDEPLOYED. Nothing in
// this file runs until the owner deploys functions (needs the Razorpay
// keys for the payments module in the same codebase — see index.js).
// Until then the banner (TripStatusBanner.jsx) still shows every change
// immediately from the trip doc, and the client-side reconciliation in
// App.jsx moves the booking out of CONFIRMED.
const { onDocumentUpdated } = require("firebase-functions/v2/firestore");
const { defineSecret } = require("firebase-functions/params");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

const REGION = "asia-south1";

const WHATSAPP_TOKEN = defineSecret("WHATSAPP_TOKEN");
const WHATSAPP_PHONE_NUMBER_ID = defineSecret("WHATSAPP_PHONE_NUMBER_ID");
const WHATSAPP_TEMPLATE_TRIP_UPDATE = defineSecret(
  "WHATSAPP_TEMPLATE_TRIP_UPDATE",
);

// Claim keys mirror src/lib/seatLocks.js seatClaimKeys(): one key per
// seat per route-segment unit, "<seat>_<unit>", units originSeq..destSeq-1.
function seatClaimKeys(seats, originSeq, destSeq) {
  const keys = [];
  (seats || []).forEach((seat) => {
    for (let unit = originSeq; unit < destSeq; unit += 1) {
      keys.push(`${seat}_${unit}`);
    }
  });
  return keys;
}

function normalizeIndianPhone(raw) {
  if (raw == null) return null;
  const digits = String(raw).replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return digits;
  return null;
}

async function getConfirmedPassengers(db, tripId) {
  const snap = await db
    .collection("bookings")
    .where("tripId", "==", tripId)
    .where("status", "==", "CONFIRMED")
    .get();
  return snap.docs.map((d) => ({ id: d.id, ref: d.ref, ...d.data() }));
}

// Cancel every CONFIRMED booking on a cancelled trip: full advance
// refund (0 for CASH), refund marked INITIATED, seat claims released.
async function cancelBookingsForTrip(db, tripId, passengers) {
  if (!passengers.length) return 0;
  const mapRef = db.collection("seatMaps").doc(tripId);
  const mapSnap = await mapRef.get();
  const claims = mapSnap.exists ? mapSnap.data().claims || {} : {};
  let cancelled = 0;
  for (const booking of passengers) {
    const refundAmount =
      booking.paymentMode === "CASH"
        ? 0
        : Math.max(0, booking.advancePaid || 0);
    await booking.ref.update({
      status: "CANCELLED",
      refundAmount,
      refundStatus: "INITIATED",
      cancelledByOperator: true,
      cancelledAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    const keys = seatClaimKeys(
      booking.seats,
      booking.originSeq,
      booking.destSeq,
    ).filter((key) => claims[key] === booking.id);
    if (keys.length) {
      const release = {
        lastBookingId: booking.id,
        updatedAt: FieldValue.serverTimestamp(),
      };
      keys.forEach((key) => {
        release[`claims.${key}`] = FieldValue.delete();
      });
      await mapRef.update(release);
    }
    cancelled += 1;
  }
  return cancelled;
}

async function sendPush(db, passengers, title, body, type, tripId) {
  const tokens = [];
  for (const booking of passengers) {
    if (!booking.passengerId) continue;
    const tokenDoc = await db
      .collection("fcmTokens")
      .doc(String(booking.passengerId))
      .get();
    if (tokenDoc.exists) {
      const list = tokenDoc.data().tokens || [];
      list.forEach((token) => {
        if (typeof token === "string" && token) tokens.push(token);
      });
    }
  }
  if (!tokens.length) {
    console.log("onTripChanged: no FCM tokens for trip", tripId);
    return 0;
  }
  const response = await getMessaging().sendEachForMulticast({
    tokens,
    notification: { title, body },
    data: { tripId: String(tripId), type },
  });
  console.log("onTripChanged: FCM sent", {
    tripId,
    success: response.successCount,
    failure: response.failureCount,
  });
  return response.successCount;
}

async function sendWhatsApp(passengers, text) {
  let token;
  let phoneNumberId;
  let templateName;
  try {
    token = WHATSAPP_TOKEN.value();
    phoneNumberId = WHATSAPP_PHONE_NUMBER_ID.value();
    templateName = WHATSAPP_TEMPLATE_TRIP_UPDATE.value() || "trip_update";
  } catch {
    console.log("onTripChanged: WhatsApp secrets not set — skipping.");
    return 0;
  }
  if (!token || !phoneNumberId) {
    console.log("onTripChanged: WhatsApp secrets empty — skipping.");
    return 0;
  }
  let sent = 0;
  for (const booking of passengers) {
    const to = normalizeIndianPhone(booking.passengerPhone);
    if (!to) continue;
    try {
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to,
            type: "template",
            template: {
              name: templateName,
              language: { code: "en" },
              components: [
                {
                  type: "body",
                  parameters: [{ type: "text", text }],
                },
              ],
            },
          }),
        },
      );
      if (res.ok) sent += 1;
      else console.warn("onTripChanged: WhatsApp send failed", await res.text());
    } catch (error) {
      console.warn("onTripChanged: WhatsApp send error", error.message);
    }
  }
  console.log("onTripChanged: WhatsApp sent", { sent });
  return sent;
}

exports.onTripChanged = onDocumentUpdated(
  { document: "trips/{tripId}", region: REGION },
  async (event) => {
    const before = event.data.before.data();
    const after = event.data.after.data();
    const tripId = event.params.tripId;
    const db = getFirestore();

    const messages = [];
    const route = `${after.originId || ""} → ${after.destinationId || ""}`;

    // Passengers are read BEFORE any cancellation below, so the cancel
    // itself does not hide them from the notification step.
    const passengers = await getConfirmedPassengers(db, tripId);

    if (after.status === "CANCELLED" && before.status !== "CANCELLED") {
      const count = await cancelBookingsForTrip(db, tripId, passengers);
      console.log("onTripChanged: operator cancel reconciled", {
        tripId,
        bookingsCancelled: count,
      });
      messages.push({
        type: "trip_cancelled",
        title: "Trip cancelled",
        body:
          `Your ConfirmSeats trip ${route} on ${after.date || ""} was ` +
          `cancelled by the operator` +
          (after.cancelReason ? `: ${after.cancelReason}` : "") +
          `. Your advance will be refunded in full.`,
      });
    }

    if (
      (after.delayMinutes || 0) !== (before.delayMinutes || 0) &&
      (after.delayMinutes || 0) > 0
    ) {
      messages.push({
        type: "trip_delayed",
        title: "Your trip is delayed",
        body:
          `Your ConfirmSeats trip ${route} is running ` +
          `${after.delayMinutes} minutes late.`,
      });
    }

    if (
      after.operatorMessage &&
      after.operatorMessage !== before.operatorMessage
    ) {
      messages.push({
        type: "operator_message",
        title: "Update from your operator",
        body: String(after.operatorMessage),
      });
    }

    if (after.driverName && after.driverName !== before.driverName) {
      messages.push({
        type: "driver_assigned",
        title: "Driver assigned",
        body:
          `Your driver for the ${route} trip is ${after.driverName}. ` +
          `Check the driver card in My Bookings for the car number.`,
      });
    }

    const timeChanged =
      after.departureTime !== before.departureTime ||
      after.estimatedArrivalTime !== before.estimatedArrivalTime;
    const fareChanged =
      after.farePerKm !== before.farePerKm ||
      after.baseFare !== before.baseFare;
    if (timeChanged || fareChanged) {
      const parts = [];
      if (after.departureTime !== before.departureTime) {
        parts.push(`Departure time changed to ${after.departureTime}`);
      }
      if (after.estimatedArrivalTime !== before.estimatedArrivalTime) {
        parts.push(`Arrival time changed to ${after.estimatedArrivalTime}`);
      }
      if (fareChanged) {
        parts.push(`Fare updated (base fare ₹${after.baseFare})`);
      }
      const message = parts.join(" · ");
      // Write the change notice onto the trip so the banner can show it.
      // Guarded: only when the message is new, so this write does not
      // re-trigger this function in a loop.
      if (!after.lastChange || after.lastChange.message !== message) {
        await event.data.after.ref.update({
          lastChange: {
            type: timeChanged ? "time" : "fare",
            message,
            at: FieldValue.serverTimestamp(),
          },
        });
      }
      messages.push({
        type: "trip_changed",
        title: "Trip updated",
        body: message,
      });
    }

    if (!messages.length || !passengers.length) return;

    const first = messages[0];
    const combinedText = messages
      .map((m) => `${m.title}: ${m.body}`)
      .join("\n");
    await sendPush(db, passengers, first.title, first.body, first.type, tripId);
    await sendWhatsApp(passengers, combinedText);
  },
);
