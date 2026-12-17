// Core logic unit tests — run: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  seatClaimKeys,
  isOperatorActive,
  isActivationExpired,
  activationRemainingMs,
  formatActivationRemaining,
  computeNewActiveUntil,
  ACTIVATION_DURATION_MS,
  TRIP_PUBLISH_FEE_RUPEES,
  tripPublishFeeRupees,
  publishFeeRupees,
  FREE_TRIAL_DAYS,
  FREE_TRIAL_DURATION_MS,
  isFreeTrialActive,
  freeTrialDaysLeft,
  computeTrialEndsAt,
  passwordChecks,
  isStrongPassword,
} from "../src/lib/coreLogic.ts";

test("seatClaimKeys: one key per seat per segment", () => {
  assert.deepEqual(seatClaimKeys([12], 2, 5), ["12_2", "12_3", "12_4"]);
  assert.deepEqual(seatClaimKeys([1, 2], 0, 2), ["1_0", "1_1", "2_0", "2_1"]);
});

test("seatClaimKeys: overlapping segments share keys, disjoint do not", () => {
  const a = seatClaimKeys([7], 0, 4);
  const b = seatClaimKeys([7], 3, 8);
  const c = seatClaimKeys([7], 4, 8);
  assert.ok(a.some((k) => b.includes(k)), "overlap must collide");
  assert.ok(!a.some((k) => c.includes(k)), "adjacent must not collide");
});

test("seatClaimKeys: invalid input throws", () => {
  assert.throws(() => seatClaimKeys([], 0, 2));
  assert.throws(() => seatClaimKeys([1], 5, 5));
  assert.deepEqual(seatClaimKeys([1], 5, 2), ["1_2", "1_3", "1_4"]); // reverse route
  assert.throws(() => seatClaimKeys([1.5], 0, 2));
});

test("activation: active only before expiry", () => {
  const now = 1_000_000;
  assert.equal(isOperatorActive({ activeUntil: now + 1 }, now), true);
  assert.equal(isOperatorActive({ activeUntil: now }, now), false);
  assert.equal(isOperatorActive({ activeUntil: null }, now), false);
  assert.equal(isOperatorActive(null, now), false);
  assert.equal(isActivationExpired({ activeUntil: now - 1 }, now), true);
  assert.equal(isActivationExpired({ activeUntil: null }, now), false);
});

test("activation: remaining and label", () => {
  const now = 0;
  assert.equal(activationRemainingMs({ activeUntil: 90_000 }, now), 90_000);
  assert.equal(activationRemainingMs({ activeUntil: -5 }, now), 0);
  assert.equal(formatActivationRemaining({ activeUntil: 23.75 * 3600_000 }, now), "23h 45m");
  assert.equal(formatActivationRemaining({ activeUntil: 45 * 60_000 }, now), "45m");
  assert.equal(formatActivationRemaining({ activeUntil: 30_000 }, now), "<1m");
});

test("activation: recharge sets expiry exactly 24h ahead", () => {
  assert.equal(computeNewActiveUntil(5000), 5000 + ACTIVATION_DURATION_MS);
});

test("per-trip fee: flat ₹49 for every trip, return counts as second trip", () => {
  assert.equal(TRIP_PUBLISH_FEE_RUPEES, 49);
  assert.equal(tripPublishFeeRupees(), 49);
  assert.equal(publishFeeRupees(1), 49);
  assert.equal(publishFeeRupees(2), 98);
  assert.equal(publishFeeRupees(0), 0);
});

test("free trial: 14 days, active before end, expired at/after end", () => {
  const start = 1_700_000_000_000;
  const ends = computeTrialEndsAt(start);
  assert.equal(FREE_TRIAL_DAYS, 14);
  assert.equal(ends - start, FREE_TRIAL_DURATION_MS);
  assert.equal(isFreeTrialActive({ trialEndsAt: ends }, start), true);
  assert.equal(isFreeTrialActive({ trialEndsAt: ends }, ends - 1), true);
  assert.equal(isFreeTrialActive({ trialEndsAt: ends }, ends), false);
  assert.equal(isFreeTrialActive({ trialEndsAt: ends }, ends + 1), false);
  assert.equal(isFreeTrialActive({}, start), false);
  assert.equal(isFreeTrialActive(null, start), false);
  // Firestore Timestamp-shaped values work too.
  assert.equal(
    isFreeTrialActive({ trialEndsAt: { toMillis: () => ends } }, start),
    true,
  );
  assert.equal(
    isFreeTrialActive({ trialEndsAt: { seconds: ends / 1000 } }, start),
    true,
  );
});

test("free trial: days left counts whole days remaining, ceil", () => {
  const start = 1_700_000_000_000;
  const ends = computeTrialEndsAt(start);
  assert.equal(freeTrialDaysLeft({ trialEndsAt: ends }, start), 14);
  assert.equal(
    freeTrialDaysLeft({ trialEndsAt: ends }, start + 13.5 * 86400000),
    1,
  );
  assert.equal(freeTrialDaysLeft({ trialEndsAt: ends }, ends), 0);
  assert.equal(freeTrialDaysLeft({}, start), 0);
});

// --- Route order / search direction / boarding points / master list ---
import {
  ROUTES,
  routeBetween,
  isValidTripRoute,
  tripServesSegment,
  tripHasCrossedStop,
  boardingPointsFor,
} from "../src/data/routes.js";
import {
  CITY_MASTER_LIST,
  ENABLED_CITY_IDS,
  UP_CORRIDORS,
} from "../src/data/cityMasterList.js";
import { AUTHORIZED_STOPS } from "../src/data/seedData.js";

test("routes: main line and branches in road order", () => {
  assert.deepEqual(ROUTES[0].stops, ["LKO", "AYD", "AZM", "MAU", "GZP", "BUI"]);
  assert.equal(routeBetween("LKO", "GKP").route.id, "gorakhpur-branch");
  assert.equal(routeBetween("AZM", "VNS").route.id, "varanasi-branch");
  assert.equal(routeBetween("GKP", "VNS"), null); // no car runs this pair
  assert.equal(routeBetween("MAU", "GKP"), null);
});

test("trip publish: both directions valid on one route", () => {
  assert.equal(isValidTripRoute("LKO", "GZP"), true);
  assert.equal(isValidTripRoute("GZP", "LKO"), true); // wapsi
  assert.equal(isValidTripRoute("BUI", "AYD"), true);
  assert.equal(isValidTripRoute("GKP", "VNS"), false);
  assert.equal(isValidTripRoute("LKO", "LKO"), false);
});

test("search: intermediate boarding allowed, reverse/branch blocked", () => {
  const outward = { originId: "LKO", destinationId: "GZP" };
  assert.equal(tripServesSegment(outward, "LKO", "GZP"), true);
  assert.equal(tripServesSegment(outward, "AYD", "GZP"), true);
  assert.equal(tripServesSegment(outward, "AZM", "MAU"), true);
  assert.equal(tripServesSegment(outward, "GZP", "LKO"), false); // reverse
  assert.equal(tripServesSegment(outward, "LKO", "GKP"), false); // branch
  assert.equal(tripServesSegment(outward, "LKO", "BUI"), false); // beyond dest
  const ret = { originId: "GZP", destinationId: "LKO" };
  assert.equal(tripServesSegment(ret, "GZP", "LKO"), true);
  assert.equal(tripServesSegment(ret, "MAU", "AYD"), true);
  assert.equal(tripServesSegment(ret, "LKO", "GZP"), false);
  const gkpCar = { originId: "LKO", destinationId: "GKP" };
  assert.equal(tripServesSegment(gkpCar, "AYD", "GKP"), true);
  assert.equal(tripServesSegment(gkpCar, "AYD", "AZM"), false);
});

test("seat overlap case: Lucknow->Ghazipur vs Ayodhya->Ghazipur share seat segment", () => {
  // Global sequence units (existing claims space): LKO 0, AYD 1, GZP 6.
  const seq = Object.fromEntries(AUTHORIZED_STOPS.map((s) => [s.id, s.sequence]));
  const a = seatClaimKeys([1], seq.LKO, seq.GZP);
  const b = seatClaimKeys([1], seq.AYD, seq.GZP);
  assert.ok(a.some((k) => b.includes(k)), "same seat must collide");
  // Seat freed after drop: LKO->AYD then AYD->GZP reuses the seat.
  const c = seatClaimKeys([1], seq.LKO, seq.AYD);
  assert.ok(!c.some((k) => b.includes(k)), "adjacent legs must not collide");
});

test("running trip: crossed boarding stop no longer bookable, both directions", () => {
  const outward = { originId: "LKO", destinationId: "GZP", currentStopId: "AYD" };
  assert.equal(tripHasCrossedStop(outward, "LKO"), true);
  assert.equal(tripHasCrossedStop(outward, "AZM"), false);
  const ret = { originId: "GZP", destinationId: "LKO", currentStopId: "MAU" };
  assert.equal(tripHasCrossedStop(ret, "GZP"), true);
  assert.equal(tripHasCrossedStop(ret, "AYD"), false);
});

test("boarding points seeded for every enabled city", () => {
  for (const id of ENABLED_CITY_IDS) {
    assert.ok(boardingPointsFor(id).length >= 2, id);
  }
  assert.ok(boardingPointsFor("LKO").includes("Charbagh"));
});

test("master list: 75 districts, only 8 enabled, all in a corridor", () => {
  assert.equal(CITY_MASTER_LIST.length, 75);
  assert.deepEqual(
    [...ENABLED_CITY_IDS].sort(),
    AUTHORIZED_STOPS.map((s) => s.id).sort(),
  );
  const covered = new Set(UP_CORRIDORS.flatMap((c) => c.stops));
  for (const city of CITY_MASTER_LIST) {
    assert.ok(covered.has(city.id), `${city.id} missing from corridors`);
    assert.ok(city.nameHi.length > 0, `${city.id} missing Hindi name`);
  }
});

import { distanceKm } from "../src/data/routes.js";
test("nearest enabled city for a non-enabled district (Sultanpur)", () => {
  const place = CITY_MASTER_LIST.find((c) => c.id === "UP-SULTANPUR");
  const enabled = CITY_MASTER_LIST.filter((c) => c.enabledInFromTo);
  const ranked = enabled
    .map((c) => ({ id: c.id, km: distanceKm([place.lat, place.lng], [c.lat, c.lng]) }))
    .sort((a, b) => a.km - b.km);
  assert.ok(ranked[0].km > 0 && ranked[0].km < 150, JSON.stringify(ranked[0]));
  assert.ok(["AYD", "LKO", "AZM"].includes(ranked[0].id));
  for (const c of CITY_MASTER_LIST) {
    assert.ok(Number.isFinite(c.lat) && Number.isFinite(c.lng), c.id);
  }
});

import {
  POPULAR_CITY_IDS,
  searchMasterList,
  nearestEnabledCity,
} from "../src/data/cityMasterList.js";

test("search: empty field shows only 5-6 popular enabled cities", () => {
  assert.ok(POPULAR_CITY_IDS.length >= 5 && POPULAR_CITY_IDS.length <= 6);
  for (const id of POPULAR_CITY_IDS) {
    const city = CITY_MASTER_LIST.find((c) => c.id === id);
    assert.ok(city && city.enabledInFromTo, `${id} must be enabled`);
  }
  assert.deepEqual(searchMasterList(""), []);
  assert.deepEqual(searchMasterList("   "), []);
});

test("search: typing searches all 75 districts, enabled first", () => {
  // Every district is findable by its own name.
  for (const city of CITY_MASTER_LIST) {
    const hits = searchMasterList(city.name);
    assert.ok(hits.some((c) => c.id === city.id), `${city.name} not found`);
  }
  // Partial + Hindi match, non-enabled district visible in results.
  const sultanpur = searchMasterList("sultan");
  assert.ok(sultanpur.some((c) => c.id === "UP-SULTANPUR" && !c.enabledInFromTo));
  const hindi = searchMasterList("सुल्तानपुर");
  assert.ok(hindi.some((c) => c.id === "UP-SULTANPUR"));
  // Enabled matches rank before non-enabled ones.
  const mixed = searchMasterList("a");
  const firstDisabled = mixed.findIndex((c) => !c.enabledInFromTo);
  assert.ok(mixed.slice(0, firstDisabled).every((c) => c.enabledInFromTo));
  assert.ok(mixed.length > 8, "search must reach beyond the 8 enabled cities");
});

test("search: non-enabled district resolves to nearest enabled city, never itself", () => {
  for (const place of CITY_MASTER_LIST.filter((c) => !c.enabledInFromTo)) {
    const nearest = nearestEnabledCity(place);
    assert.ok(nearest, place.id);
    assert.ok(nearest.city.enabledInFromTo, place.id);
    assert.notEqual(nearest.city.id, place.id);
    assert.ok(Number.isFinite(nearest.km) && nearest.km > 0, place.id);
  }
  const sultanpur = CITY_MASTER_LIST.find((c) => c.id === "UP-SULTANPUR");
  assert.equal(nearestEnabledCity(sultanpur).city.id, "AYD");
});

import {
  DISTRICT_POINTS,
  districtPointsFor,
  nearestEnabledPoint,
} from "../src/data/cityMasterList.js";
import { BOARDING_POINTS } from "../src/data/routes.js";

test("points: every district has 3-4 boarding points with Hindi names + coords", () => {
  for (const city of CITY_MASTER_LIST) {
    const points = city.enabledInFromTo
      ? boardingPointsFor(city.id).map((name) => ({ name }))
      : districtPointsFor(city.id);
    assert.ok(points.length >= 3 && points.length <= 5, `${city.id}: ${points.length}`);
    if (!city.enabledInFromTo) {
      for (const pt of points) {
        assert.ok(pt.nameHi.length > 0, `${city.id} ${pt.name} Hindi`);
        assert.ok(Number.isFinite(pt.lat) && Number.isFinite(pt.lng), `${city.id} ${pt.name} coords`);
      }
    }
  }
  assert.equal(Object.keys(DISTRICT_POINTS).length, 67);
  for (const id of ENABLED_CITY_IDS) {
    assert.ok(BOARDING_POINTS[id].length >= 4, `${id} topped up to 4+`);
  }
});

test("nearest suggestion resolves to an enabled boarding point", () => {
  const sultanpur = CITY_MASTER_LIST.find((c) => c.id === "UP-SULTANPUR");
  const nearest = nearestEnabledPoint(sultanpur);
  assert.equal(nearest.city.id, "AYD");
  assert.ok(boardingPointsFor("AYD").includes(nearest.point));
  assert.ok(nearest.km > 0 && nearest.km < 150);
  for (const place of CITY_MASTER_LIST.filter((c) => !c.enabledInFromTo)) {
    const n = nearestEnabledPoint(place);
    assert.ok(n.city.enabledInFromTo && n.point, place.id);
  }
});

// --- P0 passenger fixes (15 Dec 2026): return-trip seat/lock overlap ---
import {
  doSegmentsOverlap,
  getOccupiedSeatsForSegment,
} from "../src/features/booking/bookingLogic.js";

test("overlap: return trip (fromSeq > toSeq) still overlaps", () => {
  assert.equal(doSegmentsOverlap(8, 0, 0, 3), true);
  assert.equal(doSegmentsOverlap(8, 3, 0, 3), false); // adjacent, seat reusable
  assert.equal(doSegmentsOverlap(3, 8, 8, 3), true);
});

test("occupied seats: live lock blocks seat on return leg", () => {
  const lock = [{ tripId: "T", seats: [4], originSeq: 0, destSeq: 3, expiresAt: Date.now() + 60000 }];
  assert.deepEqual(getOccupiedSeatsForSegment("T", 8, 0, [], lock), [4]);
  const revLock = [{ tripId: "T", seats: [5], originSeq: 3, destSeq: 0, expiresAt: Date.now() + 60000 }];
  assert.deepEqual(getOccupiedSeatsForSegment("T", 0, 8, [], revLock), [5]);
});

// --- Passenger fixes round 2 (15 Dec 2026) ---
import {
  rescheduleSeatCapacity,
  isRescheduleCandidate,
} from "../src/features/booking/rescheduleLogic.js";

test("reschedule capacity: derived from vehicle, never invented 16", () => {
  const trip = { id: "T1", vehicleId: "V1" }; // raw trip doc: no totalCapacity
  assert.equal(rescheduleSeatCapacity(trip, [{ id: "V1", approvedCapacity: 4 }]), 4);
  assert.equal(rescheduleSeatCapacity(trip, []), 0);
  assert.equal(rescheduleSeatCapacity({ totalCapacity: 7 }, []), 7);
});

test("reschedule candidate: segment match + women-only guard", () => {
  const booking = { tripId: "OLD", originId: "AYD", destinationId: "MAU", passengerGender: "Male" };
  const segTrip = { id: "T2", status: "SCHEDULED", date: "2026-12-20", originId: "LKO", destinationId: "GZP" };
  assert.equal(isRescheduleCandidate(segTrip, booking, "2026-12-15"), true);
  assert.equal(isRescheduleCandidate({ ...segTrip, womenOnly: true }, booking, "2026-12-15"), false);
  assert.equal(isRescheduleCandidate({ ...segTrip, date: "2026-12-01" }, booking, "2026-12-15"), false);
});

test("search: Faizabad alias finds Ayodhya", () => {
  const hits = searchMasterList("Faizabad");
  assert.ok(hits.some((c) => c.district === "Ayodhya"), "Ayodhya district expected");
});

// --- Operator A–Z fixes (15 Dec 2026) ---
import {
  linkedOperatorVehicles,
  approvedOperatorVehicles,
  normalizeIndianMobile,
  manifestEmptyMessage,
  approvedDriverApplications,
  isApprovedDriverApplication,
} from "../src/features/operator/operatorLogic.js";
import { HI_TEXT, STRINGS } from "../src/lib/i18n.js";
import { readFileSync } from "node:fs";

test("operator vehicles: count only this operator's approved vehicles", () => {
  const vehicles = [
    { id: "V1", operatorId: "OP1", status: "APPROVED" },
    { id: "V2", operatorId: "OP1", status: "PENDING" },
    { id: "V3", operatorId: "OP2", status: "APPROVED" },
    { id: "V4", operatorId: "OP3", status: "APPROVED" },
  ];
  assert.deepEqual(linkedOperatorVehicles(vehicles, "OP1").map((v) => v.id), ["V1", "V2"]);
  assert.deepEqual(approvedOperatorVehicles(vehicles, "OP1").map((v) => v.id), ["V1"]);
  assert.equal(approvedOperatorVehicles(vehicles, "OP-NONE").length, 0);
  assert.equal(linkedOperatorVehicles(null, "OP1").length, 0);
});

test("approved drivers: legacy approved records still appear for their operator", () => {
  const applications = [
    { id: "D1", operatorId: "OP1", status: "APPROVED", identityApproved: true },
    { id: "D2", operatorId: "OP1", status: "approved" },
    { id: "D3", operatorUid: "OP1", status: " APPROVED ", identityApproved: "true" },
    { id: "D4", operatorId: "OP1", status: "APPROVED", identityApproved: false },
    { id: "D5", operatorId: "OP1", status: "PENDING", identityApproved: false },
    { id: "D6", operatorId: "OP2", status: "APPROVED", identityApproved: true },
  ];
  assert.deepEqual(approvedDriverApplications(applications, "OP1").map((d) => d.id), ["D1", "D2", "D3"]);
  assert.equal(isApprovedDriverApplication(applications[1]), true);
  assert.equal(isApprovedDriverApplication(null, "OP1"), false);
});

test("phone normalization: +91 and leading 0 become 10-digit mobile", () => {
  assert.equal(normalizeIndianMobile("9876543210"), "9876543210");
  assert.equal(normalizeIndianMobile("09876543210"), "9876543210");
  assert.equal(normalizeIndianMobile("+91 98765 43210"), "9876543210");
  assert.equal(normalizeIndianMobile("919876543210"), "9876543210");
  assert.equal(normalizeIndianMobile(""), "");
  assert.equal(normalizeIndianMobile("12345"), "12345"); // incomplete: untouched
});

test("manifest empty state: everyone-checked-in only when true", () => {
  assert.equal(
    manifestEmptyMessage({ filter: "BOOKED", totalBookings: 0, confirmedCount: 0, checkedInCount: 0 }),
    "No passengers yet.",
  );
  assert.equal(
    manifestEmptyMessage({ filter: "BOOKED", totalBookings: 2, confirmedCount: 2, checkedInCount: 2 }),
    "No booked passengers waiting. Everyone has checked in.",
  );
  assert.equal(
    manifestEmptyMessage({ filter: "BOOKED", totalBookings: 1, confirmedCount: 0, checkedInCount: 0 }),
    "No booked passengers waiting.",
  );
  assert.equal(
    manifestEmptyMessage({ filter: "CHECKED_IN", totalBookings: 1, confirmedCount: 1, checkedInCount: 0 }),
    "No passenger has checked in yet. Scan a ticket to check in.",
  );
});

test("operator Hindi labels and Buses & Cars wording are present", () => {
  assert.equal(HI_TEXT["Collection"], "कलेक्शन");
  assert.equal(HI_TEXT["Add Vehicle"], "वाहन जोड़ें");
  assert.ok(STRINGS.hi["tripFee.title"].includes("₹49"));
  assert.equal(STRINGS.en["track.title"], "Track Your Bus or Car — Live");
  assert.equal(STRINGS.en["hero.titleC"], "Buses & Cars");
  assert.equal(STRINGS.hi["hero.titleB"], "बसों और कारों");
  assert.ok(STRINGS.hi["tripFee.payBtn"]);
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.ok(app.includes("Lucknow to Ghazipur Bus & Car Booking"));
  assert.ok(app.includes("Purvanchal Express buses & cars"));
  assert.ok(!app.includes("Lucknow to Ghazipur Bus Booking"));
  assert.ok(!app.includes("buses & vans"));
  const manifest = readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8");
  assert.ok(manifest.includes("bus & car booking"));
  const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(index.includes("Lucknow to Ghazipur Bus &amp; Car Booking"));
  assert.ok(!manifest.includes("bus booking. Search buses,"));
});

test("password policy: 8+ chars with a letter and a number", () => {
  assert.equal(isStrongPassword("ram12345"), true);
  assert.equal(isStrongPassword("Ram@2026"), true);
  assert.equal(isStrongPassword("12345678"), false); // no letter
  assert.equal(isStrongPassword("abcdefgh"), false); // no number
  assert.equal(isStrongPassword("ram123"), false); // too short
  assert.equal(isStrongPassword(""), false);
  assert.deepEqual(passwordChecks("ram12345"), { length: true, letter: true, number: true });
  assert.deepEqual(passwordChecks("123"), { length: false, letter: false, number: true });
});

import { splitVehicleDocuments, reviewedDocumentStatuses } from "../src/lib/coreLogic.ts";

test("vehicle documents: URLs split out, public doc keeps statuses only", () => {
  const { statuses, urls } = splitVehicleDocuments({
    rc: "https://firebasestorage.example/rc.jpg?token=x",
    fitness: "PENDING_REVIEW",
    permit: "VERIFIED",
  });
  assert.deepEqual(statuses, {
    rc: "UPLOADED",
    fitness: "NOT_UPLOADED",
    permit: "VERIFIED",
    insurance: "NOT_UPLOADED",
  });
  assert.deepEqual(Object.keys(urls), ["rc"]);
});

test("vehicle documents: missing upload never becomes VERIFIED", () => {
  const out = reviewedDocumentStatuses(
    { rc: "UPLOADED", fitness: "NOT_UPLOADED" },
    ["rc"],
    true,
  );
  assert.equal(out.rc, "VERIFIED");
  assert.equal(out.fitness, "NOT_UPLOADED");
  assert.equal(out.permit, "NOT_UPLOADED");
  const rejected = reviewedDocumentStatuses({}, ["insurance"], false);
  assert.equal(rejected.insurance, "REJECTED");
  assert.equal(rejected.rc, "NOT_UPLOADED");
});
