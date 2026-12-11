// ConfirmSeats — Firestore-backed seat locks and permanent seat claims
// (real-time, cross-device).
//
// Local seatLocks state remains as the OFFLINE FALLBACK: if Firestore is
// unreachable or the user is signed out, booking keeps working locally and
// remote locks are simply empty.
//
// Data model (every transaction below reads DOCUMENT REFERENCES only — the
// web SDK's tx.get() does not accept queries):
//
//   seatLocks/{tripId}   temporary 10-minute holds, one entry per user:
//     { tripId, updatedAt,
//       holds: { [uid]: { lockId, tripId, seats:[n], originSeq, destSeq,
//                         userId, expiresAt: ms epoch } } }
//
//   seatMaps/{tripId}    PERMANENT claims of confirmed bookings. One key per
//                        seat per route segment unit ("<seat>_<unit>", where a
//                        booking from originSeq to destSeq claims the units
//                        originSeq .. destSeq-1):
//     { tripId, lastBookingId, updatedAt, claims: { "12_3": "CS-123456" } }
//
// Writes touch only the caller's own keys (claims.<key>, holds.<uid>) through
// explicit field-path updates, never by replacing a whole map.
// A claim key can only be ADDED (never changed) together with its booking in
// the same transaction, so two passengers cannot claim the same seat on an
// overlapping segment. Passengers cannot read each other's bookings, so
// seatMaps is how everybody sees confirmed seats. Rules: firestore.rules.

import { db } from "./firebase.js";
import {
  FieldPath,
  collection,
  deleteField,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";

export const SEAT_LOCK_COLLECTION = "seatLocks";
export const SEAT_MAP_COLLECTION = "seatMaps";
export const SEAT_LOCK_TTL_MS = 10 * 60 * 1000; // 10 minutes, matches the local lock

const CLAIM_NEVER_EXPIRES = Number.MAX_SAFE_INTEGER;

// lockId -> { tripId, userId } so releaseRemoteSeatLock(lockId) keeps its
// original one-argument signature.
const ownLocks = new Map();

// Claim keys for a booking: one per seat per route-segment unit.
export function seatClaimKeys(seats, originSeq, destSeq) {
  if (
    !Array.isArray(seats) ||
    !seats.length ||
    !seats.every((s) => Number.isInteger(s)) ||
    !Number.isInteger(originSeq) ||
    !Number.isInteger(destSeq) ||
    destSeq <= originSeq
  ) {
    throw new Error("SEAT_CLAIM_INVALID");
  }
  const keys = [];
  seats.forEach((seat) => {
    for (let unit = originSeq; unit < destSeq; unit += 1) {
      keys.push(`${seat}_${unit}`);
    }
  });
  return keys;
}

function holdToLocal(tripId, hold) {
  if (!hold || typeof hold !== "object") return null;
  return {
    lockId: hold.lockId,
    tripId: hold.tripId || tripId,
    seats: Array.isArray(hold.seats) ? hold.seats : [],
    originSeq: hold.originSeq,
    destSeq: hold.destSeq,
    userId: hold.userId || null,
    expiresAt: Number(hold.expiresAt) || 0,
  };
}

// Turn the permanent claims of one trip into pseudo-locks that never expire,
// so getOccupiedSeatsForSegment() treats confirmed seats as taken.
function claimsToLocal(tripId, claims) {
  const out = [];
  Object.keys(claims || {}).forEach((key) => {
    const [seatText, unitText] = key.split("_");
    const seat = Number(seatText);
    const unit = Number(unitText);
    if (!Number.isInteger(seat) || !Number.isInteger(unit)) return;
    out.push({
      lockId: `CLAIM-${tripId}-${key}`,
      tripId,
      seats: [seat],
      originSeq: unit,
      destSeq: unit + 1,
      userId: null,
      expiresAt: CLAIM_NEVER_EXPIRES,
    });
  });
  return out;
}

// Live listener: every client sees holds and confirmed seats written by every
// other client. onError is called (and the local fallback keeps working) if a
// collection cannot be read (offline / signed out / rules deny).
export function subscribeRemoteSeatLocks(onLocks, onError) {
  let holds = [];
  let claims = [];
  const emit = () => onLocks([...holds, ...claims]);
  const fail = (error) => {
    console.warn("Remote seat locks unavailable, using local locks only:", error);
    if (onError) onError(error);
  };

  try {
    const stopHolds = onSnapshot(
      collection(db, SEAT_LOCK_COLLECTION),
      (snapshot) => {
        const now = Date.now();
        holds = [];
        snapshot.docs.forEach((d) => {
          const data = d.data() || {};
          Object.values(data.holds || {}).forEach((hold) => {
            const lock = holdToLocal(d.id, hold);
            if (lock && lock.expiresAt > now) holds.push(lock);
          });
        });
        emit();
      },
      fail,
    );
    const stopClaims = onSnapshot(
      collection(db, SEAT_MAP_COLLECTION),
      (snapshot) => {
        claims = [];
        snapshot.docs.forEach((d) => {
          claims.push(...claimsToLocal(d.id, (d.data() || {}).claims));
        });
        emit();
      },
      fail,
    );
    return () => {
      stopHolds();
      stopClaims();
    };
  } catch (error) {
    fail(error);
    return () => {};
  }
}

// Live listener for CONFIRMED seats only (seatMaps claims), for guests.
// Guests cannot read seatLocks (live holds are keyed by uid) and cannot
// book, so they only need the permanent claims to see which seats are
// taken. Claims carry no PII (keys "<seat>_<unit>" -> bookingId), and the
// rules open seatMaps list/get to everyone. Signed-in users keep using
// subscribeRemoteSeatLocks() (holds + claims).
export function subscribeRemoteSeatClaims(onLocks, onError) {
  const fail = (error) => {
    console.warn("Remote seat claims unavailable, using local locks only:", error);
    if (onError) onError(error);
  };
  try {
    const stopClaims = onSnapshot(
      collection(db, SEAT_MAP_COLLECTION),
      (snapshot) => {
        const claims = [];
        snapshot.docs.forEach((d) => {
          claims.push(...claimsToLocal(d.id, (d.data() || {}).claims));
        });
        onLocks(claims);
      },
      fail,
    );
    return () => {
      stopClaims();
    };
  } catch (error) {
    fail(error);
    return () => {};
  }
}

// Transactional hold creation. Reads the trip's two documents BY REFERENCE
// (seatMaps/{tripId} and seatLocks/{tripId}) and refuses if a seat is already
// claimed by a confirmed booking, or held by another user's live hold, on an
// overlapping segment. Returns the lockId on success; throws on collision or
// Firestore failure.
export async function createRemoteSeatLock({
  tripId,
  seats,
  originSeq,
  destSeq,
  userId,
}) {
  if (!userId) throw new Error("SEAT_LOCK_SIGNIN_REQUIRED");
  const keys = seatClaimKeys(seats, originSeq, destSeq);
  const lockId = "LOCK-" + Date.now() + "-" + Math.floor(Math.random() * 1000);
  const expiresAt = Date.now() + SEAT_LOCK_TTL_MS;
  const lockRef = doc(db, SEAT_LOCK_COLLECTION, tripId);
  const mapRef = doc(db, SEAT_MAP_COLLECTION, tripId);

  await runTransaction(db, async (tx) => {
    const lockSnap = await tx.get(lockRef);
    const mapSnap = await tx.get(mapRef);

    const claims = mapSnap.exists() ? mapSnap.data().claims || {} : {};
    if (keys.some((key) => Object.prototype.hasOwnProperty.call(claims, key))) {
      throw new Error("SEAT_LOCK_COLLISION");
    }

    const now = Date.now();
    const holds = lockSnap.exists() ? lockSnap.data().holds || {} : {};
    const clash = Object.entries(holds).some(([holder, hold]) => {
      if (holder === userId) return false; // our own earlier hold is replaced
      const l = holdToLocal(tripId, hold);
      if (!l || l.expiresAt <= now) return false;
      const overlaps =
        Math.max(originSeq, l.originSeq) < Math.min(destSeq, l.destSeq);
      return overlaps && l.seats.some((s) => seats.includes(s));
    });
    if (clash) {
      throw new Error("SEAT_LOCK_COLLISION");
    }

    const hold = {
      lockId,
      tripId,
      seats,
      originSeq,
      destSeq,
      userId,
      expiresAt,
    };

    // Write ONLY this user's entry. An existing document is changed with an
    // explicit field-path update (holds.<uid>), so other users' holds are never
    // touched; a missing document is created with just this one entry.
    if (lockSnap.exists()) {
      tx.update(
        lockRef,
        new FieldPath("holds", userId),
        hold,
        "tripId",
        tripId,
        "updatedAt",
        serverTimestamp(),
      );
    } else {
      tx.set(lockRef, {
        tripId,
        holds: { [userId]: hold },
        updatedAt: serverTimestamp(),
      });
    }
  });

  ownLocks.set(lockId, { tripId, userId });
  return lockId;
}

// Best-effort release (payment done / user left checkout / timer expired).
// A missing doc is fine — the lock simply expired already.
export async function releaseRemoteSeatLock(lockId) {
  if (!lockId) return;
  const owner = ownLocks.get(lockId);
  if (!owner) return; // not created in this session; it expires on its own
  ownLocks.delete(lockId);
  try {
    // Remove ONLY the caller's own entry (holds.<uid>). updateDoc on a missing
    // document fails with not-found, which is fine: nothing is held.
    await updateDoc(
      doc(db, SEAT_LOCK_COLLECTION, owner.tripId),
      new FieldPath("holds", owner.userId),
      deleteField(),
      "updatedAt",
      serverTimestamp(),
    );
  } catch (error) {
    console.warn("Could not release remote seat lock", lockId, error);
  }
}
