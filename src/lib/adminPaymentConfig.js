// ConfirmSeats — admin payment config (config/payment { adminUpiId }).
//
// The admin sets the ConfirmSeats UPI ID once; passengers and operators
// pay it directly (booking advance / trip publish fee) and enter the UTR
// for admin verification while online payment is not live. Readable by
// every signed-in user (checkout shows it); writable only by an admin
// (see firestore.rules).

import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";

import { auth, authReady, db } from "./firebase.js";
import { isValidUpiId } from "./operatorStatus.js";

export const ADMIN_PAYMENT_CONFIG_DOC = "payment";
export const ADMIN_PAYMENT_CONFIG_COLLECTION = "config";

export async function saveAdminPaymentConfig(adminUpiId) {
  await authReady;
  if (!auth.currentUser) {
    throw new Error("Please sign in as an administrator to save the payment settings.");
  }
  const clean = String(adminUpiId || "").trim();
  if (!isValidUpiId(clean)) {
    throw new Error("Enter a valid UPI ID (for example name@okhdfc).");
  }
  await setDoc(
    doc(db, ADMIN_PAYMENT_CONFIG_COLLECTION, ADMIN_PAYMENT_CONFIG_DOC),
    { adminUpiId: clean, updatedAt: serverTimestamp() },
    { merge: true },
  );
}

// Live listener for config/payment. onData receives null when unset.
export function subscribeAdminPaymentConfig(onData, onError) {
  try {
    return onSnapshot(
      doc(db, ADMIN_PAYMENT_CONFIG_COLLECTION, ADMIN_PAYMENT_CONFIG_DOC),
      (snapshot) => {
        onData(
          snapshot.exists()
            ? { id: snapshot.id, ...snapshot.data() }
            : null,
        );
      },
      (error) => {
        console.warn("Admin payment config unavailable:", error);
        if (onError) onError(error);
      },
    );
  } catch (error) {
    console.warn("Admin payment config unavailable:", error);
    if (onError) onError(error);
    return () => {};
  }
}
