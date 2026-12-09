// ConfirmSeat — Firestore-backed seat locks (real-time, cross-device).
// Local seatLocks state remains as the OFFLINE FALLBACK: if Firestore is
// unreachable or the user is signed out, booking keeps working locally and
// remote locks are simply empty. The transaction below is what prevents two
// users locking the same seat on the same overlapping segment.
//
// Collection: seatLocks/{lockId}
//   { lockId, tripId, seats: [n], originSeq, destSeq, userId,
//     expiresAt: Timestamp (+10 min), createdAt: serverTimestamp }
// Rules for this collection live in firestore.rules (match /seatLocks/{lockId}).

import { db } from "./firebase.js";
import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  Timestamp,
  deleteDoc,
  query,
  where,
} from "firebase/firestore";

export const SEAT_LOCK_COLLECTION = "seatLocks";
export const SEAT_LOCK_TTL_MS = 10 * 60 * 1000; // 10 minutes, matches the local lock

function lockToLocal(data) {
  if (!data) return null;
  return {
    lockId: data.lockId,
    tripId: data.tripId,
    seats: Array.isArray(data.seats) ? data.seats : [],
    originSeq: data.originSeq,
    destSeq: data.destSeq,
    userId: data.userId || null,
    expiresAt:
      data.expiresAt && typeof data.expiresAt.toMillis === "function"
        ? data.expiresAt.toMillis()
        : Number(data.expiresAt) || 0,
  };
}

// Live listener: every client sees locks written by every other client.
// onError is called (and the listener keeps the local fallback) if the
// collection cannot be read (offline / signed out / rules deny).
export function subscribeRemoteSeatLocks(onLocks, onError) {
  try {
    return onSnapshot(
      collection(db, SEAT_LOCK_COLLECTION),
      (snapshot) => {
        const now = Date.now();
        const locks = snapshot.docs
          .map((d) => lockToLocal(d.data()))
          .filter(Boolean)
          .filter((l) => l.expiresAt > now);
        onLocks(locks);
      },
      (error) => {
        console.warn("Remote seat locks unavailable, using local locks only:", error);
        if (onError) onError(error);
      },
    );
  } catch (error) {
    console.warn("Remote seat locks unavailable, using local locks only:", error);
    if (onError) onError(error);
    return () => {};
  }
}

// Transactional lock creation: reads all live locks for this trip and refuses
// if any non-expired lock overlaps the requested segment AND shares a seat.
// Returns the lockId on success; throws on collision or Firestore failure.
export async function createRemoteSeatLock({
  tripId,
  seats,
  originSeq,
  destSeq,
  userId,
}) {
  const lockId = "LOCK-" + Date.now() + "-" + Math.floor(Math.random() * 1000);
  const expiresAt = Timestamp.fromMillis(Date.now() + SEAT_LOCK_TTL_MS);

  await runTransaction(db, async (tx) => {
    const q = query(
      collection(db, SEAT_LOCK_COLLECTION),
      where("tripId", "==", tripId),
    );
    const snap = await tx.get(q);
    const now = Date.now();
    const clash = snap.docs.some((d) => {
      const l = lockToLocal(d.data());
      if (!l || l.expiresAt <= now) return false;
      const overlaps = Math.max(originSeq, l.originSeq) < Math.min(destSeq, l.destSeq);
      return overlaps && l.seats.some((s) => seats.includes(s));
    });
    if (clash) {
      throw new Error("SEAT_LOCK_COLLISION");
    }
    tx.set(doc(db, SEAT_LOCK_COLLECTION, lockId), {
      lockId,
      tripId,
      seats,
      originSeq,
      destSeq,
      userId: userId || "anonymous",
      expiresAt,
      createdAt: serverTimestamp(),
    });
  });

  return lockId;
}

// Best-effort release (payment done / user left checkout / timer expired).
// A missing doc is fine — the lock simply expired already.
export async function releaseRemoteSeatLock(lockId) {
  if (!lockId) return;
  try {
    await deleteDoc(doc(db, SEAT_LOCK_COLLECTION, lockId));
  } catch (error) {
    console.warn("Could not release remote seat lock", lockId, error);
  }
}
