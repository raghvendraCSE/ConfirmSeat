// ConfirmSeats — live bus tracking helpers (Leaflet + OpenStreetMap).
//
// REAL GPS HOOKUP POINT — read this first:
//   fetchLiveBusPosition(tripId) is the ONE function a real GPS feed plugs
//   into. Today it returns null (no operator GPS exists yet), so the map
//   falls back to simulateBusPosition(), which moves the bus along the
//   expressway between the trip's departure and arrival times. The Track Bus
//   screen is always labelled "DEMO — live GPS pending" while the simulator
//   is in use. When real GPS is ready, make fetchLiveBusPosition() return
//   { lat, lng, speedKmph, updatedAt } from the operator's feed (Firestore
//   doc, Realtime DB node, or a REST endpoint) and the map will use it
//   automatically — nothing else needs to change.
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

// --- REAL GPS HOOKUP (see header comment) ---
// eslint-disable-next-line no-unused-vars
export async function fetchLiveBusPosition(tripId) {
  // TODO: plug a real operator GPS feed here.
  // Return { lat, lng, speedKmph, updatedAt } or null when unavailable.
  return null;
}

function minutesOf(hhmm) {
  const [h, m] = String(hhmm || "00:00").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function haversineKm([lat1, lon1], [lat2, lon2]) {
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
