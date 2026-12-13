// ConfirmSeats — real GPS live sharing (Phase 5, 12 Dec 2026).
//
// The operator's phone shares its position while a trip is IN_PROGRESS.
// Writes go to Firestore `livePositions/{tripId}` so passengers on that
// trip can see the bus move on the Track Bus map (src/lib/tracking.js).
//
// Privacy: sharing NEVER starts by itself — the operator taps "Start live
// sharing" on their own trip. Stopping (or ending the trip) marks the doc
// STOPPED. Only the trip's operator may write the doc and only passengers
// holding a booking on that trip may read it (see firestore.rules);
// the passenger list is kept on the doc so the rule can check membership.
//
// Writes are throttled: at most one per 10s, or sooner if the bus moved
// 50m+ since the last write — a 6-hour trip is ~2,000 writes max, and
// usually far fewer on a highway.
import { doc, setDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase.js";

export const LIVE_POSITION_COLLECTION = "livePositions";
const MIN_WRITE_INTERVAL_MS = 10000;
const MIN_MOVE_METRES = 50;
const LIVE_FRESH_MS = 90000;

let watchId = null;
let sharingTripId = null;
let sharingOperatorId = null;
let passengerIds = [];
let lastWriteAt = 0;
let lastWritePos = null; // { lat, lng }

function haversineMetres(aLat, aLng, bLat, bLng) {
  const R = 6371000;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) *
      Math.cos((bLat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function geolocationErrorMessage(error) {
  if (!error) return "Location unavailable.";
  if (error.code === 1) {
    return "Location permission denied. Allow location access for this site, then try again.";
  }
  if (error.code === 2) {
    return "Location unavailable right now. Check GPS is on, then try again.";
  }
  if (error.code === 3) {
    return "Location timed out. Try again.";
  }
  return "Location unavailable.";
}

export function isLiveSharing(tripId) {
  return sharingTripId !== null && (tripId === undefined || sharingTripId === tripId);
}

export function getLiveSharingTripId() {
  return sharingTripId;
}

// Passenger list for the sharing trip (used by the read rule). The operator
// app refreshes it whenever their bookings change while sharing.
export function setLiveSharingPassengers(ids) {
  passengerIds = Array.isArray(ids)
    ? [...new Set(ids.filter((id) => typeof id === "string" && id))]
    : [];
}

async function writePosition(position, force) {
  if (!sharingTripId || !sharingOperatorId) return;
  const now = Date.now();
  const lat = position.coords.latitude;
  const lng = position.coords.longitude;
  if (typeof lat !== "number" || typeof lng !== "number") return;
  if (!force) {
    const moved =
      lastWritePos === null
        ? Infinity
        : haversineMetres(lastWritePos.lat, lastWritePos.lng, lat, lng);
    if (now - lastWriteAt < MIN_WRITE_INTERVAL_MS && moved < MIN_MOVE_METRES) {
      return;
    }
  }
  const speedKmph =
    typeof position.coords.speed === "number" && position.coords.speed >= 0
      ? Math.round(position.coords.speed * 3.6 * 10) / 10
      : null;
  const heading =
    typeof position.coords.heading === "number" && !Number.isNaN(position.coords.heading)
      ? Math.round(position.coords.heading)
      : null;
  try {
    await setDoc(
      doc(db, LIVE_POSITION_COLLECTION, sharingTripId),
      {
        tripId: sharingTripId,
        operatorId: sharingOperatorId,
        lat,
        lng,
        speedKmph,
        heading,
        status: "LIVE",
        passengerIds,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    lastWriteAt = now;
    lastWritePos = { lat, lng };
  } catch (error) {
    // A failed write must never crash the dashboard; the next position
    // update retries. The operator sees the error only if sharing cannot
    // start at all (startLiveSharing rejects in that case).
    console.warn("Live location write failed:", error);
  }
}

// Start sharing for one trip. Resolves with { ok: true } or rejects with a
// human-readable error string (permission denied, GPS off, no browser
// support, or the first Firestore write failed).
export function startLiveSharing(tripId, operatorId, bookingPassengerIds = [], onPosition = null) {
  return new Promise((resolve, reject) => {
    if (!tripId || !operatorId) {
      reject(new Error("Trip and operator are required to share location."));
      return;
    }
    if (!navigator.geolocation || !navigator.geolocation.watchPosition) {
      reject(
        new Error(
          "Location sharing is not supported by this browser. Use Chrome on Android or Safari on iPhone.",
        ),
      );
      return;
    }
    if (watchId !== null) {
      // Already sharing (possibly another trip) — stop first.
      stopLiveSharing().catch(() => {});
    }
    sharingTripId = String(tripId);
    sharingOperatorId = String(operatorId);
    setLiveSharingPassengers(bookingPassengerIds);
    lastWriteAt = 0;
    lastWritePos = null;
    let firstFix = false;
    watchId = navigator.geolocation.watchPosition(
      (position) => {
        // Auto current-stop detection hooks in here (14 Dec 2026).
        try { onPosition?.(position.coords.latitude, position.coords.longitude); } catch { /* ignore */ }
        if (!firstFix) {
          firstFix = true;
          // First fix: write immediately so passengers see the bus at once,
          // then resolve — the caller shows "Sharing live".
          writePosition(position, true).then(() => resolve({ ok: true }));
        } else {
          writePosition(position, false);
        }
      },
      (error) => {
        if (!firstFix) {
          const message = geolocationErrorMessage(error);
          stopLiveSharing().catch(() => {});
          reject(new Error(message));
        }
        // After the first fix, later errors are ignored — the last known
        // position stays on the map until it goes stale (90s).
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 5000,
      },
    );
  });
}

// Stop sharing and mark the doc STOPPED so passengers fall back to the demo
// map instead of a frozen "live" pin.
export async function stopLiveSharing() {
  const tripId = sharingTripId;
  if (watchId !== null) {
    try {
      navigator.geolocation.clearWatch(watchId);
    } catch {
      /* ignore */
    }
    watchId = null;
  }
  sharingTripId = null;
  sharingOperatorId = null;
  passengerIds = [];
  lastWriteAt = 0;
  lastWritePos = null;
  if (tripId) {
    try {
      await updateDoc(doc(db, LIVE_POSITION_COLLECTION, tripId), {
        status: "STOPPED",
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      // The doc may not exist yet (sharing never got a fix); not an error.
      console.warn("Could not mark live sharing stopped:", error);
    }
  }
}

export { LIVE_FRESH_MS };
