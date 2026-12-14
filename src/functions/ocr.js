// Driver licence OCR — same engine chain as the BookBridge project
// (14 Dec 2026): 1. OCR.space, 2. Gemini vision, 3. Google Cloud Vision.
// Browser Tesseract stays as the client-side fallback when keys are unset
// or every engine fails. Keys in Secret Manager:
// OCR_SPACE_API_KEY, GEMINI_API_KEY, GOOGLE_VISION_API_KEY.
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");

const OCR_SPACE_API_KEY = defineSecret("OCR_SPACE_API_KEY");
const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");
const GROQ_API_KEY = defineSecret("GROQ_API_KEY");
const REGION = "asia-south1";

const RC_GEMINI_PROMPT =
  "This is a photo of an Indian vehicle Registration Certificate (RC). Read it and reply with ONLY a JSON " +
  'object with these keys: "reg_number", "owner_name", "model", "colour", "year", "capacity", ' +
  '"permit_number", "fitness_valid_until", "insurance_valid_until", "raw_text". Use an empty string for ' +
  "anything you cannot see clearly - never guess or invent. Dates as DD-MM-YYYY.";

const GEMINI_PROMPT =
  "This is a photo of an Indian driving licence (front side). Read it and reply with ONLY a JSON " +
  'object with these keys: "name", "licence_number", "date_of_birth", "valid_until", "rto", ' +
  '"licence_class", "emergency_contact", "raw_text". Use an empty string for anything you cannot see clearly - never ' +
  "guess or invent. Dates as DD-MM-YYYY. licence_number with no spaces.";

async function viaOcrSpace(apiKey, base64) {
  const form = new FormData();
  form.append("base64Image", "data:image/jpeg;base64," + base64);
  form.append("language", "eng");
  form.append("OCREngine", "2");
  form.append("scale", "true");
  const resp = await fetch("https://api.ocr.space/parse/image", {
    method: "POST",
    headers: { apikey: apiKey },
    body: form,
  });
  const data = await resp.json().catch(() => null);
  const text = data?.ParsedResults?.[0]?.ParsedText || "";
  if (!resp.ok || !text) throw new Error("OCR.space failed");
  return { engine: "ocrspace", text, fields: null };
}

async function viaGemini(apiKey, base64, prompt = GEMINI_PROMPT) {
  const resp = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
    {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [
          { inlineData: { mimeType: "image/jpeg", data: base64 } },
          { text: prompt },
        ] }],
        generationConfig: { temperature: 0, responseMimeType: "application/json" },
      }),
    },
  );
  const data = await resp.json().catch(() => null);
  const raw = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  if (!resp.ok || !raw) throw new Error("Gemini failed");
  let fields = null;
  try { fields = JSON.parse(raw); } catch { fields = null; }
  return { engine: "gemini", text: fields?.raw_text || raw, fields };
}



async function groqFields(apiKey, text, kind = "licence") {
  const resp = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "llama-3.3-70b-versatile",
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: kind === "rc"
          ? "You read raw OCR text of an Indian vehicle Registration Certificate (RC) and sort it into fields. Reply with ONLY one JSON object: {\"reg_number\": string, \"owner_name\": string, \"model\": string, \"colour\": string, \"year\": string, \"capacity\": string, \"permit_number\": string, \"fitness_valid_until\": string, \"insurance_valid_until\": string}. Dates DD-MM-YYYY, empty string when unsure - never guess."
          : "You read raw OCR text of an Indian driving licence and sort it into fields. Reply with ONLY one JSON object: {\"name\": string, \"licence_number\": string, \"date_of_birth\": string, \"valid_until\": string, \"rto\": string, \"licence_class\": string, \"emergency_contact\": string}. Dates DD-MM-YYYY, licence_number no spaces, emergency_contact is the 10-digit mobile number printed on the licence (often on the back), empty string when unsure - never guess." },
        { role: "user", content: text.slice(0, 4000) },
      ],
    }),
  });
  const data = await resp.json().catch(() => null);
  const raw = data?.choices?.[0]?.message?.content || "";
  if (!resp.ok || !raw) throw new Error("Groq failed");
  return JSON.parse(raw);
}

exports.readLicenceOcr = onCall(
  { region: REGION, secrets: [OCR_SPACE_API_KEY, GEMINI_API_KEY, GROQ_API_KEY] },
  async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Please sign in.");
    const base64 = String(request.data?.imageBase64 || "");
    if (!base64 || base64.length > 4 * 1024 * 1024) {
      throw new HttpsError("invalid-argument", "Image missing or too large.");
    }
    const kind = request.data?.kind === "rc" ? "rc" : "licence";
    const engines = [
      [OCR_SPACE_API_KEY.value(), viaOcrSpace],
      [GEMINI_API_KEY.value(), (k, b) => viaGemini(k, b, kind === "rc" ? RC_GEMINI_PROMPT : GEMINI_PROMPT)],
    ];
    const attempts = [];
    for (const [key, run] of engines) {
      if (!key) continue;
      try {
        const result = await run(key, base64);
        console.log("OCR engine", result.engine, "textLen", (result.text || "").length);
        if (!result.fields && result.text && GROQ_API_KEY.value()) {
          try { result.fields = await groqFields(GROQ_API_KEY.value(), result.text, kind); } catch { /* keep text */ }
        }
        result.attempts = attempts;
        return result;
      } catch (e) { console.log("OCR engine failed", e.message); attempts.push(run.name + ": " + e.message); }
    }
    throw new HttpsError("failed-precondition", "OCR keys are not set yet.");
  },
);

// Before sending a login OTP, check the number already has an account.
// Unregistered numbers go to Sign up first (15 Dec 2026) instead of
// receiving an OTP that silently creates an account.
exports.checkPhoneRegistered = onCall({ region: REGION }, async (request) => {
  const digits = String(request.data?.phone || "").replace(/\D/g, "").slice(-10);
  if (digits.length !== 10) throw new HttpsError("invalid-argument", "Invalid phone number.");
  const { getAuth } = require("firebase-admin/auth");
  try {
    await getAuth().getUserByPhoneNumber("+91" + digits);
    return { registered: true };
  } catch (e) {
    if (e.code === "auth/user-not-found") return { registered: false };
    throw new HttpsError("internal", "Could not check phone number.");
  }
});
