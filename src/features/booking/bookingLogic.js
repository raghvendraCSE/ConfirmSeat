import { AUTHORIZED_STOPS, INITIAL_TRIPS } from '../../data/seedData.js';
import { isValidAadhaar, isValidReg, isValidDl } from '../operator/operatorLogic.js';

    // Helper: Calculate fare between 2 stops
export const calculateFare = (trip, origId, destId) => {
      // Unknown/legacy stop ids (e.g. old 'SLN') must never crash the fare
      // calc: fall back to Lucknow (origin) / Ghazipur (destination).
      const orig = AUTHORIZED_STOPS.find(s => s.id === origId) || AUTHORIZED_STOPS[0];
      const dest = AUTHORIZED_STOPS.find(s => s.id === destId)
        || AUTHORIZED_STOPS.find(s => s.id === 'GZP')
        || AUTHORIZED_STOPS[AUTHORIZED_STOPS.length - 1];
      const dist = Math.abs(dest.km - orig.km);
      const rawFare = (dist * (trip.farePerKm || 1.2)) + (trip.baseFare || 50);
      return Math.round(rawFare / 10) * 10; // Rounded to nearest ₹10
    };

    // --- SEGMENT OVERLAP LOGIC (THE HEART OF CONFIRM SEATS) ---
    // Two bookings [A, B] and [C, D] overlap if and only if: Max(A, C) < Min(B, D)
export const doSegmentsOverlap = (start1, end1, start2, end2) => {
      // Normalise direction first: on a return trip (e.g. Ghazipur→Lucknow)
      // fromSeq > toSeq, and without this a booked/locked seat on the
      // reverse leg looked empty (P0 fix, 15 Dec 2026).
      const a1 = Math.min(start1, end1);
      const b1 = Math.max(start1, end1);
      const a2 = Math.min(start2, end2);
      const b2 = Math.max(start2, end2);
      return Math.max(a1, a2) < Math.min(b1, b2);
    };

    // Calculate occupied seat numbers for a specific segment on a trip.
    // blockedSeats (operator-blocked, e.g. "1,2" from the dashboard) count
    // as occupied too — before 13 Dec 2026 the seat map never read them,
    // so a blocked seat could still be booked. Values may arrive as
    // strings ("1") or numbers (1); both are normalised here.
export const getOccupiedSeatsForSegment = (tripId, fromSeq, toSeq, bookings, activeLocks, blockedSeats = []) => {
      const occupied = new Set();
      const now = Date.now();

      (Array.isArray(blockedSeats) ? blockedSeats : []).forEach((s) => {
        const n = Number(s);
        if (Number.isInteger(n) && n > 0) occupied.add(n);
      });

      // Check confirmed bookings
      bookings.filter(b => b.tripId === tripId && b.status === 'CONFIRMED').forEach(b => {
        // Derive the segment from stop ids when present: bookings made
        // before the 14 Dec 2026 sequence renumbering carry old seq
        // numbers that no longer match the route order.
        const seqOf = (id, fallback) => {
          const stop = AUTHORIZED_STOPS.find((x) => x.id === id);
          return stop ? stop.sequence : fallback;
        };
        const bFrom = Math.min(seqOf(b.originId, b.originSeq), seqOf(b.destinationId, b.destSeq));
        const bTo = Math.max(seqOf(b.originId, b.originSeq), seqOf(b.destinationId, b.destSeq));
        const qFrom = Math.min(fromSeq, toSeq);
        const qTo = Math.max(fromSeq, toSeq);
        if (doSegmentsOverlap(qFrom, qTo, bFrom, bTo)) {
          b.seats.forEach(s => occupied.add(s));
        }
      });

      // Check active locks (valid within 10 min window)
      activeLocks.filter(l => l.tripId === tripId && l.expiresAt > now).forEach(l => {
        if (doSegmentsOverlap(fromSeq, toSeq, l.originSeq, l.destSeq)) {
          l.seats.forEach(s => occupied.add(s));
        }
      });

      return Array.from(occupied);
    };


    // --- REAL SELF-TESTS (run live against the booking logic) ---
export const runTests = () => {
      const trip = { farePerKm: 1.15, baseFare: 60 };
      const lockTest = [{ tripId: 'T', seats: [4], originSeq: 0, destSeq: 3, expiresAt: Date.now() + 60000 }];
      const expiredLock = [{ tripId: 'T', seats: [4], originSeq: 0, destSeq: 3, expiresAt: Date.now() - 1 }];
      const bk = [{ tripId: 'T', status: 'CONFIRMED', seats: [1, 2], originSeq: 0, destSeq: 3 }];
      return [
        { title: 'Overlapping segments block the same seat', desc: 'Stops 0→3 and 2→5 overlap.', pass: doSegmentsOverlap(0, 3, 2, 5) === true },
        { title: 'Adjacent segments do not overlap', desc: 'Stops 0→3 and 3→8 can reuse a seat.', pass: doSegmentsOverlap(0, 3, 3, 8) === false },
        { title: 'Seat reused after drop-off', desc: 'Seats 1,2 booked 0→3 are free for 3→8.', pass: getOccupiedSeatsForSegment('T', 3, 8, bk, []).length === 0 },
        { title: 'Booked seat blocked on overlapping trip leg', desc: 'Seats 1,2 are occupied for 1→4.', pass: getOccupiedSeatsForSegment('T', 1, 4, bk, []).join() === '1,2' },
        { title: 'Active seat lock blocks seat', desc: 'A live lock marks the seat occupied.', pass: getOccupiedSeatsForSegment('T', 0, 3, [], lockTest).includes(4) },
        { title: 'Expired seat lock releases seat', desc: 'An expired lock no longer blocks.', pass: getOccupiedSeatsForSegment('T', 0, 3, [], expiredLock).length === 0 },
        { title: 'Fare rounds to nearest ₹10', desc: 'LKO→GZP fare is a multiple of 10.', pass: calculateFare(trip, 'LKO', 'GZP') % 10 === 0 },
        { title: 'Fare grows with distance', desc: 'LKO→GZP costs more than LKO→AYD.', pass: calculateFare(trip, 'LKO', 'GZP') > calculateFare(trip, 'LKO', 'AYD') },
        { title: 'Unknown stop id does not crash fare', desc: 'Legacy SLN falls back safely.', pass: calculateFare(trip, 'LKO', 'SLN') === calculateFare(trip, 'LKO', 'GZP') },
        { title: 'Aadhaar checksum rejects bad numbers', desc: 'Obvious invalid numbers fail.', pass: isValidAadhaar('123456789012') === false && isValidAadhaar('000000000000') === false },
        { title: 'Vehicle registration format check', desc: 'UP 32 CZ 8920 valid, garbage invalid.', pass: isValidReg('UP 32 CZ 8920') && !isValidReg('HELLO') },
        { title: 'Driving licence format check', desc: 'UP3220110012345 valid, short invalid.', pass: isValidDl('UP3220110012345') && !isValidDl('UP12') },
        { title: 'Seed trips are not in the past', desc: 'Demo trips are scheduled for tomorrow.', pass: INITIAL_TRIPS.every(t => t.date >= new Date().toISOString().slice(0, 10)) }
      ];
    };


