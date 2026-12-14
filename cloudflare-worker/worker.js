// ConfirmSeat — vehicle RC verification on a free Cloudflare Worker.
// Primary: API Sathi. Fallback: Attestr RC Check API (added 11 Dec 2026).
// Way2API was removed 11 Dec 2026 — its Lite database missed real vehicles
// (e.g. UP32DE4356) and its "no record" answers masked API Sathi outages
// as "not found". Attestr is the new fallback: it returns an EXPLICIT
// `commercial` boolean (v2), so no class inference is needed when it is
// present. The fallback runs whenever the primary cannot answer —
// not-found AND unavailable — so a record the primary misses (or cannot
// reach) still gets a chance with the second provider.
// Replaces the `verifyVehicleRc` Cloud Function so the check works WITHOUT
// a Firebase Blaze plan. Deploy by pasting this single file into the
// Cloudflare dashboard (Workers & Pages -> Create -> paste code) or with
// wrangler. No npm dependencies, no build step.
//
// Bindings / secrets to set in the dashboard:
//   KV namespace binding  RC_CACHE      (cache, 7-day TTL; optional — the
//                                          check still works without it,
//                                          it just cannot dedupe repeats)
//   Secret                API_SATHI_KEY (API Sathi vehicle-rc-v1, Rs.3/call)
//   Secret                ATTEST_TOKEN  (Attestr RC Check API auth token,
//                                          sent as `Authorization: Basic
//                                          <token>`; free demo credits once
//                                          after the access request is
//                                          approved — see docs.attestr.com)
// With neither key set it answers failed-precondition ("not configured").
// Either provider alone is enough; the other is simply skipped.
//
// Auth: the caller must send its Firebase ID token
// (Authorization: Bearer <token>). The token is verified here against
// Google's JWKS (RS256, iss/aud/exp) — no Firebase Admin SDK needed, and no
// request without a valid signed-in token ever reaches the paid provider.
// The app only shows the Verify button to operators and admins; the Worker
// additionally requires a signed-in token so anonymous callers cannot drain
// the paid API wallet. Role/ownership checks live in the app UI and in the
// Firestore rules that guard the vehicle document write.
//
// DOC FACTS (verified 11 Dec 2026 from the provider's own docs):
// - API Sathi: POST https://apisathi.in/gw/v1/vehicle-rc-v1/ (trailing slash
//   REQUIRED), header `X-API-Key: live_...`, body { rc_number }. Response
//   { verified, vehicle_class, owner_name, maker_model, fitness_upto,
//   insurance_upto, registration_date }. There is NO is_commercial field on
//   this endpoint — commercial use is INFERRED from vehicle_class.
//   verified:false on HTTP 200 means "no record" and is DEFINITIVE (charged)
//   — it is not an outage, so there is no retry for it.
// - Attestr: POST https://api.attestr.com/api/v2/public/checkx/rc,
//   header `Authorization: Basic {authToken}`, body { reg }. Response
//   { valid, status, category, categoryDescription, commercial (v2
//   boolean), fitnessUpto, insuranceUpto, permitNumber, ... }. The
//   `commercial` flag is EXPLICIT registry data — when present, the
//   Worker reports commercialConfidence: "explicit" instead of inferring
//   from the class. Owner PII (owner, addresses, mobile) is returned but
//   never stored. Prepaid credits (error 4005 = low balance); demo credits
//   are free once after access approval. RISK: Attestr can return 4039
//   (IP not whitelisted) — the Worker has no static egress IP, so if
//   Attestr enforces whitelisting this fallback fails with "unavailable".
//   Test it with demo credits before relying on it.
// The Worker therefore returns commercialConfidence: "inferred" for
// API Sathi and "explicit" for Attestr when its commercial flag is
// present — never claim a registry-certified commercial flag we did
// not receive.
//
// The Worker never writes to Firestore and never returns owner PII. The app
// writes the returned verification object onto the vehicle document itself
// (Firestore rules allowlist the rcVerification field for the owning
// operator and for admins). Cache entries are the same payload shape.

const PROJECT_ID = "confirmseat-e39a8";
const FIREBASE_ISSUER = `https://securetoken.google.com/${PROJECT_ID}`;
const JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const RC_VERIFY_TIMEOUT_MS = 10000;
const RC_CACHE_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days
const RC_NUMBER_RE = /^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{1,4}$/;

// Only these web origins may call the Worker from a browser.
const ALLOWED_ORIGINS = new Set([
  "https://confirmseat-e39a8.web.app",
  "https://confirmseat-e39a8--payment-fallbacks-n80yxkif.web.app",
  "http://localhost:5173",
]);

// VAHAN vehicle_class strings that mean transport (commercial) use.
// A class carrying an NT / NON TRANSPORT marker is personal even if it
// otherwise matches a keyword, so that check runs first.
const RC_COMMERCIAL_CLASS_WORDS = [
  "BUS", "OMNI BUS", "MINI BUS", "MAXI CAB", "MOTOR CAB", "CONTRACT CARRIAGE",
  "STAGE CARRIAGE", "TOURIST", "HGV", "HTV", "LCV", "LGV", "GOODS", "TRUCK",
  "TRACTOR", "TRAILER", "TEMPO", "DUMPER", "TANKER", "RICKSHAW", "PICK UP",
  "CAB",
];

let cachedJwks = null;
let cachedJwksAt = 0;

function normalizeRcNumber(value) {
  return String(value || "").toUpperCase().replace(/[\s-]/g, "");
}

function inferCommercialFromClass(vehicleClass) {
  const cls = String(vehicleClass || "").toUpperCase().trim();
  if (!cls) return false;
  // Explicit non-transport marker wins over any keyword.
  if (/\bNT\b/.test(cls) || cls.includes("NON TRANSPORT") || cls.includes("NON-TRANSPORT")) {
    return false;
  }
  if (RC_COMMERCIAL_CLASS_WORDS.some((word) => cls.includes(word))) return true;
  // Transport classes are often suffixed "-TR" (e.g. "LMV-TR").
  if (/(^|[\s-])TR$/.test(cls)) return true;
  return false;
}

function jsonResponse(request, status, body) {
  const origin = request.headers.get("Origin") || "";
  const headers = { "Content-Type": "application/json" };
  if (ALLOWED_ORIGINS.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Vary"] = "Origin";
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function errorResponse(request, status, code, message) {
  return jsonResponse(request, status, { error: { code, message } });
}

function base64UrlDecode(input) {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function fetchJwks() {
  const now = Date.now();
  if (cachedJwks && now - cachedJwksAt < 60 * 60 * 1000) return cachedJwks;
  const res = await fetch(JWKS_URL, { cf: { cacheTtl: 3600 } });
  if (!res.ok) throw new Error("jwks-fetch-failed");
  cachedJwks = await res.json();
  cachedJwksAt = now;
  return cachedJwks;
}

// Verifies a Firebase ID token (RS256 via Google's JWKS). Returns the
// decoded payload, or null when the token is missing/invalid/expired.
async function verifyFirebaseIdToken(token) {
  try {
    if (!token || typeof token !== "string") return null;
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, signatureB64] = parts;
    const header = JSON.parse(new TextDecoder().decode(base64UrlDecode(headerB64)));
    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(payloadB64)));
    if (header.alg !== "RS256" || !header.kid) return null;
    const jwks = await fetchJwks();
    const jwk = (jwks.keys || []).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey(
      "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"],
    );
    const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
    const signature = base64UrlDecode(signatureB64);
    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, signingInput);
    if (!valid) return null;
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (payload.iss !== FIREBASE_ISSUER) return null;
    if (payload.aud !== PROJECT_ID) return null;
    if (typeof payload.exp !== "number" || payload.exp <= nowSeconds) return null;
    if (typeof payload.iat === "number" && payload.iat > nowSeconds + 60) return null;
    if (!payload.sub) return null;
    return payload;
  } catch {
    return null;
  }
}

async function fetchJsonWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    return { status: response.status, ok: response.ok, data };
  } finally {
    clearTimeout(timer);
  }
}

function rcVerificationPayload(provider, fields, rcNumber) {
  return {
    provider,
    isCommercial: fields.isCommercial,
    // "explicit" when the provider returned its own commercial flag
    // (Attestr v2 `commercial`); "inferred" when derived from the
    // vehicle class (API Sathi has no commercial field).
    commercialConfidence: fields.commercialConfidence || "inferred",
    vehicleClass: fields.vehicleClass || "",
    rcStatus: fields.rcStatus || "",
    // Auto-fill fields for the Add Vehicle form (14 Dec 2026). Returned to
    // the signed-in operator only; the app fills the form, nothing is
    // stored by the Worker beyond the 7-day verification cache.
    autofill: fields.autofill || {},
    rcNumber,
    verifiedAt: new Date().toISOString(),
  };
}

class UpstreamError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind; // "not-found" (definitive) or "unavailable" (retryable)
  }
}

async function verifyRcWithApiSathi(apiKey, rcNumber) {
  let res;
  try {
    res = await fetchJsonWithTimeout(
      "https://apisathi.in/gw/v1/vehicle-rc-v1/",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-Key": apiKey },
        body: JSON.stringify({ rc_number: rcNumber }),
      },
      RC_VERIFY_TIMEOUT_MS,
    );
  } catch (error) {
    if (error?.name === "AbortError") throw new UpstreamError("unavailable", "API Sathi timed out.");
    throw new UpstreamError("unavailable", "API Sathi could not be reached.");
  }
  if (!res.ok || !res.data || typeof res.data !== "object") {
    // 401/402/403/429/5xx: auth, balance, scope, rate limit or upstream
    // failure — never a definitive answer.
    throw new UpstreamError("unavailable", `API Sathi returned HTTP ${res.status}.`);
  }
  if (res.data.verified !== true) {
    // HTTP 200 with verified:false = the registry has no record for this
    // number. Definitive — do not retry.
    throw new UpstreamError("not-found", "No RC record found for this number.");
  }
  // owner_name is parsed but deliberately NOT stored: the operator already
  // enters the RC owner in the form, and owner PII should not be duplicated.
  return rcVerificationPayload("apisathi", {
    isCommercial: inferCommercialFromClass(res.data.vehicle_class),
    commercialConfidence: "inferred",
    vehicleClass: res.data.vehicle_class,
    // API Sathi returns no explicit rc_status field; verified:true means
    // the RC record exists and is valid.
    rcStatus: "ACTIVE",
    autofill: {
      model: res.data.maker_model || "",
      rcOwner: res.data.owner_name || "",
      fitnessValidUpto: res.data.fitness_upto || "",
      insuranceValidUpto: res.data.insurance_upto || "",
      registrationDate: res.data.registration_date || "",
    },
  }, rcNumber);
}

// Fallback provider: Attestr RC Check API (v2). Unlike API Sathi it
// returns an explicit `commercial` boolean, so no class inference is
// needed when that flag is present.
async function verifyRcWithAttestr(authToken, rcNumber) {
  let res;
  try {
    res = await fetchJsonWithTimeout(
      "https://api.attestr.com/api/v2/public/checkx/rc",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Basic ${authToken}` },
        body: JSON.stringify({ reg: rcNumber }),
      },
      RC_VERIFY_TIMEOUT_MS,
    );
  } catch (error) {
    if (error?.name === "AbortError") throw new UpstreamError("unavailable", "Attestr timed out.");
    throw new UpstreamError("unavailable", "Attestr could not be reached.");
  }
  if (!res.ok || !res.data || typeof res.data !== "object") {
    // 401/403 (incl. 4039 IP not whitelisted)/429/5xx and low-credits
    // 4005: never a definitive answer.
    throw new UpstreamError("unavailable", `Attestr returned HTTP ${res.status}.`);
  }
  if (res.data.valid !== true) {
    // valid:false = the registry has no record for this number.
    throw new UpstreamError("not-found", res.data.message || "No RC record found for this number.");
  }
  // Owner PII (owner, current/permanent address, mobile) is returned by
  // Attestr but deliberately NOT stored — same rule as API Sathi's
  // owner_name.
  const hasExplicitFlag = typeof res.data.commercial === "boolean";
  const vehicleClass = res.data.categoryDescription || res.data.category || "";
  return rcVerificationPayload("attestr", {
    isCommercial: hasExplicitFlag
      ? res.data.commercial
      : inferCommercialFromClass(vehicleClass),
    commercialConfidence: hasExplicitFlag ? "explicit" : "inferred",
    vehicleClass,
    rcStatus: res.data.status || "ACTIVE",
    autofill: {
      model: res.data.makerDescription || res.data.model || "",
      rcOwner: res.data.owner || "",
      fitnessValidUpto: res.data.fitnessUpto || "",
      insuranceValidUpto: res.data.insuranceUpto || "",
      permitNo: res.data.permitNumber || "",
      registrationDate: res.data.registrationDate || "",
    },
  }, rcNumber);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // CORS preflight.
    if (request.method === "OPTIONS") {
      const origin = request.headers.get("Origin") || "";
      const headers = {};
      if (ALLOWED_ORIGINS.has(origin)) {
        headers["Access-Control-Allow-Origin"] = origin;
        headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
        headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
        headers["Access-Control-Max-Age"] = "86400";
        headers["Vary"] = "Origin";
      }
      return new Response(null, { status: 204, headers });
    }

    if (request.method !== "POST" || url.pathname !== "/verify") {
      return errorResponse(request, 404, "not-found", "Use POST /verify.");
    }

    // Caller must be signed in to Firebase.
    const authHeader = request.headers.get("Authorization") || "";
    const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    const tokenPayload = await verifyFirebaseIdToken(idToken);
    if (!tokenPayload) {
      return errorResponse(request, 401, "unauthenticated", "Please sign in.");
    }

    let body = null;
    try {
      body = await request.json();
    } catch {
      return errorResponse(request, 400, "invalid-argument", "Request body must be JSON.");
    }
    const rcNumber = normalizeRcNumber(body?.rcNumber);
    if (!RC_NUMBER_RE.test(rcNumber)) {
      // Invalid input: no API call is made, nothing is charged.
      return errorResponse(request, 400, "invalid-argument", "Enter a valid registration number.");
    }

    // Money-saving: a fresh-enough cached result wins, no API call.
    const kv = env.RC_CACHE;
    if (kv) {
      try {
        const cachedRaw = await kv.get(rcNumber);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw);
          if (cached && cached.rcNumber === rcNumber) return jsonResponse(request, 200, cached);
        }
      } catch {
        // Cache failure must never block a live lookup.
      }
    }

    const apiSathiKey = env.API_SATHI_KEY || "";
    const attestToken = env.ATTEST_TOKEN || "";
    if (!apiSathiKey && !attestToken) {
      return errorResponse(
        request, 503, "failed-precondition", "RC verification is not configured yet.",
      );
    }

    // Primary: API Sathi. Fallback: Attestr. The fallback runs whenever
    // the primary cannot answer — not-found AND unavailable — so a record
    // the primary misses (or cannot reach, e.g. empty wallet) still gets
    // a chance with the second provider. If both fail, "unavailable"
    // wins over "not-found" so the app never mistakes an outage (or an
    // empty wallet) for "no record".
    let result = null;
    let sawUnavailable = false;
    let notFoundMessage = "";
    if (apiSathiKey) {
      try {
        result = await verifyRcWithApiSathi(apiSathiKey, rcNumber);
      } catch (error) {
        if (error instanceof UpstreamError && error.kind === "not-found") {
          notFoundMessage = error.message;
        } else {
          sawUnavailable = true;
        }
      }
    }
    if (!result && attestToken) {
      try {
        result = await verifyRcWithAttestr(attestToken, rcNumber);
      } catch (error) {
        if (error instanceof UpstreamError && error.kind === "not-found") {
          if (!notFoundMessage) notFoundMessage = error.message;
        } else {
          sawUnavailable = true;
        }
      }
    }
    if (!result) {
      if (sawUnavailable) {
        return errorResponse(
          request, 503, "unavailable",
          "RC verification is unavailable right now. Try again later.",
        );
      }
      return errorResponse(request, 404, "not-found", notFoundMessage || "No RC record found for this number.");
    }

    if (kv) {
      try {
        await kv.put(rcNumber, JSON.stringify(result), { expirationTtl: RC_CACHE_TTL_SECONDS });
      } catch {
        // Cache failure must never fail the answer.
      }
    }
    return jsonResponse(request, 200, result);
  },
};
