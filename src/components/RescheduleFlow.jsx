// ConfirmSeats — Reschedule flow (Phase 4, Dec 2026).
//
// Reschedule = cancel the old booking (existing refund policy) + book the
// same route on another trip, in one flow. The old booking is cancelled
// FIRST (seats released in the same transaction by cancelBookingWithSeats),
// then the new booking is created. If creating the new booking fails, the
// old booking stays CANCELLED and the error tells the passenger exactly that
// (with the refund amount) — the flow never silently re-books.
//
// Standalone component: it imports the existing cloudData.js helpers and
// reports the result upward. It does NOT touch App.jsx state directly.
//
// Props:
//   booking       — the CONFIRMED / PENDING_VERIFICATION booking to move.
//   currentUser   — the signed-in passenger ({ id, ... }), same shape App.jsx uses.
//   trips         — same-route candidate trips (parent filters by route;
//                   this component also filters to SCHEDULED + future + not
//                   the old trip). Each trip needs id, date, departureTime,
//                   estimatedArrivalTime, farePerKm, baseFare,
//                   acceptedPaymentMethods, operatorId, vehicleId.
//   availableSeats — seat numbers for the picked trip (parent passes the real
//                   seat map; default 1..16 if omitted).
//   takenSeats    — seat numbers already booked on the picked trip (optional;
//                   if omitted, availability is checked at confirmation and a
//                   SEAT_ALREADY_BOOKED error is shown — booking still fails closed).
//   onDone(result)  — { oldBookingId, newBooking? , checkoutPending?, fareDifference, refundAmount }.
//   onCancel()      — user backs out (nothing is cancelled yet).
//   onCheckout(newTrip, seats, meta) — REQUIRED only when the old booking was
//                   paid by RAZORPAY: a new online payment cannot be invented
//                   here, so the parent runs its existing checkout for the new
//                   trip and creates the booking there. meta carries
//                   { rescheduledFrom: old booking id, oldBookingId }.
//
// Fare difference: new total fare minus old total fare. A higher fare is
// payable at boarding (CASH) or through checkout (RAZORPAY); a lower fare
// reduces the fare due at boarding — the ₹20/seat ConfirmSeats fee is paid online either way.
// Refund on the old booking uses the exact formula App.jsx already uses:
// Legacy CASH -> ₹0 (nothing was paid); otherwise fee minus ₹10/seat retention.
//
// NOTE on rescheduledFrom: the built new-booking object carries
// rescheduledFrom, but createBookingWithSeats() pick()s only
// BOOKING_CREATE_FIELDS, so the field is dropped until that list is extended
// (see PHASE4-INTEGRATION.md). The old booking gets a best-effort
// rescheduledTo link instead; that write needs the rules allowlist update
// and is ignored if it fails — the reschedule does not depend on it.

import { useMemo, useState } from "react";
import { doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "../lib/firebase.js";
import {
  cancelBookingWithSeats,
  createBookingWithSeats,
} from "../lib/cloudData.js";
import {
  calculateFare,
  getOccupiedSeatsForSegment,
} from "../features/booking/bookingLogic.js";
import {
  isRescheduleCandidate,
  rescheduleSeatCapacity,
} from "../features/booking/rescheduleLogic.js";

function newBookingId() {
  return "CS-" + Math.floor(100000 + Math.random() * 900000);
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

// Same refund formula as App.jsx handleCancelBooking.
export function rescheduleRefundAmount(booking) {
  if (!booking) return 0;
  if (booking.paymentMode === "CASH") return 0;
  return Math.max(0, (booking.advancePaid || 0) - 10 * (booking.groupSize || 0));
}

export default function RescheduleFlow({
  booking,
  currentUser,
  trips = [],
  vehicles = [],
  availableSeats,
  takenSeats = [],
  bookings = [],
  seatLocks = [],
  onDone,
  onCancel,
  onCheckout,
  L = (s) => s,
}) {
  const [selectedTripId, setSelectedTripId] = useState("");
  const [selectedSeats, setSelectedSeats] = useState(
    Array.isArray(booking?.seats) ? [...booking.seats] : [],
  );
  const [utr, setUtr] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  const candidates = useMemo(() => {
    const today = todayIso();
    return (trips || [])
      .filter((t) => isRescheduleCandidate(t, booking, today))
      .sort((a, b) =>
        `${a.date} ${a.departureTime}`.localeCompare(
          `${b.date} ${b.departureTime}`,
        ),
      );
  }, [trips, booking]);

  const selectedTrip =
    candidates.find((t) => t.id === selectedTripId) || null;

  const seatOptions = useMemo(() => {
    // Real seat map: parent prop wins, else the picked car's capacity
    // derived from its vehicle — raw trip docs have no totalCapacity,
    // so the old 16-seat fallback let a 4-seat car sell seat 9
    // (15 Dec 2026). Unknown capacity shows no seats, never invented.
    const capacity = rescheduleSeatCapacity(selectedTrip, vehicles);
    const base =
      Array.isArray(availableSeats) && availableSeats.length > 0
        ? availableSeats.filter((seat) => !capacity || seat <= capacity)
        : capacity > 0
          ? Array.from({ length: capacity }, (_, i) => i + 1)
          : [];
    const taken = new Set(takenSeats || []);
    if (selectedTrip && (bookings.length > 0 || seatLocks.length > 0)) {
      getOccupiedSeatsForSegment(
        selectedTrip.id,
        booking.originSeq,
        booking.destSeq,
        bookings,
        seatLocks,
        selectedTrip.blockedSeats || [],
      ).forEach((s) => taken.add(s));
    }
    return base.map((seat) => ({ seat, taken: taken.has(seat) }));
  }, [availableSeats, takenSeats, selectedTrip, vehicles, bookings, seatLocks, booking]);

  const newTotalFare = selectedTrip
    ? calculateFare(selectedTrip, booking.originId, booking.destinationId) *
      selectedSeats.length
    : 0;
  const fareDifference = newTotalFare - (booking?.totalFare || 0);
  const refundAmount = rescheduleRefundAmount(booking);
  const needsUtr = booking?.paymentMode === "UPI_MANUAL";
  // Legacy CASH bookings paid no fee online, so they must go through
  // checkout (admin UPI / Razorpay) like RAZORPAY — no booking without ₹20.
  const needsCheckout = booking?.paymentMode === "RAZORPAY" || booking?.paymentMode === "CASH";

  const toggleSeat = (seat, isTaken) => {
    if (isTaken || busy) return;
    setSelectedSeats((prev) =>
      prev.includes(seat)
        ? prev.filter((s) => s !== seat)
        : [...prev, seat].sort((a, b) => a - b),
    );
  };

  const handleConfirm = async () => {
    setError("");
    if (!selectedTrip) {
      setError(L("Please choose a new trip first."));
      return;
    }
    if (selectedSeats.length === 0) {
      setError(L("Please choose at least one seat."));
      return;
    }
    if (needsUtr && !/^[A-Z0-9]{6,64}$/.test(utr.trim().toUpperCase())) {
      setError(L("Enter the UTR from your UPI app (6–64 letters or digits)."));
      return;
    }
    if (needsCheckout && typeof onCheckout !== "function") {
      setError(L("Online payment for the new trip is not available right now."));
      return;
    }

    setBusy(true);
    try {
      // RAZORPAY: hand off to the existing checkout (old booking cancelled
      // first, as before — a new online payment must be collected there;
      // this component invents no payment id).
      if (needsCheckout) {
        await cancelBookingWithSeats(booking, refundAmount, currentUser);
        const result = {
          oldBookingId: booking.id,
          newBooking: null,
          checkoutPending: true,
          fareDifference,
          refundAmount,
        };
        setDone(result);
        onCheckout(selectedTrip, selectedSeats, {
          rescheduledFrom: booking.id,
          oldBookingId: booking.id,
          fareDifference,
          refundAmount,
        });
        onDone?.(result);
        return;
      }

      // UPI_MANUAL: create the new booking FIRST, cancel the old
      // one only after it succeeds — cancelling first lost the passenger's
      // seat whenever creation failed (P0 fix, 15 Dec 2026).
      const newBooking = {
        id: newBookingId(),
        passengerId: currentUser.id,
        operatorId: selectedTrip.operatorId || "",
        tripId: selectedTrip.id,
        vehicleId: selectedTrip.vehicleId,
        passengerName: booking.passengerName,
        passengerPhone: booking.passengerPhone,
        passengerEmail: booking.passengerEmail,
        seats: selectedSeats,
        originId: booking.originId,
        destinationId: booking.destinationId,
        originSeq: booking.originSeq,
        destSeq: booking.destSeq,
        totalFare: newTotalFare,
        operatorFare: newTotalFare,
        advancePaid: 20 * selectedSeats.length,
        platformFee: 20 * selectedSeats.length,
        totalPayable: newTotalFare + 20 * selectedSeats.length,
        balanceDue: newTotalFare,
        paymentStatus: needsUtr ? "PENDING" : "PENDING",
        balanceStatus: "PENDING",
        balanceMethod:
          selectedTrip.acceptedPaymentMethods === "APP" ? "APP" : "ON_BOARD",
        operatorReportedCollected: false,
        bookingTime: new Date().toISOString().replace("T", " ").substring(0, 16),
        groupSize: selectedSeats.length,
        paymentMode: "UPI_MANUAL",
        status: "PENDING_VERIFICATION",
        razorpayPaymentId: null,
        utr: needsUtr ? utr.trim().toUpperCase() : "",
        cashCollected: false,
        rescheduledFrom: booking.id,
        // Required create fields carried over from the old booking —
        // without these createBookingWithSeats threw BOOKING_FIELDS_MISSING
        // and every reschedule failed (P0 fix, 15 Dec 2026).
        passengerGender: booking.passengerGender || "",
        luggage: booking.luggage || "SMALL_BAG",
        pickupLat: booking.pickupLat ?? null,
        pickupLng: booking.pickupLng ?? null,
        ...(booking.boardingPoint ? { boardingPoint: booking.boardingPoint } : {}),
        ...(booking.dropPoint ? { dropPoint: booking.dropPoint } : {}),
      };
      await createBookingWithSeats(newBooking, currentUser);

      // New booking is safe — now cancel the old one. If that cancel
      // fails, say so plainly and finish: retrying would create a
      // third booking (15 Dec 2026).
      try {
        await cancelBookingWithSeats(booking, refundAmount, currentUser);
      } catch (cancelErr) {
        console.error("Reschedule old-booking cancel failed:", cancelErr);
        const result = {
          oldBookingId: booking.id,
          newBooking,
          checkoutPending: false,
          fareDifference,
          refundAmount,
        };
        setDone(result);
        setError(
          L(
            "New booking {0} is created, but the old booking could not be cancelled. Please contact support — do not reschedule again.",
            newBooking.id,
          ),
        );
        onDone?.(result);
        return;
      }

      // Best-effort link on the old booking. Needs the rules allowlist
      // update (PHASE4-INTEGRATION.md); if it fails, ignore it — the
      // reschedule itself already succeeded.
      try {
        await updateDoc(doc(db, "bookings", String(booking.id)), {
          rescheduledTo: newBooking.id,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Link is nice-to-have only.
      }

      const result = {
        oldBookingId: booking.id,
        newBooking,
        checkoutPending: false,
        fareDifference,
        refundAmount,
      };
      setDone(result);
      onDone?.(result);
    } catch (err) {
      console.error("Reschedule failed:", err);
      setError(
        err?.message === "SEAT_ALREADY_BOOKED" ||
          err?.message === "SEAT_LOCK_COLLISION"
          ? L("Those seats were just taken on the new trip. Your old booking is still active — please pick different seats.")
          : err?.message === "UTR_ALREADY_USED"
            ? L("This UTR was already used for another booking.")
            : L(
                "Reschedule could not be completed. Your old booking is still active — please try again or contact support with booking {0}.",
                booking.id,
              ),
      );
    } finally {
      setBusy(false);
    }
  };

  if (!booking) return null;

  if (done) {
    return (
      <div className="space-y-3" aria-live="polite">
        <h3 className="text-lg font-extrabold text-brand-navy">
          {L("Trip rescheduled")}
        </h3>
        <p className="text-sm text-slate-600">
          {L("Old booking")} <strong>{done.oldBookingId}</strong> {L("is cancelled")}
          {done.refundAmount > 0 &&
            L(" — ₹{0} platform fee refund recorded as per the cancellation policy", done.refundAmount)}
          .
        </p>
        {done.newBooking && (
          <p className="text-sm text-slate-600">
            {L("New booking")} <strong>{done.newBooking.id}</strong> —{" "}
            {done.newBooking.tripId} {L("on")}{" "}
            {selectedTrip?.date} {L("at")} {selectedTrip?.departureTime}{L(", seats")}{" "}
            {done.newBooking.seats.join(", ")}.
          </p>
        )}
        {done.checkoutPending && (
          <p className="text-sm text-slate-600">
            {L("Complete the payment in checkout to confirm the new booking.")}
          </p>
        )}
        {done.fareDifference > 0 && (
          <p className="text-sm text-amber-800">
            {L("The new trip costs ₹")}{done.fareDifference} {L("more — please pay the difference")} {booking.paymentMode === "CASH" ? L("at boarding") : L("in checkout")}.
          </p>
        )}
        {done.fareDifference < 0 && (
          <p className="text-sm text-slate-600">
            {L("The new trip costs ₹")}{-done.fareDifference} {L("less — your balance due is reduced by that amount.")}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4" aria-live="polite">
      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-sm">
        <div className="font-bold text-slate-800">
          {booking.originId} → {booking.destinationId} •{" "}
          {booking.tripId}
        </div>
        <div className="text-slate-600">
          {L("Seats")} {Array.isArray(booking.seats) ? booking.seats.join(", ") : ""}{" "}
          • ₹{booking.totalFare} • {booking.paymentMode}
        </div>
      </div>

      <div>
        <label
          htmlFor="reschedule-trip"
          className="block text-xs font-bold text-slate-600 mb-1.5"
        >
          {L("Choose a new trip (same route)")}
        </label>
        <select
          id="reschedule-trip"
          value={selectedTripId}
          onChange={(e) => setSelectedTripId(e.target.value)}
          className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-brand-teal"
        >
          <option value="">{L("Select a trip…")}</option>
          {candidates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.date} • {t.departureTime} → {t.estimatedArrivalTime} •{" "}
              ₹{calculateFare(t, booking.originId, booking.destinationId)}{" "}
              {L("per seat")}
            </option>
          ))}
        </select>
        {candidates.length === 0 && (
          <p className="text-xs text-slate-500 mt-1.5">
            {L("No other trip on this route is available right now.")}
          </p>
        )}
      </div>

      {selectedTrip && (
        <div>
          <span className="block text-xs font-bold text-slate-600 mb-1.5">
            {L("Choose seats (")}{selectedSeats.length} {L("selected)")}
          </span>
          <div className="flex flex-wrap gap-2">
            {seatOptions.map(({ seat, taken }) => (
              <button
                key={seat}
                type="button"
                disabled={taken}
                onClick={() => toggleSeat(seat, taken)}
                className={`w-10 h-10 rounded-lg text-sm font-bold border ${taken
                    ? "bg-slate-100 text-slate-400 border-slate-200 line-through"
                    : selectedSeats.includes(seat)
                      ? "bg-brand-teal text-white border-brand-teal"
                      : "bg-white text-slate-700 border-slate-300 hover:border-brand-teal"}`}
              >
                {seat}
              </button>
            ))}
          </div>
        </div>
      )}

      {selectedTrip && selectedSeats.length > 0 && (
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-sm space-y-1">
          <div className="flex justify-between">
            <span>{L("New fare")}</span>
            <strong>₹{newTotalFare}</strong>
          </div>
          <div className="flex justify-between">
            <span>{L("Old fare")}</span>
            <span>₹{booking.totalFare}</span>
          </div>
          <div className="flex justify-between">
            <span>{L("Fare difference")}</span>
            <strong
              className={
                fareDifference > 0
                  ? "text-amber-700"
                  : fareDifference < 0
                    ? "text-emerald-700"
                    : ""
              }
            >
              {fareDifference > 0
                ? L("+₹{0} extra", fareDifference)
                : fareDifference < 0
                  ? `−₹${-fareDifference}`
                  : L("No change")}
            </strong>
          </div>
          <div className="flex justify-between">
            <span>{L("Refund on old booking")}</span>
            <span>₹{refundAmount} {L("(as per cancellation policy)")}</span>
          </div>
          {needsUtr && (
            <div className="pt-2">
              <label
                htmlFor="reschedule-utr"
                className="block text-xs font-bold text-slate-600 mb-1.5"
              >
                {L("UTR for the new booking (₹20 per passenger fee paid to ConfirmSeats admin UPI)")}
              </label>
              <input
                id="reschedule-utr"
                type="text"
                placeholder={L("UPI transaction reference")}
                value={utr}
                onChange={(e) => setUtr(e.target.value.toUpperCase())}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-brand-teal"
              />
            </div>
          )}
          {needsCheckout && (
            <p className="text-xs text-slate-500 pt-1">
              {L("The old booking is cancelled first; you will then pay the ₹")}
              {20 * selectedSeats.length} {L("ConfirmSeats fee for the new trip in checkout.")}
            </p>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs p-3"
        >
          {error}
        </div>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="flex-1 rounded-xl border border-slate-300 text-slate-700 font-extrabold py-3 text-sm disabled:opacity-60"
        >
          {L("Back")}
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={busy || !selectedTrip || selectedSeats.length === 0}
          className="flex-1 rounded-xl bg-brand-teal hover:bg-brand-tealDark disabled:opacity-60 text-white font-extrabold py-3 text-sm"
        >
          {busy ? L("Rescheduling…") : L("Confirm reschedule")}
        </button>
      </div>
    </div>
  );
}
