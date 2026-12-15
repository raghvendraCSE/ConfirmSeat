// ConfirmSeats — per-trip publish fee (16 Dec 2026).
// An operator pays ₹49 for EACH normal trip they publish (outward + return = 2 trips = ₹98);
// a women-only trip costs ₹39 (with return = ₹78). Editing an
// existing trip is free; cancelling a trip does not auto-refund the fee.
// One tripPayments/{paymentId}_{tripId} record is written per trip in the
// same Firestore batch as the trip itself, so a trip never exists without
// its payment record (and vice versa). Deterministic doc ids make a retry
// after a failed batch safe — the same payment is never charged twice for
// the same publish attempt (the attempt is remembered in App.jsx).

export const TRIP_PUBLISH_FEE_RUPEES = 49;
export const WOMEN_ONLY_TRIP_PUBLISH_FEE_RUPEES = 39;

export function tripPublishFeeRupees(womenOnly) {
  return womenOnly === true
    ? WOMEN_ONLY_TRIP_PUBLISH_FEE_RUPEES
    : TRIP_PUBLISH_FEE_RUPEES;
}

export function publishFeeRupees(tripCount, womenOnly = false) {
  const count = Number.isInteger(tripCount) && tripCount > 0 ? tripCount : 0;
  return count * tripPublishFeeRupees(womenOnly);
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
  womenOnly = false,
}) {
  return {
    tripId,
    operatorId,
    amount: tripPublishFeeRupees(womenOnly),
    paymentId,
    publishAttemptId,
    status: "PAID",
    createdAt,
  };
}
