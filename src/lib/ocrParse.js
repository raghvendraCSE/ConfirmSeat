// OCR text -> operator signup form fields. Pure functions, no React.
// Only fills fields the operator reviews on screen before submit;
// nothing here is trusted blindly. Aadhaar NUMBER is never filled:
// the form stores only its last 4 digits (existing rule).

const cleanSpaces = (s) => String(s || "").replace(/\s+/g, " ").trim();

// DD/MM/YYYY, DD-MM-YYYY or DD.MM.YYYY -> YYYY-MM-DD ("" when invalid).
export function toIsoDate(raw) {
  if (!raw) return "";
  const m = String(raw).match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
  if (!m) return "";
  const dd = Number(m[1]);
  const mm = Number(m[2]);
  const yyyy = Number(m[3]);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31 || yyyy < 1900 || yyyy > 2100) return "";
  const d = new Date(yyyy, mm - 1, dd);
  if (d.getFullYear() !== yyyy || d.getMonth() !== mm - 1 || d.getDate() !== dd) return "";
  return `${yyyy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

const DATE_RE = /(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/g;

// Every DD/MM/YYYY-style date in the text, as { iso, index }.
function findDates(text) {
  const out = [];
  const re = new RegExp(DATE_RE.source, "g");
  let m;
  while ((m = re.exec(text)) !== null) {
    const iso = toIsoDate(m[0]);
    if (iso) out.push({ iso, index: m.index });
  }
  return out;
}

// First date that appears AFTER a label (e.g. "Valid Till", "DOB").
function dateAfterLabel(text, labelRe) {
  const lm = text.match(labelRe);
  if (!lm) return "";
  const after = text.slice(lm.index + lm[0].length, lm.index + lm[0].length + 40);
  const dm = after.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
  return dm ? toIsoDate(dm[0]) : "";
}

// Latest date in the text that is still in the future (validity fallback).
function latestFutureDate(text) {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  let best = "";
  for (const d of findDates(text)) {
    if (new Date(d.iso + "T00:00:00") > now && (!best || d.iso > best)) best = d.iso;
  }
  return best;
}

const NAME_STOP = /licen[cs]e|number|valid|dob|birth|address|govt|government|india|transport|authority|card|date|sex|male|female/i;

// Name printed after a label ("Name", "Owner Name"): remainder of that line,
// or the next non-empty line. Returns "" when nothing plausible is found.
function nameAfterLabel(text, labelRes) {
  const lines = String(text || "").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    for (const re of labelRes) {
      const lm = lines[i].match(re);
      if (!lm) continue;
      const candidates = [
        lines[i].slice(lm.index + lm[0].length),
        lines[i + 1] || "",
      ];
      for (const cand of candidates) {
        let name = cleanSpaces(cand).replace(/[^A-Za-z .']/g, " ");
        name = cleanSpaces(name).replace(/\s+/g, " ");
        if (name.length < 3 || NAME_STOP.test(name)) continue;
        const words = name.split(" ").filter(Boolean);
        if (words.length >= 2 || name.length >= 5) return name;
      }
    }
  }
  return "";
}

// Driving licence number: 2 letters + 12-14 digits (spaces removed first).
function findDlNumber(text) {
  const flat = String(text || "").toUpperCase().replace(/[\s\-]/g, "");
  const m = flat.match(/[A-Z]{2}[0-9]{12,14}/);
  return m ? m[0] : "";
}

// Vehicle registration: UP32CZ8920 shape (spaces removed first, then validated).
function findRegNo(text) {
  const flat = String(text || "").toUpperCase().replace(/[\s\-]/g, "");
  const m = flat.match(/[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}/);
  if (!m) return "";
  return /^[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}$/.test(m[0]) ? m[0] : "";
}

// Year of manufacture: date after an "Mfg" label, else a plausible year near it.
function findMfgYear(text) {
  const d = dateAfterLabel(text, /Mfg\.?|Manufactur(e|ing)/i);
  if (d) return d.slice(0, 4);
  const nowYear = new Date().getFullYear();
  const m = String(text || "").match(/(19[9]\d|20[0-2]\d)/);
  if (m && Number(m[1]) >= 1990 && Number(m[1]) <= nowYear + 1) return m[1];
  return "";
}

// Permit number: token after a "Permit No" label.
function findPermitNo(text) {
  const m = String(text || "").match(/Permit\s*No\.?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-\/]{3,20})/i);
  return m ? m[1].toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
}

// Parse OCR text for one document kind. Returns only the fields found.
export function parseDocText(docKey, rawText) {
  const text = String(rawText || "");
  const out = {};
  if (docKey === "dl") {
    const dlNumber = findDlNumber(text);
    if (dlNumber) {
      out.dlNumber = dlNumber;
      out.dlRto = dlNumber.slice(0, 4);
    }
    const dob = dateAfterLabel(text, /D\.?O\.?B\.?|Date of Birth/i);
    if (dob) out.dob = dob;
    const valid =
      dateAfterLabel(text, /Valid\s*(Till|Upto|Up\s*to)/i) || latestFutureDate(text);
    if (valid) out.dlValidUpto = valid;
    const name = nameAfterLabel(text, [/Name/i]);
    if (name) out.dlName = name;
  }
  if (docKey === "rc") {
    const reg = findRegNo(text);
    if (reg) out.vehReg = reg;
    const owner = nameAfterLabel(text, [/Owner\s*Name/i, /Name/i]);
    if (owner) out.rcOwner = owner;
    const year = findMfgYear(text);
    if (year) out.vehYear = year;
  }
  if (docKey === "permit") {
    const no = findPermitNo(text);
    if (no) out.permitNo = no;
    const valid =
      dateAfterLabel(text, /Valid\s*(Till|Upto|Up\s*to)/i) || latestFutureDate(text);
    if (valid) out.permitValidUpto = valid;
  }
  if (docKey === "fitness") {
    const valid =
      dateAfterLabel(text, /Valid\s*(Till|Upto|Up\s*to)|Fitness[^0-9]{0,20}Valid/i) ||
      latestFutureDate(text);
    if (valid) out.fitnessValidUpto = valid;
  }
  if (docKey === "insurance") {
    const valid =
      dateAfterLabel(text, /Valid\s*(Till|Upto|Up\s*to)|Policy[^0-9]{0,20}Valid/i) ||
      latestFutureDate(text);
    if (valid) out.insuranceValidUpto = valid;
  }
  return out;
}
