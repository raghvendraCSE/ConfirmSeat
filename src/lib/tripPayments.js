// ConfirmSeats — per-trip publish fee (16 Dec 2026).
// Replaces the 24-hour ₹49 operator activation: an operator pays ₹49 for
// EACH trip they publish (outward + return = 2 trips = ₹98). Editing an
// existing trip is free; cancelling a trip does not auto-refund the fee.
// One tripPayments/{paymentId}_{tripId} record is written per trip in the
// same Firestore batch as the trip itself, so a trip never exists without
// its payment record (and vice versa). Deterministic doc ids make a retry
// after a failed batch safe — the same payment is never charged twice for
// the same publish attempt (the attempt is remembered in App.jsx).

export const TRIP_PUBLISH_FEE_RUPEES = 49;

export function publishFeeRupees(tripCount) {
  const count = Number.isInteger(tripCount) && tripCount > 0 ? tripCount : 0;
  return count * TRIP_PUBLISH_FEE_RUPEES;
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
}) {
  return {
    tripId,
    operatorId,
    amount: TRIP_PUBLISH_FEE_RUPEES,
    paymentId,
    publishAttemptId,
    status: "PAID",
    createdAt,
  };
}
