// ConfirmSeat — Operator 24-hour activation via a ₹30 recharge.
// An operator recharges ₹30 to stay visible/active on the website for
// 24 hours, so passengers can find their trips and book rides.
// The activation lives on the operator record as `activeUntil` (ms epoch,
// or null when never activated). Firestore is the source of truth (Phase 2
// migration): the public operatorStatus/{uid} doc is what passengers read,
// and users/{uid} carries a private mirror for admin tooling and the
// operator's own session restore.
// Payment reuses the existing Razorpay test-mode / simulated pattern
// from src/lib/razorpay.js — no real-money handling is added here.

import { doc, setDoc, serverTimestamp } from "firebase/firestore";

import { auth, authReady, db } from "./firebase.js";

export const ACTIVATION_RECHARGE_RUPEES = 30;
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

// Publish an operator activation to the cloud after a recharge.
// Writes TWO places (both best-effort, but the caller checks the result):
//   1. operatorStatus/{uid} — the PUBLIC record passengers read to decide
//      whether the operator's trips are visible. This is the one that matters.
//   2. users/{uid} — the private per-user mirror (admin tooling, and the
//      operator's own session restore). The Firestore rules allow the
//      operator to write ONLY activeUntil (+updatedAt) on their own doc,
//      and only to a moment within the next 24 hours — role can never be
//      written by a client, and a far-future activation is impossible.
// Returns true only when the public operatorStatus write succeeded.
export async function mirrorActivationToFirestore(
  uid,
  activeUntil,
  businessName = "",
) {
  try {
    await authReady;
    if (!uid || auth.currentUser?.uid !== uid) return false;
    let statusOk = false;
    try {
      const { setOperatorStatus } = await import("./operatorStatus.js");
      await setOperatorStatus(uid, {
        activeUntil,
        businessName,
      });
      statusOk = true;
    } catch (statusError) {
      console.warn(
        "Could not publish operator activation status:",
        statusError,
      );
    }
    try {
      await setDoc(
        doc(db, "users", uid),
        { activeUntil, updatedAt: serverTimestamp() },
        { merge: true },
      );
    } catch (mirrorError) {
      console.warn(
        "Could not mirror operator activation to users doc:",
        mirrorError,
      );
    }
    return statusOk;
  } catch (error) {
    console.warn("Could not mirror operator activation to Firestore:", error);
    return false;
  }
}
