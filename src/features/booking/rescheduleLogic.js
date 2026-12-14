// Pure reschedule helpers (15 Dec 2026): seat capacity + candidate filter.
// Kept dependency-free so unit tests can import them without Firebase.
import { tripServesSegment } from "../../data/routes.js";

// Real seat capacity for a reschedule candidate. Raw trip docs do NOT
// carry totalCapacity (search results add it), so derive it from the
// vehicle. Returns 0 when unknown — callers must not invent seats.
export function rescheduleSeatCapacity(trip, vehicles = []) {
  const fromTrip = Number(trip?.totalCapacity) || 0;
  if (fromTrip > 0) return fromTrip;
  const vehicle = (vehicles || []).find((v) => v.id === trip?.vehicleId);
  return Number(vehicle?.approvedCapacity || vehicle?.capacity) || 0;
}

// A trip the passenger can reschedule onto: serves their segment (not
// just exact origin/destination), scheduled, not in the past, and not a
// women-only car for a non-female passenger.
export function isRescheduleCandidate(trip, booking, todayIso) {
  if (!trip || !booking) return false;
  if (trip.id === booking.tripId) return false;
  if (trip.status !== "SCHEDULED") return false;
  if (trip.date && todayIso && trip.date < todayIso) return false;
  if (trip.womenOnly && booking.passengerGender !== "Female") return false;
  return tripServesSegment(trip, booking.originId, booking.destinationId);
}
