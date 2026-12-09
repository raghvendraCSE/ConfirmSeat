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
// ignoreUserId: locks owned by this user are skipped (the checkout flow uses
// this when converting its own 10-minute hold into a booking hold — the two
// locks overlap by design, same seats, same user).
export async function createRemoteSeatLock({
  tripId,
  seats,
  originSeq,
  destSeq,
  userId,
  lockId: forcedLockId,
  expiresAt: forcedExpiresAt,
  ignoreUserId,
}) {
  const lockId =
    forcedLockId ||
    "LOCK-" + Date.now() + "-" + Math.floor(Math.random() * 1000);
  const expiresAt =
    forcedExpiresAt || Timestamp.fromMillis(Date.now() + SEAT_LOCK_TTL_MS);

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
      if (ignoreUserId && l.userId === ignoreUserId) return false;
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

// Long-lived seat hold for a CONFIRMED booking. A passenger may only list their
// own bookings (firestore.rules), so confirmed seats would otherwise look free
// to every other passenger. This hold — visible to all signed-in clients via
// the seatLocks listener — keeps the seats blocked until the trip departs.
// lockId is deterministic ("HOLD-" + bookingId) so cancel can release it
// without storing an extra id on the booking doc (rules forbid extra keys).
// expiresAtMillis should be the trip departure time; falls back to +24h.
export async function createBookingHoldLock({
  tripId,
  seats,
  originSeq,
  destSeq,
  userId,
  bookingId,
  expiresAtMillis,
}) {
  const departure = Number(expiresAtMillis);
  const expiresAt = Timestamp.fromMillis(
    departure > Date.now() ? departure : Date.now() + 24 * 60 * 60 * 1000,
  );
  return createRemoteSeatLock({
    tripId,
    seats,
    originSeq,
    destSeq,
    userId,
    lockId: "HOLD-" + bookingId,
    expiresAt,
    ignoreUserId: userId,
  });
}

// Best-effort release of a booking hold (passenger cancelled). A missing doc is
// fine; an unreleased hold self-expires at trip departure.
export async function releaseBookingHoldLock(bookingId) {
  if (!bookingId) return;
  try {
    await deleteDoc(doc(db, SEAT_LOCK_COLLECTION, "HOLD-" + bookingId));
  } catch (error) {
    console.warn("Could not release booking hold lock", bookingId, error);
  }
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
