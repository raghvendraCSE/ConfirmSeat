// ConfirmSeats — MANUAL operator activation (10 Dec 2026, v2.2).
//
// PROBLEM: the only activation path is a ₹49 Razorpay recharge, and there
// is no Razorpay key — so a never-activated operator can never become
// active and their trips stay hidden from search. This file is the manual
// path: the operator pays ₹49 via UPI (to the admin's UPI ID) or cash, an
// admin verifies the payment and approves, and the operator becomes active
// for 24 hours.
//
// Collection: activationRequests/{requestId}
//   { operatorId, amount: 49, paymentMode: 'UPI_MANUAL' | 'CASH',
//     utr (UPI reference, required for UPI, '' for cash),
//     note (cash note, required for cash, '' for UPI),
//     status: 'PENDING' | 'APPROVED' | 'REJECTED',
//     rejectionReason, createdAt, reviewedAt, reviewedBy }
//
// Admin approval writes operatorStatus/{uid} activeUntil = now + 24h with
// manualPaymentRef (the UTR or the cash note) + approvedBy/approvedAt.
// The Razorpay recharge path (src/lib/activation.js) is untouched.
//
// Config doc: config/payment { adminUpiId, updatedAt } — the admin sets
// their UPI ID once; operators pay the ₹49 activation fee to it. The QR
// on the operator screen is built from this ID.

import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";

import { auth, authReady, db } from "./firebase.js";
import { ACTIVATION_DURATION_MS, ACTIVATION_RECHARGE_RUPEES } from "./activation.js";
import { isValidUpiId } from "./operatorStatus.js";

export const ACTIVATION_REQUESTS_COLLECTION = "activationRequests";
export const ADMIN_PAYMENT_CONFIG_DOC = "payment";
export const ADMIN_PAYMENT_CONFIG_COLLECTION = "config";

// At most one PENDING request per operator. Throws when the form is invalid
// or a request is already pending. Returns the new request id.
export async function submitActivationRequest(uid, { paymentMode, utr, note }) {
  await authReady;
  if (!uid || auth.currentUser?.uid !== uid) {
    throw new Error("Please sign in again before requesting activation.");
  }
  const mode = paymentMode === "CASH" ? "CASH" : "UPI_MANUAL";
  const cleanUtr = String(utr || "").trim();
  const cleanNote = String(note || "").trim();
  if (mode === "UPI_MANUAL" && (cleanUtr.length < 1 || cleanUtr.length > 64)) {
    throw new Error("Enter the UTR / transaction reference of your UPI payment.");
  }
  if (mode === "CASH" && (cleanNote.length < 1 || cleanNote.length > 200)) {
    throw new Error("Add a short note about the cash payment (where and when you paid).");
  }

  const requests = collection(db, ACTIVATION_REQUESTS_COLLECTION);
  const pending = await getDocs(
    query(
      requests,
      where("operatorId", "==", uid),
      where("status", "==", "PENDING"),
      limit(1),
    ),
  );
  if (!pending.empty) {
    throw new Error("You already have a pending activation request.");
  }

  const ref = doc(requests);
  await setDoc(ref, {
    operatorId: uid,
    amount: ACTIVATION_RECHARGE_RUPEES,
    paymentMode: mode,
    utr: mode === "UPI_MANUAL" ? cleanUtr : "",
    note: mode === "CASH" ? cleanNote : "",
    status: "PENDING",
    rejectionReason: "",
    createdAt: serverTimestamp(),
    reviewedAt: null,
    reviewedBy: "",
  });
  return ref.id;
}

// Live list of activation requests. Admins see all of them; an operator
// sees only their own (the query is fenced by firestore.rules).
export function subscribeActivationRequests(user, onData, onError) {
  try {
    const requests = collection(db, ACTIVATION_REQUESTS_COLLECTION);
    const source =
      user?.role === "ADMIN"
        ? requests
        : query(requests, where("operatorId", "==", user?.id || "__none__"));
    return onSnapshot(
      source,
      (snapshot) =>
        onData(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))),
      (error) => {
        console.warn("Activation requests unavailable:", error);
        if (onError) onError(error);
      },
    );
  } catch (error) {
    console.warn("Activation requests unavailable:", error);
    if (onError) onError(error);
    return () => {};
  }
}

// Admin decision on a PENDING request, in one transaction. Approve sets
// operatorStatus/{uid} activeUntil = now + 24h (the countdown starts at
// approval, exactly like a recharge) and records the manual payment
// reference; reject only marks the request so the operator can re-apply.
// Throws when the request is missing, already decided, or the caller is
// not signed in — the caller must treat a throw as "not approved".
export async function reviewActivationRequest(request, approved, reason, adminUser) {
  await authReady;
  if (!request?.id || !adminUser?.id || auth.currentUser?.uid !== adminUser.id) {
    throw new Error("Please sign in as an administrator to review activation requests.");
  }
  const cleanReason = String(reason || "").trim();
  if (!approved && cleanReason.length < 1) {
    throw new Error("Add a reason for rejecting this activation request.");
  }

  const requestRef = doc(db, ACTIVATION_REQUESTS_COLLECTION, request.id);
  const statusRef = doc(db, "operatorStatus", request.operatorId);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(requestRef);
    if (!snap.exists()) {
      throw new Error("ACTIVATION_REQUEST_NOT_FOUND");
    }
    if (snap.data().status !== "PENDING") {
      throw new Error("ACTIVATION_REQUEST_ALREADY_DECIDED");
    }

    if (!approved) {
      tx.update(requestRef, {
        status: "REJECTED",
        rejectionReason: cleanReason,
        reviewedAt: serverTimestamp(),
        reviewedBy: adminUser.id,
      });
      return;
    }

    // Approve: the 24h countdown starts at this approval moment.
    tx.set(
      statusRef,
      {
        operatorId: request.operatorId,
        activeUntil: Date.now() + ACTIVATION_DURATION_MS,
        manualPaymentRef: String(request.utr || request.note || "").slice(0, 200),
        approvedBy: adminUser.id,
        approvedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    tx.update(requestRef, {
      status: "APPROVED",
      rejectionReason: "",
      reviewedAt: serverTimestamp(),
      reviewedBy: adminUser.id,
    });
  });
}

// Admin payment config — the UPI ID operators pay the ₹49 activation fee
// to. Readable by every signed-in user (the operator screen shows its QR);
// writable only by an admin (see firestore.rules). Saved via
// saveAdminPaymentConfig; read live via subscribeAdminPaymentConfig.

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
