// ConfirmSeats — live bus tracking helpers (Leaflet + OpenStreetMap).
//
// REAL GPS (Phase 5, 12 Dec 2026): the operator's phone writes to Firestore
// `livePositions/{tripId}` while sharing (src/lib/liveLocation.js).
// fetchLiveBusPosition() / subscribeLiveBusPosition() read that doc; a
// position counts as live only while fresh (< 90s) — otherwise the map
// falls back to simulateBusPosition() and the screen keeps its
// "DEMO — live GPS pending" label. liveBusPosition() turns a fresh live
// fix into the same { lat, lng, progress, nextStop, etaMinutes } shape the
// simulator returns, with the ETA computed from live speed + remaining
// route distance instead of the clock.
//
// Stop coordinates are approximate positions along the Purvanchal
// Expressway corridor (Lucknow → Ghazipur), good enough for a demo map.

import { AUTHORIZED_STOPS } from "../data/seedData.js";

// Approximate lat/lng per stop id (public geography, demo accuracy).
export const STOP_COORDS = {
  LKO: [26.8467, 80.9462], // Lucknow
  BBK: [26.9245, 81.1875], // Barabanki
  AMH: [26.165, 81.8], // Amethi / Inhauna
  SLN: [26.2644, 82.0722], // Sultanpur
  AYD: [26.7926, 82.1998], // Ayodhya
  AKB: [26.43, 82.55], // Ambedkar Nagar / Akbarpur
  AZM: [26.068, 83.1836], // Azamgarh
  MAU: [25.94, 83.56], // Mau
  GZP: [25.584, 83.577], // Ghazipur
  TND: [26.55, 82.65], // Tanda
};

export function coordsForStop(stopId) {
  return STOP_COORDS[stopId] || STOP_COORDS.LKO;
}

// Ordered polyline (lat/lng pairs) for a trip segment, origin → destination.
export function routePolyline(originId, destinationId) {
  const origin = AUTHORIZED_STOPS.find((s) => s.id === originId);
  const dest = AUTHORIZED_STOPS.find((s) => s.id === destinationId);
  if (!origin || !dest) return [coordsForStop("LKO"), coordsForStop("GZP")];
  const [fromSeq, toSeq] = [origin.sequence, dest.sequence].sort((a, b) => a - b);
  return AUTHORIZED_STOPS.filter(
    (s) => s.sequence >= fromSeq && s.sequence <= toSeq,
  ).map((s) => coordsForStop(s.id));
}

// --- REAL GPS (Phase 5, 12 Dec 2026) ---
// The operator's phone writes its position to Firestore
// `livePositions/{tripId}` while the trip is IN_PROGRESS
// (src/lib/liveLocation.js — operator taps "Start live sharing").
// fetchLiveBusPosition() reads that doc; subscribeLiveBusPosition() keeps
// the Track Bus map moving as new positions arrive. A position counts as
// live only while fresh (updatedAt < 90s old) and status is LIVE —
// anything else falls back to simulateBusPosition() and the screen keeps
// its "DEMO — live GPS pending" label. Every read fails soft (no doc,
// denied, offline) and returns null — never a crash.
import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { db } from "./firebase.js";

export const LIVE_POSITION_FRESH_MS = 90000;

function updatedAtMs(value) {
  if (value == null) return null;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (typeof value.seconds === "number") return value.seconds * 1000;
  return null;
}

// Normalize a livePositions doc (or a raw object) to the shape the map uses,
// or null when it is missing / malformed / stopped.
export function normalizeLivePosition(data) {
  if (!data || typeof data.lat !== "number" || typeof data.lng !== "number") {
    return null;
  }
  return {
    lat: data.lat,
    lng: data.lng,
    speedKmph:
      typeof data.speedKmph === "number" && data.speedKmph >= 0
        ? data.speedKmph
        : null,
    heading: typeof data.heading === "number" ? data.heading : null,
    status: data.status || "LIVE",
    updatedAtMs: updatedAtMs(data.updatedAt),
  };
}

export function isLiveFresh(live, nowMs = Date.now()) {
  if (!live || live.status !== "LIVE") return false;
  if (live.updatedAtMs == null) return false;
  return nowMs - live.updatedAtMs < LIVE_POSITION_FRESH_MS;
}

export async function fetchLiveBusPosition(tripId) {
  if (!tripId) return null;
  try {
    const snap = await getDoc(doc(db, "livePositions", String(tripId)));
    if (!snap.exists()) return null;
    return normalizeLivePosition(snap.data());
  } catch {
    // Denied / offline / no permission: demo fallback, no crash.
    return null;
  }
}

// Live subscription for the Track Bus map. Calls onData(normalized | null)
// on every change; returns an unsubscribe function. Errors (e.g. denied)
// deliver null once and keep the subscription quiet.
export function subscribeLiveBusPosition(tripId, onData, onError) {
  if (!tripId || typeof onData !== "function") return () => {};
  try {
    return onSnapshot(
      doc(db, "livePositions", String(tripId)),
      (snap) => {
        try {
          onData(snap.exists() ? normalizeLivePosition(snap.data()) : null);
        } catch {
          onData(null);
        }
      },
      () => {
        onData(null);
        if (typeof onError === "function") onError();
      },
    );
  } catch {
    onData(null);
    return () => {};
  }
}

function minutesOf(hhmm) {
  const [h, m] = String(hhmm || "00:00").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function haversineKm([lat1, lon1], [lat2, lon2]) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// Demo simulator: interpolates the bus along the route polyline by how far
// the clock is between departure and estimated arrival on the trip date.
// Returns { lat, lng, progress (0..1), status, nextStop, etaMinutes }.
export function simulateBusPosition(trip, now = new Date()) {
  const polyline = routePolyline(trip.originId, trip.destinationId);
  const stops = AUTHORIZED_STOPS.filter((s) => {
    const origin = AUTHORIZED_STOPS.find((x) => x.id === trip.originId);
    const dest = AUTHORIZED_STOPS.find((x) => x.id === trip.destinationId);
    return (
      origin &&
      dest &&
      s.sequence >= Math.min(origin.sequence, dest.sequence) &&
      s.sequence <= Math.max(origin.sequence, dest.sequence)
    );
  });

  const depMin = minutesOf(trip.departureTime);
  let arrMin = minutesOf(trip.estimatedArrivalTime);
  // Overnight trip: arrival time earlier than departure means next day.
  if (arrMin <= depMin) arrMin += 1440;
  const totalMin = Math.max(1, arrMin - depMin);
  const tripDate = trip.date || now.toISOString().slice(0, 10);
  const depDate = new Date(`${tripDate}T00:00:00`);
  depDate.setMinutes(depMin);
  const nowMin = (now - depDate) / 60000;

  let progress = nowMin / totalMin;
  let status = "EN_ROUTE";
  if (progress <= 0) {
    progress = 0;
    status = "NOT_STARTED";
  } else if (progress >= 1) {
    progress = 1;
    status = "ARRIVED";
  }

  // Walk the polyline by cumulative distance.
  const segLens = [];
  let totalLen = 0;
  for (let i = 1; i < polyline.length; i++) {
    const len = haversineKm(polyline[i - 1], polyline[i]);
    segLens.push(len);
    totalLen += len;
  }
  let target = progress * totalLen;
  let lat = polyline[0][0];
  let lng = polyline[0][1];
  let covered = 0;
  for (let i = 0; i < segLens.length; i++) {
    if (target <= covered + segLens[i] || i === segLens.length - 1) {
      const frac = segLens[i] === 0 ? 0 : (target - covered) / segLens[i];
      lat = polyline[i][0] + (polyline[i + 1][0] - polyline[i][0]) * frac;
      lng = polyline[i][1] + (polyline[i + 1][1] - polyline[i][1]) * frac;
      break;
    }
    covered += segLens[i];
  }

  // Next stop ahead of the bus + ETA from remaining time.
  const nextIdx =
    status === "ARRIVED"
      ? stops.length - 1
      : Math.min(
          stops.length - 1,
          Math.floor(progress * (stops.length - 1)) + 1,
        );
  const nextStop = stops[nextIdx] || stops[stops.length - 1];
  const etaMinutes = Math.max(0, Math.round((1 - progress) * totalMin));

  return { lat, lng, progress, status, nextStop, etaMinutes, totalMin };
}

// --- Live-position geometry (Phase 5) --------------------------------------
// Walk the route polyline and find where a GPS fix sits on it: how far
// along the route the bus is, and how far remains to any later point.
// Returns { alongKm, totalKm, nextIndex } — nextIndex is the first
// polyline vertex ahead of the fix.
function positionOnRoute(point, polyline) {
  let totalKm = 0;
  const segLens = [];
  for (let i = 1; i < polyline.length; i++) {
    const len = haversineKm(polyline[i - 1], polyline[i]);
    segLens.push(len);
    totalKm += len;
  }
  // Nearest segment by distance from the fix to the segment endpoints;
  // good enough for a highway route (stops are kilometres apart).
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < polyline.length; i++) {
    const d = haversineKm(point, polyline[i]);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  let alongKm = 0;
  for (let i = 0; i < bestIdx; i++) alongKm += segLens[i] || 0;
  return { alongKm, totalKm, nextIndex: Math.min(bestIdx + 1, polyline.length - 1) };
}

function stopsOnRoute(trip) {
  const origin = AUTHORIZED_STOPS.find((s) => s.id === trip.originId);
  const dest = AUTHORIZED_STOPS.find((s) => s.id === trip.destinationId);
  if (!origin || !dest) return [];
  return AUTHORIZED_STOPS.filter(
    (s) =>
      s.sequence >= Math.min(origin.sequence, dest.sequence) &&
      s.sequence <= Math.max(origin.sequence, dest.sequence),
  );
}

// Turn a FRESH live fix into the same shape simulateBusPosition() returns,
// so the map + progress bar need no special case. ETA comes from live speed
// + remaining route distance; below 5 km/h (standing traffic / halted) the
// speed is meaningless, so the clock-based simulator ETA is used instead.
// Returns null when the fix is not fresh.
export function liveBusPosition(trip, live, now = new Date()) {
  if (!trip || !isLiveFresh(live, now.getTime())) return null;
  const polyline = routePolyline(trip.originId, trip.destinationId);
  const stops = stopsOnRoute(trip);
  const onRoute = positionOnRoute([live.lat, live.lng], polyline);
  const progress =
    onRoute.totalKm > 0
      ? Math.min(1, Math.max(0, onRoute.alongKm / onRoute.totalKm))
      : 0;
  const remainingKm = Math.max(0, onRoute.totalKm - onRoute.alongKm);
  const sim = simulateBusPosition(trip, now);
  const status = progress >= 1 ? "ARRIVED" : "EN_ROUTE";
  // Next stop ahead of the bus: first stop whose coordinates lie beyond
  // the fix along the route.
  let nextStop = stops[stops.length - 1] || null;
  for (const stop of stops) {
    const stopOnRoute = positionOnRoute(coordsForStop(stop.id), polyline);
    if (stopOnRoute.alongKm >= onRoute.alongKm - 0.5) {
      nextStop = stop;
      break;
    }
  }
  let etaMinutes = sim.etaMinutes;
  if (live.speedKmph != null && live.speedKmph >= 5) {
    etaMinutes = Math.max(0, Math.round((remainingKm / live.speedKmph) * 60));
  }
  return {
    lat: live.lat,
    lng: live.lng,
    progress,
    status,
    nextStop,
    etaMinutes,
    totalMin: sim.totalMin,
    speedKmph: live.speedKmph,
    live: true,
  };
}

// Minutes from the bus's live position to one boarding stop (by stop id),
// from live speed + distance along the route. Null when there is no fresh
// live fix, no usable speed, or the stop is behind the bus.
export function minutesFromLiveToStop(trip, live, stopId, now = new Date()) {
  if (!trip || !stopId || !isLiveFresh(live, now.getTime())) return null;
  if (live.speedKmph == null || live.speedKmph < 5) return null;
  const polyline = routePolyline(trip.originId, trip.destinationId);
  const stopCoords = coordsForStop(stopId);
  const busOnRoute = positionOnRoute([live.lat, live.lng], polyline);
  const stopOnRoute = positionOnRoute(stopCoords, polyline);
  const aheadKm = stopOnRoute.alongKm - busOnRoute.alongKm;
  if (aheadKm <= 0.5) return null; // already at / past this stop
  return Math.max(0, Math.round((aheadKm / live.speedKmph) * 60));
}
