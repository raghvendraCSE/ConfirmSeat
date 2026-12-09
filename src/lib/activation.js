// ConfirmSeat — Operator 24-hour activation via a ₹30 recharge.
// An operator recharges ₹30 to stay visible/active on the website for
// 24 hours, so passengers can find their trips and book rides.
// The activation lives on the operator record as `activeUntil` (ms epoch,
// or null when never activated). Firestore is the source of truth:
// the public operatorStatus/{uid} doc is what passengers read to filter
// trips (users/{uid} docs are private), and the users/{uid} mirror below
// is best-effort for admin tooling. Neither mirror ever breaks the app
// if it fails.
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

// Best-effort mirror of activeUntil to Firestore: the public
// operatorStatus/{uid} doc (what passengers read to filter trips) and
// users/{uid} (for admin tooling). Never throws — callers must not break
// the flow on a mirror failure. Returns true if at least one write landed.
export async function mirrorActivationToFirestore(uid, activeUntil, businessName = "") {
  try {
    await authReady;
    if (!uid || auth.currentUser?.uid !== uid) return false;
    let ok = false;
    try {
      await setDoc(
        doc(db, "users", uid),
        { activeUntil, updatedAt: serverTimestamp() },
        { merge: true },
      );
      ok = true;
    } catch (error) {
      console.warn("Could not mirror operator activation to users doc:", error);
    }
    try {
      await setDoc(
        doc(db, "operatorStatus", uid),
        {
          operatorId: uid,
          activeUntil,
          businessName: businessName || "",
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      ok = true;
    } catch (error) {
      console.warn("Could not mirror operator activation to operatorStatus:", error);
    }
    return ok;
  } catch (error) {
    console.warn("Could not mirror operator activation to Firestore:", error);
    return false;
  }
}
