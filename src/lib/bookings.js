// ConfirmSeat — Firestore-backed bookings (Phase 1 of the localStorage → cloud migration).
//
// Collection: bookings/{bookingId}
//   The document id IS the booking id ("CS-######") and the doc carries the same
//   `id` field, matching the trips/vehicles pattern. The field set is exactly the
//   23 keys allowed by firestore.rules (match /bookings/{bookingId}); anything
//   else (e.g. razorpayPaymentId / paymentMode) stays in-memory only on the
//   success screen and is NEVER written, because the rules reject extra keys.
//
// Reads are role-scoped so the rules can authorize them:
//   - passenger: where passengerId == uid
//   - operator:  where operatorId == uid (plus their own passenger bookings)
//   - admin:     whole collection (rules allow list only for verified admins)
// Separate listeners are merged client-side — no composite indexes needed.
//
// Seat occupancy for OTHER passengers does NOT come from this collection:
// rules forbid a passenger listing other passengers' bookings. Occupancy across
// users is carried by the long-lived seat-lock "hold" created at confirm time
// (see createBookingHoldLock in seatLocks.js), which every signed-in client can
// see. The bookings here still feed occupancy for the owner's own seats.

import { db } from "./firebase.js";
import {
  collection,
  doc,
  onSnapshot,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";

export const BOOKINGS_COLLECTION = "bookings";

// The exact field set firestore.rules allows on create. Kept as a whitelist so
// a stray in-memory field (razorpayPaymentId, paymentMode) can never break the
// rules' keys().hasOnly(...) check.
const BOOKING_DOC_KEYS = [
  "id",
  "passengerId",
  "operatorId",
  "tripId",
  "vehicleId",
  "passengerName",
  "passengerPhone",
  "passengerEmail",
  "seats",
  "originId",
  "destinationId",
  "originSeq",
  "destSeq",
  "totalFare",
  "advancePaid",
  "balanceDue",
  "paymentStatus",
  "balanceStatus",
  "balanceMethod",
  "operatorReportedCollected",
  "bookingTime",
  "groupSize",
  "status",
  "passengerGender",
  "luggage",
  "pickupLat",
  "pickupLng",
];

function bookingToLocal(docSnap) {
  const data = docSnap.data() || {};
  const out = { ...data, id: docSnap.id };
  // Never hand a Firestore Timestamp to React rendering — convert to ISO.
  for (const [key, value] of Object.entries(out)) {
    if (value && typeof value.toDate === "function") {
      out[key] = value.toDate().toISOString();
    }
  }
  return out;
}

// Live, role-scoped bookings listener. onBookings receives the merged list
// sorted newest-first (bookingTime is "YYYY-MM-DD HH:MM", sorts lexicographically).
// Returns an unsubscribe function. onError is called if a query is denied
// (offline / rules) — the caller keeps the last good list, never an empty lie.
export function subscribeBookings({ uid, role, isAdmin, onBookings, onError }) {
  if (!uid) return () => {};
  let passengerDocs = [];
  let operatorDocs = [];
  let adminDocs = [];
  const unsubscribers = [];

  const emit = () => {
    const byId = new Map();
    for (const b of [...passengerDocs, ...operatorDocs, ...adminDocs]) {
      byId.set(b.id, b);
    }
    const merged = [...byId.values()].sort((a, b) =>
      String(b.bookingTime || "").localeCompare(String(a.bookingTime || "")),
    );
    onBookings(merged);
  };

  const watch = (q, slot) => {
    try {
      const unsub = onSnapshot(
        q,
        (snapshot) => {
          const docs = snapshot.docs.map(bookingToLocal);
          if (slot === "passenger") passengerDocs = docs;
          else if (slot === "operator") operatorDocs = docs;
          else adminDocs = docs;
          emit();
        },
        (error) => {
          console.warn("Bookings listener failed:", error);
          if (onError) onError(error);
        },
      );
      unsubscribers.push(unsub);
    } catch (error) {
      console.warn("Bookings listener failed:", error);
      if (onError) onError(error);
    }
  };

  // Every signed-in user sees their own passenger bookings.
  watch(
    query(collection(db, BOOKINGS_COLLECTION), where("passengerId", "==", uid)),
    "passenger",
  );
  // Operators also see bookings on their own trips.
  if (role === "OPERATOR") {
    watch(
      query(collection(db, BOOKINGS_COLLECTION), where("operatorId", "==", uid)),
      "operator",
    );
  }
  // Verified admins see everything (rules allow list only for admins).
  if (isAdmin) {
    watch(collection(db, BOOKINGS_COLLECTION), "admin");
  }

  return () => {
    unsubscribers.forEach((unsub) => {
      try {
        unsub();
      } catch {
        // already unsubscribed
      }
    });
  };
}

// Create a booking document. Throws on failure — the caller MUST show an error
// and must NOT show a success screen, so a failed write is never mistaken for
// a confirmed seat.
export async function createBookingFirestore(booking) {
  await setDoc(doc(db, BOOKINGS_COLLECTION, booking.id), toBookingDoc(booking));
}

// Whitelisted booking document (the exact keys firestore.rules allows).
// Exported so the one-time local-data uploader can write the same shape.
export function toBookingDoc(booking) {
  const docData = {};
  for (const key of BOOKING_DOC_KEYS) {
    if (booking[key] === undefined) {
      throw new Error(`Cannot save booking: missing field "${key}"`);
    }
    docData[key] = booking[key];
  }
  return docData;
}

// Passenger cancel. The rules allow exactly {status, refundAmount, cancelledAt}
// on a CONFIRMED booking owned by the caller; cancelledAt must be a timestamp.
export async function cancelBookingFirestore(bookingId, refundAmount) {
  await updateDoc(doc(db, BOOKINGS_COLLECTION, bookingId), {
    status: "CANCELLED",
    refundAmount,
    cancelledAt: Timestamp.now(),
  });
}

// Operator reports the on-board balance as collected. The rules allow exactly
// {balanceStatus, operatorReportedCollected, balanceCollectedAt} on a CONFIRMED
// booking owned by the operator; balanceCollectedAt must be a timestamp.
export async function markBalanceCollectedFirestore(bookingId) {
  await updateDoc(doc(db, BOOKINGS_COLLECTION, bookingId), {
    balanceStatus: "COLLECTED",
    operatorReportedCollected: true,
    balanceCollectedAt: Timestamp.now(),
  });
}
