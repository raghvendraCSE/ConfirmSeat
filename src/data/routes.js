// ConfirmSeats — route stop order + boarding points (14 Dec 2026).
//
// Why this file exists: the 8 enabled cities used to share ONE global
// sequence (LKO 0, AYD 1, AZM 2, GKP 3, MAU 4, VNS 5, GZP 6, BUI 7) with
// the branch cities Gorakhpur/Varanasi interleaved into the main line.
// Search never checked the trip's origin/destination, so a Lucknow ->
// Ghazipur car showed up for a Lucknow -> Gorakhpur search, and a reverse
// Ghazipur -> Lucknow search could book the outward car.
//
// Fix: every route has its OWN ordered stop list. A trip is valid only
// when both ends sit on one route (either direction — jaana and wapsi).
// Search shows a trip only when the passenger's From -> To segment lies
// inside the trip's segment on the same route, in the same direction.
//
// Seat-claim units deliberately stay in the global `sequence` space of
// AUTHORIZED_STOPS: existing bookings, seatMaps claims ("<seat>_<unit>")
// and live holds already use those numbers, and along any single route
// the global sequence is monotonic (main 0,1,2,4,6,7; Gorakhpur branch
// 0,1,3; Varanasi branch 0,1,2,5), so segment-overlap maths on one trip
// is identical to route-index maths. Changing the unit space would orphan
// existing claims and could double-book seats on already-sold trips.

export const ROUTES = [
  {
    id: "purvanchal-main",
    stops: ["LKO", "AYD", "AZM", "MAU", "GZP", "BUI"],
  },
  {
    id: "gorakhpur-branch",
    stops: ["LKO", "AYD", "GKP"],
  },
  {
    id: "varanasi-branch",
    stops: ["LKO", "AYD", "AZM", "VNS"],
  },
];

// The route that contains both stops, with each stop's index on it.
// Returns null when the pair is not on any single route (e.g. Gorakhpur
// -> Varanasi, or Mau -> Gorakhpur): no car runs that pair today.
export function routeBetween(fromId, toId) {
  if (!fromId || !toId || fromId === toId) return null;
  for (const route of ROUTES) {
    const fromIndex = route.stops.indexOf(fromId);
    const toIndex = route.stops.indexOf(toId);
    if (fromIndex !== -1 && toIndex !== -1) {
      return { route, fromIndex, toIndex, forward: toIndex > fromIndex };
    }
  }
  return null;
}

// A trip may be published in EITHER direction (outbound or return) as
// long as both ends are on one route.
export function isValidTripRoute(originId, destinationId) {
  return routeBetween(originId, destinationId) !== null;
}

// Does this trip serve a passenger travelling fromId -> toId? The car
// must pass the passenger's boarding city before their drop city, in the
// passenger's direction. Boarding at an intermediate stop is allowed;
// the reverse direction and other branches are not.
export function tripServesSegment(trip, fromId, toId) {
  if (!trip) return false;
  const passenger = routeBetween(fromId, toId);
  if (!passenger) return false;
  const tripRoute = routeBetween(trip.originId, trip.destinationId);
  if (!tripRoute || tripRoute.route.id !== passenger.route.id) return false;
  if (tripRoute.forward !== passenger.forward) return false;
  const tripLo = Math.min(tripRoute.fromIndex, tripRoute.toIndex);
  const tripHi = Math.max(tripRoute.fromIndex, tripRoute.toIndex);
  const passLo = Math.min(passenger.fromIndex, passenger.toIndex);
  const passHi = Math.max(passenger.fromIndex, passenger.toIndex);
  return passLo >= tripLo && passHi <= tripHi;
}

// For a running (IN_PROGRESS) trip: has the car already crossed the
// passenger's boarding stop? currentStopId is the last stop the operator
// marked. Unknown/unmarked current stop = not crossed.
export function tripHasCrossedStop(trip, stopId) {
  if (!trip || !trip.currentStopId) return false;
  const tripRoute = routeBetween(trip.originId, trip.destinationId);
  if (!tripRoute) return false;
  const currentIndex = tripRoute.route.stops.indexOf(trip.currentStopId);
  const stopIndex = tripRoute.route.stops.indexOf(stopId);
  if (currentIndex === -1 || stopIndex === -1) return false;
  return tripRoute.forward
    ? stopIndex <= currentIndex
    : stopIndex >= currentIndex;
}

// --- Boarding / drop points per enabled city (both directions) ---
// Seeded with the famous pickup points of each city. The operator picks
// one when publishing (boarding point at the origin, drop point at the
// destination; the auto return trip swaps them) and may write their own
// point when theirs is not listed — the real points come from operators,
// so the list grows from use, not from guesswork. Names are shown through
// L() so Hindi mode stays fully Hindi; a custom operator-written point is
// shown as entered, like other operator data.
export const BOARDING_POINTS = {
  LKO: ["Charbagh", "Alambagh", "Gomti Nagar", "Polytechnic Chauraha", "Awadh Chauraha"],
  AYD: ["Ayodhya Bus Stand", "Naya Ghat", "Ayodhya Dham Railway Station", "Ayodhya Main Chauraha"],
  AZM: ["Azamgarh Bus Stand", "Azamgarh Railway Station", "Azamgarh Main Chauraha", "Azamgarh Highway Point"],
  MAU: ["Mau Bus Stand", "Mau Railway Station", "Mau Main Chauraha", "Mau Highway Point"],
  GZP: ["Ghazipur Bus Stand", "Ghazipur Railway Station", "Ghazipur Main Chauraha", "Ghazipur Highway Point"],
  BUI: ["Ballia Bus Stand", "Ballia Railway Station", "Ballia Main Chauraha", "Ballia Highway Point"],
  GKP: ["Gorakhpur Railway Station", "Kachahari Bus Stand", "Medical College Gate", "Gorakhpur Main Chauraha"],
  VNS: ["Varanasi Cantt Railway Station", "Varanasi Cantt Bus Stand", "Lanka Chauraha", "BHU Gate"],
};

export function boardingPointsFor(cityId) {
  return BOARDING_POINTS[cityId] || [];
}

export function defaultBoardingPoint(cityId) {
  return boardingPointsFor(cityId)[0] || "";
}

// Boarding-point coordinates (OpenStreetMap Nominatim, ODbL). Where OSM
// has no separate point (some bus stands), the city centre is used —
// close enough for nearest-point distance, labelled approximate in UI.
export const BOARDING_POINT_COORDS = {
  LKO: { "Charbagh": [26.8335, 80.9264], "Alambagh": [26.814, 80.9025], "Gomti Nagar": [26.8612, 81.0039], "Polytechnic Chauraha": [26.8734, 80.996], "Awadh Chauraha": [26.8381, 80.9346] },
  AYD: { "Ayodhya Bus Stand": [26.7991, 82.2052], "Naya Ghat": [26.8112, 82.2076], "Ayodhya Dham Railway Station": [26.7991, 82.2052], "Ayodhya Main Chauraha": [26.7991, 82.2052] },
  AZM: { "Azamgarh Bus Stand": [26.0654, 83.1844], "Azamgarh Railway Station": [26.039, 83.1617], "Azamgarh Main Chauraha": [26.0654, 83.1844], "Azamgarh Highway Point": [26.0654, 83.1844] },
  MAU: { "Mau Bus Stand": [25.9365, 83.568], "Mau Railway Station": [25.9381, 83.5634], "Mau Main Chauraha": [25.9381, 83.5634], "Mau Highway Point": [25.9381, 83.5634] },
  GZP: { "Ghazipur Bus Stand": [25.5874, 83.5904], "Ghazipur Railway Station": [25.5835, 83.5679], "Ghazipur Main Chauraha": [25.5874, 83.5904], "Ghazipur Highway Point": [25.5874, 83.5904] },
  BUI: { "Ballia Bus Stand": [25.7557, 84.1503], "Ballia Railway Station": [25.7594, 84.1489], "Ballia Main Chauraha": [25.7557, 84.1503], "Ballia Highway Point": [25.7557, 84.1503] },
  GKP: { "Gorakhpur Railway Station": [26.7593, 83.3793], "Kachahari Bus Stand": [26.76, 83.3668], "Medical College Gate": [26.76, 83.3668], "Gorakhpur Main Chauraha": [26.76, 83.3668] },
  VNS: { "Varanasi Cantt Railway Station": [25.3276, 82.9862], "Varanasi Cantt Bus Stand": [25.3356, 83.0076], "Lanka Chauraha": [25.3356, 83.0076], "BHU Gate": [25.2677, 82.9913] },
};

// Straight-line distance in km (haversine) — for 'nearest point'
// suggestions only, always shown as approximate.
export function distanceKm(a, b) {
  if (!a || !b) return null;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
