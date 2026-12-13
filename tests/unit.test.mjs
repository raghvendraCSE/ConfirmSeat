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
