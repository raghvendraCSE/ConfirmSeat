// RC verification + vehicle auto-fill on Firebase (Blaze), 14 Dec 2026.
// Ported from cloudflare-worker/worker.js: API Sathi first, Attestr fallback.
// Keys live in Secret Manager: API_SATHI_KEY, ATTEST_TOKEN.
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");

const API_SATHI_KEY = defineSecret("API_SATHI_KEY");
const ATTEST_TOKEN = defineSecret("ATTEST_TOKEN");
const REGION = "asia-south1";

function inferCommercialFromClass(vehicleClass) {
  const c = String(vehicleClass || "").toUpperCase();
  return /COMMERCIAL|TRANSPORT|TAXI|CAB|BUS|GOODS|MAXI|MOTOR CAB/.test(c);
}

async function fetchJson(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    let data = null;
    try { data = await response.json(); } catch { data = null; }
    return { ok: response.ok, status: response.status, data };
  } finally { clearTimeout(timer); }
}

function payload(provider, fields, rcNumber) {
  return {
    provider,
    isCommercial: fields.isCommercial,
    commercialConfidence: fields.commercialConfidence || "inferred",
    vehicleClass: fields.vehicleClass || "",
    rcStatus: fields.rcStatus || "",
    autofill: fields.autofill || {},
    rcNumber,
    verifiedAt: new Date().toISOString(),
  };
}

async function viaApiSathi(apiKey, rcNumber) {
  const res = await fetchJson("https://apisathi.in/gw/v1/vehicle-rc-v1/", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": apiKey },
    body: JSON.stringify({ rc_number: rcNumber }),
  });
  if (!res.ok || !res.data) throw new HttpsError("unavailable", "RC service unavailable.");
  if (res.data.verified !== true) throw new HttpsError("not-found", "No RC record found for this number.");
  return payload("apisathi", {
    isCommercial: inferCommercialFromClass(res.data.vehicle_class),
    vehicleClass: res.data.vehicle_class,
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

async function viaAttestr(token, rcNumber) {
  const res = await fetchJson("https://api.attestr.com/api/v2/public/checkx/rc", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Basic ${token}` },
    body: JSON.stringify({ reg: rcNumber }),
  });
  if (!res.ok || !res.data) throw new HttpsError("unavailable", "RC service unavailable.");
  if (res.data.valid !== true) throw new HttpsError("not-found", "No RC record found for this number.");
  const vehicleClass = res.data.categoryDescription || res.data.category || "";
  const explicit = typeof res.data.commercial === "boolean";
  return payload("attestr", {
    isCommercial: explicit ? res.data.commercial : inferCommercialFromClass(vehicleClass),
    commercialConfidence: explicit ? "explicit" : "inferred",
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

exports.verifyVehicleRc = onCall(
  { region: REGION, secrets: [API_SATHI_KEY, ATTEST_TOKEN] },
  async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please sign in.");
    const rcNumber = String(request.data?.rcNumber || "").replace(/[\s-]/g, "").toUpperCase();
    if (!/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/.test(rcNumber)) {
      throw new HttpsError("invalid-argument", "Enter a valid registration number.");
    }
    const sathiKey = API_SATHI_KEY.value();
    const attestToken = ATTEST_TOKEN.value();
    if (!sathiKey && !attestToken) {
      throw new HttpsError("failed-precondition", "RC verification keys are not set yet.");
    }
    let lastError = null;
    if (sathiKey) {
      try { return await viaApiSathi(sathiKey, rcNumber); }
      catch (e) { if (e.code === "functions/not-found" || e.code === "not-found") throw e; lastError = e; }
    }
    if (attestToken) {
      try { return await viaAttestr(attestToken, rcNumber); }
      catch (e) { lastError = e; }
    }
    throw lastError || new HttpsError("unavailable", "RC service unavailable.");
  },
);
