// ConfirmSeats core pure logic — first TypeScript file (13 Dec 2026).
// New lib files should be .ts like this; existing .js files migrate slowly.
// Pure functions only (no Firebase) so unit tests run in plain Node.

export const SEAT_LOCK_TTL_MS: number = 10 * 60 * 1000;
// Passenger platform fee (19 Dec 2026): every passenger pays a flat
// ₹20 per seat to ConfirmSeats (admin UPI / Razorpay admin account),
// ON TOP of the operator fare. The operator receives their full fare
// at boarding; the ₹20 is never deducted from that fare. Operators
// publish trips free — there is no per-trip publish fee or trial.
export const PLATFORM_FEE_PER_PASSENGER_RUPEES: number = 20;

export function platformFeeRupees(passengerCount: number): number {
  const count =
    Number.isInteger(passengerCount) && passengerCount > 0
      ? passengerCount
      : 0;
  return count * PLATFORM_FEE_PER_PASSENGER_RUPEES;
}

export interface BookingAmounts {
  operatorFare: number;
  platformFee: number;
  totalPayable: number;
  balanceDue: number;
}

// operatorFare is the operator's full fare for the group (paid to the
// operator at boarding = balanceDue); platformFee is paid online to
// ConfirmSeats at booking time.
export function bookingAmounts(
  farePerPassenger: number,
  passengerCount: number,
): BookingAmounts {
  const count =
    Number.isInteger(passengerCount) && passengerCount > 0
      ? passengerCount
      : 0;
  const operatorFare = farePerPassenger * count;
  const platformFee = platformFeeRupees(count);
  return {
    operatorFare,
    platformFee,
    totalPayable: operatorFare + platformFee,
    balanceDue: operatorFare,
  };
}

export function seatClaimKeys(
  seats: number[],
  originSeq: number,
  destSeq: number,
): string[] {
  if (
    !Array.isArray(seats) ||
    !seats.length ||
    !seats.every((s) => Number.isInteger(s)) ||
    !Number.isInteger(originSeq) ||
    !Number.isInteger(destSeq) ||
    destSeq === originSeq
  ) {
    throw new Error("SEAT_CLAIM_INVALID");
  }
  const lo = Math.min(originSeq, destSeq);
  const hi = Math.max(originSeq, destSeq);
  const keys: string[] = [];
  seats.forEach((seat) => {
    for (let unit = lo; unit < hi; unit += 1) {
      keys.push(`${seat}_${unit}`);
    }
  });
  return keys;
}

// Password policy for NEW accounts (16 Dec 2026): at least 8 characters with
// at least one letter and one number. Deliberately no uppercase/special-char
// requirement — rural users often type on shared phones; 8+letter+number
// blocks the common weak choices (12345678, abcdefgh, phone number alone)
// without making signup frustrating. Login never uses this check, so
// existing weaker passwords keep working.
export interface PasswordChecks {
  length: boolean;
  letter: boolean;
  number: boolean;
}

export function passwordChecks(password: string): PasswordChecks {
  const value = typeof password === "string" ? password : "";
  return {
    length: value.length >= 8,
    letter: /[A-Za-z]/.test(value),
    number: /[0-9]/.test(value),
  };
}

export function isStrongPassword(password: string): boolean {
  const checks = passwordChecks(password);
  return checks.length && checks.letter && checks.number;
}

// Vehicle document privacy (16 Dec 2026): vehicles/{id} is publicly
// listable, so it may carry ONLY document statuses — never download URLs.
// URLs live in vehicleDocuments/{id} (owner + admin read). A missing upload
// is NOT_UPLOADED and can never become VERIFIED by an approval.
export const VEHICLE_DOCUMENT_KEYS = ["rc", "fitness", "permit", "insurance"] as const;
export type VehicleDocumentKey = (typeof VEHICLE_DOCUMENT_KEYS)[number];
export type VehicleDocumentStatus =
  | "UPLOADED"
  | "NOT_UPLOADED"
  | "VERIFIED"
  | "REJECTED";

export function splitVehicleDocuments(
  documents: Record<string, unknown> | null | undefined,
): {
  statuses: Record<VehicleDocumentKey, VehicleDocumentStatus>;
  urls: Partial<Record<VehicleDocumentKey, string>>;
} {
  const statuses = {} as Record<VehicleDocumentKey, VehicleDocumentStatus>;
  const urls: Partial<Record<VehicleDocumentKey, string>> = {};
  for (const key of VEHICLE_DOCUMENT_KEYS) {
    const value = documents?.[key];
    if (typeof value === "string" && /^https?:\/\//i.test(value)) {
      statuses[key] = "UPLOADED";
      urls[key] = value;
    } else if (value === "VERIFIED" || value === "REJECTED" || value === "UPLOADED") {
      statuses[key] = value;
    } else {
      // PENDING_REVIEW / NOT_UPLOADED / missing / anything else: no file.
      statuses[key] = "NOT_UPLOADED";
    }
  }
  return { statuses, urls };
}

// Statuses after an admin decision: only a document that was actually
// uploaded can be VERIFIED/REJECTED; a missing one stays NOT_UPLOADED.
export function reviewedDocumentStatuses(
  documents: Record<string, unknown> | null | undefined,
  uploadedKeys: Iterable<string>,
  approved: boolean,
): Record<VehicleDocumentKey, VehicleDocumentStatus> {
  const uploaded = new Set(uploadedKeys);
  const { statuses } = splitVehicleDocuments(documents);
  const out = {} as Record<VehicleDocumentKey, VehicleDocumentStatus>;
  for (const key of VEHICLE_DOCUMENT_KEYS) {
    const hasFile = uploaded.has(key) || statuses[key] === "UPLOADED";
    out[key] = hasFile ? (approved ? "VERIFIED" : "REJECTED") : "NOT_UPLOADED";
  }
  return out;
}
