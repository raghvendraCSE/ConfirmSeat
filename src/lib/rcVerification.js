// ConfirmSeats — client helper for vehicle RC verification.
// The check runs in a free Cloudflare Worker (`cloudflare-worker/worker.js`),
// which calls API Sathi first and Attestr as fallback. API keys
// never leave the server: this file only sends the caller's Firebase ID
// token and the RC number to the Worker URL below.
// Set VITE_RC_WORKER_URL to the deployed Worker URL, for example
// https://confirmseat-rc-verify.<subdomain>.workers.dev
// Until it is set, every call fails with failed-precondition
// ("service not configured") and no network request is made.
// Returns the verification object:
//   { provider, isCommercial, commercialConfidence, vehicleClass, rcStatus,
//     rcNumber, verifiedAt }
// On failure it throws an Error whose `.code` is one of:
//   invalid-argument | unauthenticated | permission-denied |
//   failed-precondition (service not configured) | not-found (no RC record) |
//   unavailable (both providers down — retry later)

import { auth, functions } from "./firebase.js";
import { httpsCallable } from "firebase/functions";

const RC_WORKER_URL = import.meta.env.VITE_RC_WORKER_URL || "";

const FRIENDLY_CODES = new Set([
  "invalid-argument",
  "unauthenticated",
  "permission-denied",
  "failed-precondition",
  "not-found",
  "unavailable",
]);

const STATUS_TO_CODE = {
  400: "invalid-argument",
  401: "unauthenticated",
  403: "permission-denied",
  404: "not-found",
  503: "failed-precondition",
};

export async function verifyVehicleRc(vehicleId, rcNumber) {
  // Firebase Blaze (14 Dec 2026): callable Cloud Function first.
  try {
    const fn = httpsCallable(functions, "verifyVehicleRc");
    const res = await fn({ vehicleId, rcNumber });
    return res.data;
  } catch (e) {
    const code = String(e?.code || "").replace("functions/", "");
    if (["invalid-argument", "unauthenticated", "not-found"].includes(code)) {
      const error = new Error(e.message || code);
      error.code = code;
      throw error;
    }
    // fall through to the Cloudflare Worker if configured
  }
  if (!RC_WORKER_URL) {
    const error = new Error("RC verification is not configured yet.");
    error.code = "failed-precondition";
    throw error;
  }
  const user = auth.currentUser;
  if (!user) {
    const error = new Error("Please sign in.");
    error.code = "unauthenticated";
    throw error;
  }
  let idToken;
  try {
    idToken = await user.getIdToken();
  } catch {
    const error = new Error("Please sign in again.");
    error.code = "unauthenticated";
    throw error;
  }
  let response;
  try {
    response = await fetch(`${RC_WORKER_URL.replace(/\/$/, "")}/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ vehicleId, rcNumber }),
    });
  } catch {
    const error = new Error("RC verification is unavailable right now.");
    error.code = "unavailable";
    throw error;
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    const code = STATUS_TO_CODE[response.status] || "unavailable";
    const error = new Error(
      (data && data.error && data.error.message) ||
        "RC verification is unavailable right now.",
    );
    error.code = FRIENDLY_CODES.has(code) ? code : "unavailable";
    throw error;
  }
  return data;
}
