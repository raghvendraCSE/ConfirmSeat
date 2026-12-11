// ConfirmSeats — public operator activation status (Phase 2 migration).
//
// Collection: operatorStatus/{operatorId}
//   { operatorId, activeUntil (ms epoch), businessName, upiId, updatedAt }
//
// Why a separate collection: passengers must see whether a trip's operator is
// active, but users/{uid} docs are private (a passenger may only read their
// own). activeUntil + businessName are not sensitive — the operator's business
// name already appears on every trip — so this collection is readable by all
// signed-in users. Writes are narrowly fenced by firestore.rules: only the
// approved operator themself, only these fields (including the Razorpay payment
// id of the recharge), and activeUntil may only be set to a moment within the
// next 24 hours (the recharge rule). The operator can never
// write role, and can never set a far-future activation.
//
// The same activation is ALSO mirrored to users/{uid} (see
// mirrorActivationToFirestore) for admin tooling; operatorStatus is what the
// passenger-facing trip filter reads.

import { db } from "./firebase.js";
import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";

export const OPERATOR_STATUS_COLLECTION = "operatorStatus";

// Live listener for all operators' activation status. Public read data —
// safe to subscribe for every signed-in user. onError keeps the last list.
export function subscribeOperatorStatus(onData, onError) {
  try {
    return onSnapshot(
      collection(db, OPERATOR_STATUS_COLLECTION),
      (snapshot) => {
        onData(
          snapshot.docs.map((item) => ({ id: item.id, ...item.data() })),
        );
      },
      (error) => {
        console.warn("Operator status unavailable:", error);
        if (onError) onError(error);
      },
    );
  } catch (error) {
    console.warn("Operator status unavailable:", error);
    if (onError) onError(error);
    return () => {};
  }
}

// UPI ID (VPA) for direct passenger payments. Stored on the public
// operatorStatus doc because passengers must read it at checkout while
// users/{uid} docs are private. Owner-only write, fenced by firestore.rules:
// a valid VPA (one @, no spaces) or an empty string to clear it. The doc is
// created by the operator's first activation, so a UPI ID can be saved once
// the operator has activated at least once.
export function isValidUpiId(value) {
  const clean = String(value || "").trim();
  return clean === "" || /^[^@\s]+@[^@\s]+$/.test(clean);
}

export async function saveOperatorUpiId(uid, upiId) {
  const clean = String(upiId || "").trim();
  if (!isValidUpiId(clean)) {
    throw new Error("Enter a valid UPI ID (for example name@okhdfc).");
  }
  await setDoc(
    doc(db, OPERATOR_STATUS_COLLECTION, uid),
    {
      operatorId: uid,
      upiId: clean,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

// Publish the operator's activation (called only from the recharge flow).
// Throws on failure — the caller must treat a failed write as "not active".
export async function setOperatorStatus(
  uid,
  { activeUntil, businessName, razorpayPaymentId },
) {
  await setDoc(
    doc(db, OPERATOR_STATUS_COLLECTION, uid),
    {
      operatorId: uid,
      activeUntil,
      businessName: businessName || "",
      razorpayPaymentId: razorpayPaymentId || "",
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}
