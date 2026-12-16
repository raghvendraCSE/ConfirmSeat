// ConfirmSeats core pure logic — first TypeScript file (13 Dec 2026).
// New lib files should be .ts like this; existing .js files migrate slowly.
// Pure functions only (no Firebase) so unit tests run in plain Node.

export const SEAT_LOCK_TTL_MS: number = 10 * 60 * 1000;
// Per-trip publish fee (16 Dec 2026): flat ₹49 per trip, including women-only trips.
// Legacy constants below remain only so old records/tests keep compiling.
export const TRIP_PUBLISH_FEE_RUPEES: number = 49;
export const ACTIVATION_RECHARGE_RUPEES: number = 49;
export const ACTIVATION_DURATION_MS: number = 24 * 60 * 60 * 1000;

export function tripPublishFeeRupees(): number {
  return TRIP_PUBLISH_FEE_RUPEES;
}

export function publishFeeRupees(tripCount: number): number {
  const count = Number.isInteger(tripCount) && tripCount > 0 ? tripCount : 0;
  return count * tripPublishFeeRupees();
}

// One 14-day free trial per approved operator (16 Dec 2026), then the
// flat per-trip fee. Trial end is stored as a Firestore timestamp.
export const FREE_TRIAL_DAYS: number = 14;
export const FREE_TRIAL_DURATION_MS: number =
  FREE_TRIAL_DAYS * 24 * 60 * 60 * 1000;

export interface OperatorTrial {
  trialEndsAt?: number | { toMillis?: () => number; seconds?: number } | null;
}

export function trialEndsAtMs(
  record: OperatorTrial | null | undefined,
): number | null {
  const v = record?.trialEndsAt;
  if (!v) return null;
  if (typeof v === "number") return v;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (typeof v.seconds === "number") return v.seconds * 1000;
  return null;
}

export function isFreeTrialActive(
  record: OperatorTrial | null | undefined,
  now: number = Date.now(),
): boolean {
  const ends = trialEndsAtMs(record);
  return ends !== null && ends > now;
}

export function freeTrialDaysLeft(
  record: OperatorTrial | null | undefined,
  now: number = Date.now(),
): number {
  const ends = trialEndsAtMs(record);
  if (ends === null || ends <= now) return 0;
  return Math.ceil((ends - now) / (24 * 60 * 60 * 1000));
}

export function computeTrialEndsAt(startMs: number): number {
  return startMs + FREE_TRIAL_DURATION_MS;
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

export interface OperatorActivation {
  activeUntil?: number | null;
}

export function isOperatorActive(
  operatorRecord: OperatorActivation | null | undefined,
  now: number = Date.now(),
): boolean {
  return Boolean(
    operatorRecord?.activeUntil && operatorRecord.activeUntil > now,
  );
}

export function isActivationExpired(
  operatorRecord: OperatorActivation | null | undefined,
  now: number = Date.now(),
): boolean {
  return Boolean(
    operatorRecord?.activeUntil && operatorRecord.activeUntil <= now,
  );
}

export function activationRemainingMs(
  operatorRecord: OperatorActivation | null | undefined,
  now: number = Date.now(),
): number {
  if (!operatorRecord?.activeUntil) return 0;
  return Math.max(0, operatorRecord.activeUntil - now);
}

export function formatActivationRemaining(
  operatorRecord: OperatorActivation | null | undefined,
  now: number = Date.now(),
): string {
  const remaining = activationRemainingMs(operatorRecord, now);
  const totalMinutes = Math.floor(remaining / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (totalMinutes <= 0) return "<1m";
  if (hours <= 0) return `${minutes}m`;
  return `${hours}h ${minutes}m`;
}

export function computeNewActiveUntil(now: number = Date.now()): number {
  return now + ACTIVATION_DURATION_MS;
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
