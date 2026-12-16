import {
  deleteField,
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { db } from "./firebase.js";
import { seatClaimKeys } from "./coreLogic.ts";

// Admin batch 4 (17 Dec 2026): bookings/trips control, passenger block,
// guest-ticket spam guard. Every write here is admin-only (or, for the
// guest ticket, rate-limited) in firestore.rules — the UI hiding a button
// is never the protection.

// Only release claims that actually exist (legacy bookings may have no
// seat map at all — updating a missing doc would fail the whole batch).
async function seatReleaseUpdate(tripId, bookings) {
  const snap = await getDoc(doc(db, "seatMaps", String(tripId)));
  if (!snap.exists()) return null;
  const claims = snap.data().claims || {};
  const release = { updatedAt: serverTimestamp() };
  let released = 0;
  for (const booking of bookings) {
    for (const key of seatClaimKeys(
      booking.seats,
      booking.originSeq,
      booking.destSeq,
    )) {
      if (claims[key] === String(booking.id)) {
        release[`claims.${key}`] = deleteField();
        release.lastBookingId = String(booking.id);
        released += 1;
      }
    }
  }
  return released > 0 ? release : null;
}

const cancellable = (b) =>
  b && ["CONFIRMED", "PENDING_VERIFICATION"].includes(b.status);

// Admin cancels one booking: status + reason + full advance recorded as
// refund, seat claims released in the same batch. No money moves here —
// refundAmount is the record, same as passenger/operator cancels.
export async function adminCancelBooking(booking, reason, adminId) {
  if (!cancellable(booking)) throw new Error("BOOKING_NOT_CANCELLABLE");
  const batch = writeBatch(db);
  batch.update(doc(db, "bookings", String(booking.id)), {
    status: "CANCELLED",
    refundAmount: Number(booking.advancePaid) || 0,
    cancelledAt: serverTimestamp(),
    cancelReason: String(reason || "").slice(0, 300),
    cancelledByAdmin: String(adminId || ""),
    updatedAt: serverTimestamp(),
  });
  const release = await seatReleaseUpdate(booking.tripId, [booking]);
  if (release) batch.update(doc(db, "seatMaps", String(booking.tripId)), release);
  await batch.commit();
}

// Admin cancels a whole trip: trip CANCELLED, every live booking on it
// CANCELLED with the reason, all their seat claims released — one batch,
// so passengers never see a cancelled trip with still-confirmed bookings.
export async function adminCancelTrip(trip, tripBookings, reason, adminId) {
  const live = (tripBookings || []).filter(cancellable);
  const batch = writeBatch(db);
  batch.update(doc(db, "trips", String(trip.id)), {
    status: "CANCELLED",
    cancelledAt: serverTimestamp(),
    cancelReason: String(reason || "").slice(0, 300),
    cancelledByAdmin: String(adminId || ""),
  });
  for (const booking of live) {
    batch.update(doc(db, "bookings", String(booking.id)), {
      status: "CANCELLED",
      refundAmount: Number(booking.advancePaid) || 0,
      cancelledAt: serverTimestamp(),
      cancelReason: String(reason || "").slice(0, 300),
      cancelledByAdmin: String(adminId || ""),
      updatedAt: serverTimestamp(),
    });
  }
  if (live.length > 0) {
    const release = await seatReleaseUpdate(trip.id, live);
    if (release) batch.update(doc(db, "seatMaps", String(trip.id)), release);
  }
  await batch.commit();
  return live.length;
}

// Hide = SUSPENDED status (passenger search/booking already exclude it)
// plus adminHidden markers so Restore only undoes an admin hide, never an
// operator-suspension hide. Bookings stay untouched.
export async function adminSetTripHidden(trip, hidden, reason, adminId) {
  const batch = writeBatch(db);
  batch.update(
    doc(db, "trips", String(trip.id)),
    hidden
      ? {
          status: "SUSPENDED",
          suspendedAt: serverTimestamp(),
          adminHidden: true,
          adminHiddenReason: String(reason || "").slice(0, 300),
          adminHiddenBy: String(adminId || ""),
        }
      : {
          status: "SCHEDULED",
          adminHidden: false,
          adminHiddenReason: "",
        },
  );
  await batch.commit();
}

// Passenger block record: blockedUsers/{uid}. Rules refuse new bookings
// while blocked == true; the passenger can read their own record so the
// app can show an honest message instead of a mysterious failure.
export async function setPassengerBlocked(passenger, blocked, reason, adminId) {
  const batch = writeBatch(db);
  batch.set(
    doc(db, "blockedUsers", String(passenger.id)),
    {
      uid: String(passenger.id),
      blocked: blocked === true,
      reason: blocked ? String(reason || "").slice(0, 300) : "",
      passengerName: String(passenger.name || "").slice(0, 100),
      passengerPhone: String(passenger.phone || "").slice(0, 20),
      updatedBy: String(adminId || ""),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
  await batch.commit();
}

// Guest support ticket with spam guard: the ticket and a per-phone
// rate-limit stamp are written in ONE batch. Rules require the stamp to
// be the server time and at least 60s after the previous guest ticket
// from that phone, so a script cannot flood tickets from one number.
// (Rotating numbers is still possible without a paid captcha — the
// honeypot + minimum fill time in the form raise that cost.)
export async function submitGuestSupportTicket(ticket) {
  const phoneDigits = String(ticket.userPhone || "").replace(/\D/g, "");
  const batch = writeBatch(db);
  const { id, ...rest } = ticket;
  batch.set(doc(db, "supportTickets", String(id)), rest);
  batch.set(
    doc(db, "guestTicketLimits", phoneDigits),
    { lastTicketAt: serverTimestamp(), ticketId: String(id) },
    { merge: true },
  );
  await batch.commit();
}
