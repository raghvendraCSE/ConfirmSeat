// ConfirmSeats — public operator status (operatorStatus/{operatorId}).
//
// Legacy public operator status docs. Trip publishing is free and the
// passenger ₹20 platform fee goes to the admin UPI, so nothing here is
// written any more; the listener stays so old docs remain readable.

import { db } from "./firebase.js";
import { collection, onSnapshot } from "firebase/firestore";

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
