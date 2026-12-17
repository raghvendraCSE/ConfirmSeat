export const VERHOEFF_D = [[0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0]];
export const VERHOEFF_P = [[0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],[9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]];
    // Aadhaar: 12 digits, first digit 2-9, Verhoeff checksum. This only catches typos;
    // real verification needs a UIDAI-licensed e-KYC provider or DigiLocker.
export const isValidAadhaar = (v) => {
      const digits = String(v || '').replace(/\s/g, '');
      if (!/^[2-9]\d{11}$/.test(digits)) return false;
      let c = 0;
      digits.split('').reverse().forEach((ch, i) => { c = VERHOEFF_D[c][VERHOEFF_P[i % 8][Number(ch)]]; });
      return c === 0;
    };
export const normalizeDl = (v) => String(v || '').toUpperCase().replace(/[\s-]/g, '');
export const isValidDl = (v) => /^[A-Z]{2}\d{12,14}$/.test(normalizeDl(v));
export const normalizeReg = (v) => String(v || '').toUpperCase().replace(/[\s-]/g, '');
export const isValidReg = (v) => /^[A-Z]{2}\d{1,2}[A-Z]{1,3}\d{4}$/.test(normalizeReg(v));
export const formatReg = (v) => {
      const m = normalizeReg(v).match(/^([A-Z]{2})(\d{1,2})([A-Z]{1,3})(\d{4})$/);
      return m ? m.slice(1).join(' ') : normalizeReg(v);
    };
export const isFutureDate = (iso) => !!iso && new Date(iso + 'T23:59:59') > new Date();
export const ageFromDob = (iso) => {
      const d = new Date(iso);
      if (isNaN(d)) return 0;
      const n = new Date();
      let a = n.getFullYear() - d.getFullYear();
      const m = n.getMonth() - d.getMonth();
      if (m < 0 || (m === 0 && n.getDate() < d.getDate())) a--;
      return a;
    };


// Operator dashboard helpers (15 Dec 2026 A–Z fixes).
export const linkedOperatorVehicles = (vehicles, operatorId) =>
  (vehicles || []).filter((vehicle) => vehicle?.operatorId === operatorId);

export const approvedOperatorVehicles = (vehicles, operatorId) =>
  linkedOperatorVehicles(vehicles, operatorId).filter(
    (vehicle) => vehicle.status === "APPROVED",
  );

// Driver approval lives in driverApplications, whose status only an admin
// can change (rules: create is PENDING-only, update is admin-only). Older
// approved records may predate the identityApproved flag or store the
// owner under a legacy key, so an admin-set APPROVED status counts unless
// identity approval was explicitly switched off.
export const isApprovedDriverApplication = (application, operatorId) => {
  if (!application) return false;
  const status = String(application.status || "").trim().toUpperCase();
  if (status !== "APPROVED") return false;
  if (
    application.identityApproved === false ||
    String(application.identityApproved).trim().toLowerCase() === "false"
  ) {
    return false;
  }
  if (operatorId === undefined) return true;
  const ownerId =
    application.operatorId || application.operatorUid || application.ownerId;
  return !!operatorId && ownerId === operatorId;
};

export const approvedDriverApplications = (applications, operatorId) =>
  (applications || []).filter((application) =>
    isApprovedDriverApplication(application, operatorId),
  );

// Profile display/input normalization: Indian mobiles may be stored as
// 9876543210, 09876543210, 919876543210 or +91 98765 43210. Show/save the
// 10-digit national number; leave anything unrecognised untouched so a
// non-Indian or incomplete value is never silently corrupted.
export const normalizeIndianMobile = (value) => {
  const raw = String(value || "").trim();
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  if (digits.length === 10) return digits;
  return raw;
};

// Truthful manifest empty-state copy. "Everyone has checked in" is only
// correct when confirmed bookings exist and none are still waiting.
export const manifestEmptyMessage = ({
  filter,
  totalBookings = 0,
  confirmedCount = 0,
  checkedInCount = 0,
} = {}) => {
  if (totalBookings === 0) return "No passengers yet.";
  if (filter === "CHECKED_IN" && checkedInCount === 0) {
    return "No passenger has checked in yet. Scan a ticket to check in.";
  }
  if (filter === "BOOKED" && confirmedCount > 0 && checkedInCount >= confirmedCount) {
    return "No booked passengers waiting. Everyone has checked in.";
  }
  if (filter === "BOOKED") return "No booked passengers waiting.";
  return "No passengers yet.";
};
