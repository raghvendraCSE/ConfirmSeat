// ConfirmSeats — public operator status (operatorStatus/{operatorId}).
//
// Holds the fields passengers/admin need to read about an operator while
// users/{uid} docs stay private: upiId (direct-payment VPA shown at
// checkout), freePublish (admin free-publishing toggle) and the 14-day
// free-trial stamps. The trial/freePublish writes live in App.jsx and
// are fenced by firestore.rules; this file owns the live listener and
// the operator's own UPI ID save.

import { db } from "./firebase.js";
import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";

export const OPERATOR_STATUS_COLLECTION = "operatorStatus";

// Live listener for all operators' public status. Public read data —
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
// a valid VPA (one @, no spaces) or an empty string to clear it.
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
