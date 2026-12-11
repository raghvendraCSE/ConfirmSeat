// ConfirmSeats — Operator 24-hour activation via a ₹49 recharge.
// An operator recharges ₹49 to stay visible/active on the website for
// 24 hours, so passengers can find their trips and book rides.
// The activation lives on the operator record as `activeUntil` (ms epoch,
// or null when never activated). Firestore is the source of truth:
// the public operatorStatus/{uid} doc is what passengers read to filter
// trips (users/{uid} docs are private), and the users/{uid} mirror below
// is best-effort for admin tooling. A failed operatorStatus write means the
// recharge is NOT treated as activated (see mirrorActivationToFirestore).
// Payment reuses the existing Razorpay test-mode / simulated pattern
// from src/lib/razorpay.js — no real-money handling is added here.

import { doc, setDoc, serverTimestamp } from "firebase/firestore";

import { auth, authReady, db } from "./firebase.js";

export const ACTIVATION_RECHARGE_RUPEES = 49;
export const ACTIVATION_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours

// True when the operator record carries an expiry in the future.
// An expired (or missing) activeUntil counts as inactive automatically.
export function isOperatorActive(operatorRecord, now = Date.now()) {
  return Boolean(
    operatorRecord?.activeUntil && operatorRecord.activeUntil > now,
  );
}

// True when the operator was activated before but the 24h window passed.
export function isActivationExpired(operatorRecord, now = Date.now()) {
  return Boolean(
    operatorRecord?.activeUntil && operatorRecord.activeUntil <= now,
  );
}

// Milliseconds left on the activation, never negative.
export function activationRemainingMs(operatorRecord, now = Date.now()) {
  if (!operatorRecord?.activeUntil) return 0;
  return Math.max(0, operatorRecord.activeUntil - now);
}

// Short countdown label, e.g. "23h 45m" / "45m" / "<1m".
export function formatActivationRemaining(operatorRecord, now = Date.now()) {
  const remaining = activationRemainingMs(operatorRecord, now);
  const totalMinutes = Math.floor(remaining / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (totalMinutes <= 0) return "<1m";
  if (hours <= 0) return `${minutes}m`;
  return `${hours}h ${minutes}m`;
}

// New expiry after a recharge. The 24-hour countdown starts EXACTLY at
// the recharge moment — every successful recharge sets activeUntil to
// recharge time + 24h, even if the operator is still active from a
// previous recharge (the countdown RESTARTS; it never extends the old
// expiry).
export function computeNewActiveUntil(now = Date.now()) {
  return now + ACTIVATION_DURATION_MS;
}

// Publishes the activation to Firestore: the public operatorStatus/{uid} doc
// (what passengers read to filter trips, and what the rules check before a
// booking is accepted) and, best-effort, users/{uid} (for admin tooling).
// Never throws. Returns true ONLY if the operatorStatus write landed — the
// caller must treat false as "not activated" (fail closed). paymentId is the
// Razorpay payment id of the Rs 49 recharge; the rules require it to be present.
export async function mirrorActivationToFirestore(
  uid,
  activeUntil,
  businessName = "",
  paymentId = "",
) {
  try {
    await authReady;
    if (!uid || auth.currentUser?.uid !== uid) return false;
    let statusWritten = false;
    try {
      await setDoc(
        doc(db, "operatorStatus", uid),
        {
          operatorId: uid,
          activeUntil,
          businessName: businessName || "",
          razorpayPaymentId: paymentId || "",
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      statusWritten = true;
    } catch (error) {
      console.warn("Could not write operator activation to operatorStatus:", error);
    }
    if (!statusWritten) return false;
    try {
      await setDoc(
        doc(db, "users", uid),
        { activeUntil, updatedAt: serverTimestamp() },
        { merge: true },
      );
    } catch (error) {
      console.warn("Could not mirror operator activation to users doc:", error);
    }
    return true;
  } catch (error) {
    console.warn("Could not mirror operator activation to Firestore:", error);
    return false;
  }
}
