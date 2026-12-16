// ConfirmSeats — per-trip publish fee (16 Dec 2026).
// An operator pays a flat ₹49 for EACH trip they publish, including
// women-only trips (outward + return = 2 trips = ₹98). Editing an
// existing trip is free; cancelling a trip does not auto-refund the fee.
// One tripPayments/{paymentId}_{tripId} record is written per trip in the
// same Firestore batch as the trip itself, so a trip never exists without
// its payment record (and vice versa). Deterministic doc ids make a retry
// after a failed batch safe — the same payment is never charged twice for
// the same publish attempt (the attempt is remembered in App.jsx).

export const TRIP_PUBLISH_FEE_RUPEES = 49;
// Every approved operator gets ONE 14-day free trial (16 Dec 2026):
// trial starts at approval for new operators, or at the first publish
// attempt for operators approved before the trial existed. Firestore
// rules make trialStartedAt/trialEndsAt set-once for operators, so the
// trial can never be restarted by the operator; only an admin can
// reset/extend it. After the trial, the flat per-trip fee applies.
export const FREE_TRIAL_DAYS = 14;
export const FREE_TRIAL_DURATION_MS = FREE_TRIAL_DAYS * 24 * 60 * 60 * 1000;

export function trialEndsAtMs(statusRecord) {
  const v = statusRecord?.trialEndsAt;
  if (!v) return null;
  if (typeof v === 'number') return v;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  const parsed = Date.parse(v);
  return Number.isNaN(parsed) ? null : parsed;
}

export function hasTrialStarted(statusRecord) {
  return trialEndsAtMs(statusRecord) !== null;
}

export function isTrialActive(statusRecord, now = Date.now()) {
  const ends = trialEndsAtMs(statusRecord);
  return ends !== null && ends > now;
}

export function trialDaysLeft(statusRecord, now = Date.now()) {
  const ends = trialEndsAtMs(statusRecord);
  if (ends === null || ends <= now) return 0;
  return Math.ceil((ends - now) / (24 * 60 * 60 * 1000));
}
export function tripPublishFeeRupees() {
  return TRIP_PUBLISH_FEE_RUPEES;
}

export function publishFeeRupees(tripCount) {
  const count = Number.isInteger(tripCount) && tripCount > 0 ? tripCount : 0;
  return count * tripPublishFeeRupees();
}

// Admin-granted exemption: operatorStatus/{uid}.freePublish === true means
// this operator publishes without the per-trip fee (admin toggle only;
// Firestore rules stop operators setting it themselves).
export function isFreePublishOperator(statusRecord) {
  return statusRecord?.freePublish === true;
}

export function tripPaymentDocId(paymentId, tripId) {
  return `${paymentId}_${tripId}`;
}

export function buildTripPaymentRecord({
  tripId,
  operatorId,
  paymentId,
  publishAttemptId,
  createdAt,
  status = "PAID",
}) {
  return {
    tripId,
    operatorId,
    // FREE (admin exemption) and TRIAL publishes record amount 0 so
    // collections never count money that was not paid.
    amount: status === "PAID" || status === "MANUAL_PENDING" ? tripPublishFeeRupees() : 0,
    paymentId,
    publishAttemptId,
    status,
    createdAt,
  };
}
