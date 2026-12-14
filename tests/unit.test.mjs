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
