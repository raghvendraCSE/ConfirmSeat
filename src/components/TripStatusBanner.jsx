// ConfirmSeats — passenger trip-status banner (13 Dec 2026).
//
// Reads the TRIP doc (operator-written fields), so delay, cancellation,
// time/fare changes and operator messages show IMMEDIATELY — even before
// any booking record is updated. The Cloud Function
// (src/functions/notifications.js) reconciles the booking itself when it
// runs; the client-side reconciliation in App.jsx covers the gap until
// functions are deployed.
//
// Props: { trip, booking, t } — booking is optional (Track Bus has no
// booking); refund lines only render when a booking is passed.
import React from "react";

function addMinutesToTime(hhmm, minutes) {
  const parts = String(hhmm || "").split(":");
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  const total = h * 60 + m + minutes;
  const hh = String(Math.floor(total / 60) % 24).padStart(2, "0");
  const mm = String(total % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

function replace(template, key, value) {
  return String(template || "").replace(`{${key}}`, String(value));
}

export default function TripStatusBanner({ trip, booking, t }) {
  if (!trip) return null;
  const cancelled = trip.status === "CANCELLED";
  const delayMinutes = Number(trip.delayMinutes) || 0;
  const change =
    trip.lastChange && typeof trip.lastChange === "object"
      ? trip.lastChange
      : null;
  const operatorMessage = trip.operatorMessage || "";
  if (!cancelled && delayMinutes <= 0 && !change && !operatorMessage) {
    return null;
  }

  // Refund the passenger can expect when the operator cancels: the full
  // advance (policy: 100% on operator cancel). CASH bookings paid nothing
  // yet, so their refund is 0. booking.refundAmount wins when the
  // reconciliation (function or client) has already written it.
  const refundAmount =
    booking == null
      ? null
      : typeof booking.refundAmount === "number"
        ? booking.refundAmount
        : booking.paymentMode === "CASH"
          ? 0
          : Math.max(0, booking.advancePaid || 0);
  const refundStatus = booking?.refundStatus || null;

  const tone = cancelled
    ? "bg-rose-50 border-rose-300 text-rose-900"
    : delayMinutes > 0
      ? "bg-amber-50 border-amber-300 text-amber-900"
      : "bg-sky-50 border-sky-300 text-sky-900";
  const icon = cancelled
    ? "fa-solid fa-triangle-exclamation"
    : delayMinutes > 0
      ? "fa-solid fa-clock"
      : "fa-solid fa-circle-info";

  return (
    <div className={`rounded-xl border px-4 py-3 text-xs space-y-1.5 ${tone}`}>
      {cancelled && (
        <>
          <div className="font-extrabold text-sm flex items-center gap-2">
            <i className={icon}></i>
            <span>
              {t("tripBanner.cancelledTitle")}
              {trip.cancelReason ? `: ${trip.cancelReason}` : ""}
            </span>
          </div>
          {refundAmount !== null && refundAmount > 0 && (
            <div>
              {replace(t("tripBanner.refundFull"), "amount", refundAmount)}
              {refundStatus === "INITIATED" && (
                <span className="ml-2 font-bold">
                  ({t("tripBanner.refundInitiated")})
                </span>
              )}
              {refundStatus === "PROCESSED" && (
                <span className="ml-2 font-bold">
                  ({t("tripBanner.refundProcessed")})
                </span>
              )}
            </div>
          )}
          {refundAmount !== null && refundAmount === 0 && (
            <div>{t("tripBanner.refundNone")}</div>
          )}
        </>
      )}
      {!cancelled && delayMinutes > 0 && (
        <div className="font-extrabold text-sm flex items-center gap-2">
          <i className={icon}></i>
          <span>
            {replace(t("tripBanner.delayTitle"), "minutes", delayMinutes)}
          </span>
        </div>
      )}
      {!cancelled && delayMinutes > 0 && trip.departureTime && (
        <div>
          {replace(
            t("tripBanner.delayNewTime"),
            "time",
            addMinutesToTime(trip.departureTime, delayMinutes) ||
              trip.departureTime,
          )}
        </div>
      )}
      {!cancelled && change?.message && (
        <div>
          <span className="font-bold">{t("tripBanner.changeTitle")}: </span>
          {change.message}
        </div>
      )}
      {operatorMessage && (
        <div>
          <span className="font-bold">
            {t("tripBanner.updateFromOperator")}:{" "}
          </span>
          {operatorMessage}
        </div>
      )}
    </div>
  );
}
