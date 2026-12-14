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

import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";

import { auth, authReady, db } from "./firebase.js";

export {
  ACTIVATION_RECHARGE_RUPEES,
  ACTIVATION_DURATION_MS,
  isOperatorActive,
  isActivationExpired,
  activationRemainingMs,
  formatActivationRemaining,
  computeNewActiveUntil,
} from "./coreLogic.ts";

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
      const statusRef = doc(db, "operatorStatus", uid);
      const existing = await getDoc(statusRef).catch(() => null);
      const upiId = existing?.data()?.upiId || "";
      await setDoc(statusRef, {
        operatorId: uid,
        activeUntil,
        businessName: businessName || "",
        razorpayPaymentId: paymentId || "",
        ...(upiId ? { upiId } : {}),
        updatedAt: serverTimestamp(),
      });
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
