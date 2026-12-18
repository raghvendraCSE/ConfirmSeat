
import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  runTransaction,
  setDoc,
  updateDoc,
  serverTimestamp,
  query,
  where,
  writeBatch,
} from "firebase/firestore";

import { db } from "./firebase.js";
import { splitVehicleDocuments } from "./coreLogic.ts";
import {
  SEAT_LOCK_COLLECTION,
  SEAT_MAP_COLLECTION,
  seatClaimKeys,
} from "./seatLocks.js";

const LEGACY_KEYS = {
  bookings: "confirmseat_bookings",
  supportTickets: "confirmseat_support_tickets",
  sosIncidents: "confirmseat_sos_incidents",
  trips: "confirmseat_operator_trips",
  vehicles: "confirmseat_operator_vehicles",
};

// ---------------------------------------------------------------------------
// Field allowlists. These MUST match firestore.rules. A booking write that
// carries any other field is rejected by the rules, so every booking payload
// is filtered through these lists before it is sent (this is the
// field-filtering approach of the reference bookings module, ported here).
// ---------------------------------------------------------------------------
export const BOOKING_CREATE_FIELDS = [
  "passengerId",
  "operatorId",
  "tripId",
  "vehicleId",
  "passengerName",
  "passengerPhone",
  "passengerEmail",
  "seats",
  "originId",
  "destinationId",
  "originSeq",
  "destSeq",
  "totalFare",
  "advancePaid",
  "balanceDue",
  // Payment model (19 Dec 2026): totalFare/operatorFare is the operator's
  // full fare (balanceDue, paid at boarding); advancePaid/platformFee is
  // the ₹20-per-passenger ConfirmSeats fee paid online to the admin;
  // totalPayable = operatorFare + platformFee.
  "operatorFare",
  "platformFee",
  "totalPayable",
  "paymentStatus",
  "balanceStatus",
  "balanceMethod",
  "operatorReportedCollected",
  "bookingTime",
  "groupSize",
  "razorpayPaymentId",
  "paymentMode",
  "status",
  // UTR reference for admin-UPI bookings and the legacy cash-collected
  // flag (old cash-at-boarding bookings only). Every booking
  // carries both fields (empty string / false when unused) so the create
  // allowlist and the rules stay in sync.
  "utr",
  "cashCollected",
  // Phase 4 (Dec 2026): reschedule link — the old booking id when this
  // booking replaces a cancelled one, "" otherwise. Every booking carries
  // it (buildBookingBase always sends it) because the rules require the
  // field on ALL new bookings.
  "rescheduledFrom",
  // Medium car features (13 Dec 2026): luggage choice + optional pickup
  // pin. buildBookingBase always sends them (null pin when not shared);
  // rules allow them optionally so older clients still book fine.
  "passengerGender",
  "luggage",
  "pickupLat",
  "pickupLng",
  // Boarding/drop points copied onto the booking (15 Dec 2026): rules
  // already allow them optionally, but this allowlist stripped them,
  // so the ticket never showed the passenger's point.
  "boardingPoint",
  "dropPoint",
];

// Fields that may change after creation (cancellation / balance collection /
// QR boarding check-in, Phase 5).
const BOOKING_UPDATE_FIELDS = [
  "refundAmount",
  "balanceCollectedAt",
  "checkedIn",
  "checkedInAt",
  "updatedAt",
];

const BOOKING_ALLOWED_FIELDS = [...BOOKING_CREATE_FIELDS, ...BOOKING_UPDATE_FIELDS];

// Sensitive vehicle fields live in vehicleDocuments/{vehicleId}, readable only
// by the owning operator and admins. vehicles/{id} stays readable by every
// signed-in user (passengers need it to search trips) and carries none of them.
export const VEHICLE_PRIVATE_FIELDS = [
  "rcOwner",
  "permitNo",
  "permitValidUpto",
  "fitnessValidUpto",
  "insuranceValidUpto",
];

function pick(source, fields) {
  const out = {};
  fields.forEach((field) => {
    if (source[field] !== undefined) out[field] = source[field];
  });
  return out;
}

function isPlainObject(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

// Firestore rejects undefined values; drop them (plain objects/arrays only,
// Timestamps and other SDK objects are left untouched).
function stripUndefined(value) {
  if (Array.isArray(value)) return value.map(stripUndefined);
  if (isPlainObject(value)) {
    const out = {};
    Object.keys(value).forEach((key) => {
      if (value[key] !== undefined) out[key] = stripUndefined(value[key]);
    });
    return out;
  }
  return value;
}

function stableStringify(value) {
  if (value && typeof value.toMillis === "function") return String(value.toMillis());
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (isPlainObject(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value === undefined ? null : value);
}

// What actually gets written for a record: { main, details }.
// - bookings: only allowlisted fields, no id field.
// - vehicles: the id field is KEPT (rules require id == vehicleId) and the
//   private fields are split into `details`.
// - trips: the id field is kept too.
function buildCloudPayload(name, item) {
  const { id, ...rest } = item;
  if (name === "bookings") {
    return { main: stripUndefined(pick(rest, BOOKING_ALLOWED_FIELDS)), details: null };
  }
  if (name === "vehicles") {
    // Document download URLs are private (owner + admin): they go to
    // vehicleDocuments/{id}. The publicly listable vehicles/{id} doc keeps
    // only per-document statuses (UPLOADED / NOT_UPLOADED / VERIFIED /
    // REJECTED) — never a URL anyone could extract without login.
    const { statuses, urls } = splitVehicleDocuments(rest.documents);
    const details = stripUndefined({
      ...pick(rest, VEHICLE_PRIVATE_FIELDS),
      ...(Object.keys(urls).length ? { documentUrls: urls } : {}),
    });
    const main = { ...rest, id: String(id), documents: statuses };
    VEHICLE_PRIVATE_FIELDS.forEach((field) => delete main[field]);
    const hasDetails = Object.keys(details).length > 0;
    return {
      main: stripUndefined(main),
      details: hasDetails
        ? { ...details, operatorId: rest.operatorId || "", updatedAt: serverTimestamp() }
        : null,
    };
  }
  if (name === "trips") {
    return { main: stripUndefined({ ...rest, id: String(id) }), details: null };
  }
  return { main: stripUndefined(rest), details: null };
}

// Last known cloud state per record, used to skip unchanged records so a
// harmless no-op never produces a write (and so one stale record can never
// block the ones after it).
const syncedSignatures = new Map();

function signatureOf(name, item) {
  const built = buildCloudPayload(name, item);
  const details = built.details ? { ...built.details } : null;
  if (details) delete details.updatedAt;
  return stableStringify({ main: built.main, details });
}

function rememberSynced(name, item) {
  if (item?.id) syncedSignatures.set(`${name}/${item.id}`, signatureOf(name, item));
}

// Safely read legacy arrays without silently discarding corrupted data.
function readLegacyArray(key) {
  const raw = localStorage.getItem(key);

  if (raw === null || raw.trim() === "") {
    return [];
  }

  let value;

  try {
    value = JSON.parse(raw);
  } catch (error) {
    throw new Error(
      `Migration stopped: ${key} contains invalid JSON. Original data has been preserved.`,
      { cause: error }
    );
  }

  if (!Array.isArray(value)) {
    throw new Error(
      `Migration stopped: ${key} does not contain an array. Original data has been preserved.`
    );
  }

  return value;
}

// Subscribe to Firestore collections using the authenticated user's scope.
export function subscribeCloudCollection(name, onData, onError, user) {
  let source = collection(db, name);

  if (user?.role !== "ADMIN") {
    const ownerField =
      name === "bookings"
        ? user?.role === "OPERATOR"
          ? "operatorId"
          : "passengerId"
        : name === "supportTickets" || name === "sosIncidents"
          ? "userId"
          : name === "users"
            ? "__none__"
            : null;

    if (ownerField) {
      source = query(source, where(ownerField, "==", user.id));
    }
  }

  return onSnapshot(
    source,
    (snapshot) => {
      const records = snapshot.docs.map((entry) => ({
        ...entry.data(),
        id: entry.id,
      }));
      records.forEach((record) => rememberSynced(name, record));
      onData(records);
    },
    onError
  );
}

/**
 * Imports only records owned by the currently authenticated Firebase UID.
 *
 * Safety:
 * - Never imports browser-wide collections for an administrator.
 * - Never changes original LocalStorage records.
 * - Never copies local role/authorization privileges.
 * - Never overwrites existing Firestore documents during migration.
 * - Does not mark migration complete when an import fails.
 */
export async function migrateLegacyBrowserData(user) {
  if (!user?.id) {
    throw new Error("A signed-in Firebase user is required for migration.");
  }

  const uid = user.id;
  const marker = `confirmseat_cloud_migration_v3_${uid}`;

  if (localStorage.getItem(marker) === "complete") {
    return {
      imported: 0,
      skipped: 0,
      unmatched: 0,
      rejected: 0,
      alreadyDone: true,
      complete: true,
      settingsSkipped: false,
    };
  }

  const sources = [
    [
      "bookings",
      LEGACY_KEYS.bookings,
      (item) => item.passengerId === uid,
    ],
    [
      "supportTickets",
      LEGACY_KEYS.supportTickets,
      (item) => item.userId === uid,
    ],
    [
      "sosIncidents",
      LEGACY_KEYS.sosIncidents,
      (item) => item.userId === uid,
    ],
    [
      "trips",
      LEGACY_KEYS.trips,
      (item) => item.operatorId === uid,
    ],
    [
      "vehicles",
      LEGACY_KEYS.vehicles,
      (item) => item.operatorId === uid,
    ],
  ];

  let imported = 0;
  let skipped = 0;
  let unmatched = 0;
  let rejected = 0;

  const errors = [];

  // Import user-owned records.
  for (const [collectionName, storageKey, isOwned] of sources) {
    const records = readLegacyArray(storageKey);

    for (const item of records) {
      if (!item || typeof item !== "object" || !item.id) {
        unmatched++;
        continue;
      }

      // Do not assign records to a different Firebase account.
      if (!isOwned(item)) {
        unmatched++;
        continue;
      }

      const documentId = String(item.id);
      const documentRef = doc(db, collectionName, documentId);

      // Legacy bookings carry no seat claims or payment proof, so the rules
      // (rightly) refuse to create them. Keep them in the browser recovery copy.
      if (collectionName === "bookings") {
        skipped++;
        continue;
      }

      try {
        let exists = false;

        try {
          const existing = await getDoc(documentRef);
          exists = existing.exists();
        } catch (readError) {
          // Permission denied on a missing owner-scoped document
          // may fall through to a create attempt.
          if (readError?.code !== "permission-denied") {
            throw readError;
          }
        }

        if (exists) {
          skipped++;
          continue;
        }

        const payload = {
          ...item,
          legacyImportedAt: serverTimestamp(),
          legacyImportedBy: uid,
        };

        delete payload.id;

        // Never trust browser-supplied ownership.
        if (collectionName === "bookings") {
          payload.passengerId = uid;
        } else if (
          collectionName === "supportTickets" ||
          collectionName === "sosIncidents"
        ) {
          payload.userId = uid;
        } else {
          payload.operatorId = uid;
        }

        if (collectionName === "vehicles") {
          const built = buildCloudPayload("vehicles", { ...payload, id: documentId });
          // Server timestamps are re-added by the builder; keep import markers.
          // Imported vehicles are ALWAYS PENDING — a local record that says
          // APPROVED/REJECTED is never trusted; real admin review decides.
          // (The rules reject anything else, so a non-PENDING status here
          // would make the import fail and the record stay local.)
          await setDoc(documentRef, { ...built.main, status: "PENDING" });
          if (built.details) {
            await setDoc(doc(db, "vehicleDocuments", documentId), built.details, {
              merge: true,
            });
          }
        } else if (collectionName === "trips") {
          await setDoc(documentRef, { ...payload, id: documentId });
        } else {
          await setDoc(documentRef, payload);
        }

        imported++;
      } catch (error) {
        // A vehicle the rules refuse to recreate stays in the browser
        // recovery copy (import never overwrites a cloud record, and a
        // local APPROVED status is never trusted — imports are PENDING).
        if (
          collectionName === "vehicles" &&
          (error?.code === "permission-denied")
        ) {
          skipped++;
          console.warn(`Legacy vehicles/${documentId} was not imported (rules).`);
          continue;
        }
        rejected++;

        errors.push({
          collection: collectionName,
          id: documentId,
          code: error?.code || "unknown",
        });

        console.error(
          `Legacy ${collectionName}/${documentId} import failed:`,
          error
        );
      }
    }
  }

  // Import only the matching user's profile.
  // Local role and authorization fields are never copied.
  let ownProfile = null;

  try {
    const rawUsers = localStorage.getItem("confirmseat_users");

    if (rawUsers && rawUsers.trim() !== "") {
      const parsed = JSON.parse(rawUsers);

      if (!Array.isArray(parsed)) {
        throw new Error("Legacy users data is not an array.");
      }

      ownProfile = parsed.find((item) => item?.id === uid) || null;
    }

    if (ownProfile) {
      try {
        const profileRef = doc(db, "users", uid);
        const existingProfile = await getDoc(profileRef);

        if (!existingProfile.exists()) {
          await setDoc(profileRef, {
            fullName: String(
              ownProfile.fullName || user.fullName || ""
            ),
            email: String(
              user.email || ownProfile.email || ""
            ),
            phone: String(
              ownProfile.phone || user.phone || ""
            ),
            photoURL: String(
              ownProfile.photoURL ||
              ownProfile.profilePhoto ||
              ""
            ),
            legacyImportedAt: serverTimestamp(),
          });

          imported++;
        } else {
          skipped++;
        }

        // Recover a pending operator application for this UID only.
        if (
          ownProfile.role === "OPERATOR_PENDING" &&
          ownProfile.operatorProfile
        ) {
          const applicationRef = doc(
            db,
            "operatorApplications",
            uid
          );

          const existingApplication = await getDoc(applicationRef);

          if (!existingApplication.exists()) {
            await setDoc(applicationRef, {
              uid,
              fullName: String(
                ownProfile.fullName || user.fullName || ""
              ),
              email: String(
                user.email || ownProfile.email || ""
              ),
              phone: String(
                ownProfile.phone || user.phone || ""
              ),
              operatorProfile: ownProfile.operatorProfile,
              status: "PENDING",
              rejectionReason: "",
              createdAt: serverTimestamp(),
              reviewedAt: null,
            });

            imported++;
          } else {
            skipped++;
          }
        }
      } catch (error) {
        rejected++;

        errors.push({
          collection: "users",
          id: uid,
          code: error?.code || "profile-import-failed",
        });

        console.error(
          "Legacy profile/operator application import failed:",
          error
        );
      }
    }
  } catch (error) {
    rejected++;

    errors.push({
      collection: "users",
      id: uid,
      code: error?.code || "invalid-legacy-users",
    });

    console.error(
      "Legacy users data could not be processed:",
      error
    );
  }

  // Import legacy settings only when the cached session
  // explicitly belongs to the currently authenticated UID.
  let settingsSkipped = false;

  try {
    const cachedSession = JSON.parse(
      localStorage.getItem("confirmseat_session") || "null"
    );

    const rawSettings = localStorage.getItem("confirmseat_settings");

    if (cachedSession?.id === uid && rawSettings) {
      const parsedSettings = JSON.parse(rawSettings);

      if (
        parsedSettings &&
        typeof parsedSettings === "object" &&
        !Array.isArray(parsedSettings)
      ) {
        const settingsRef = doc(db, "userSettings", uid);
        const existingSettings = await getDoc(settingsRef);

        if (!existingSettings.exists()) {
          await setDoc(settingsRef, {
            ...parsedSettings,
            uid,
            legacyImportedAt: serverTimestamp(),
          });

          imported++;
        } else {
          skipped++;
        }
      } else {
        throw new Error("Legacy settings are not a valid object.");
      }
    } else {
      settingsSkipped = Boolean(
        rawSettings &&
        rawSettings !== "{}" &&
        rawSettings !== "null"
      );
    }
  } catch (error) {
    rejected++;

    errors.push({
      collection: "userSettings",
      id: uid,
      code: error?.code || "invalid-legacy-settings",
    });

    console.error(
      "Legacy user settings import failed:",
      error
    );
  }

  // Do not mark migration complete if any import failed.
  if (rejected > 0) {
    return {
      imported,
      skipped,
      unmatched,
      rejected,
      errors,
      complete: false,
      settingsSkipped,
    };
  }

  // Keep original browser data as a recovery copy.
  // This marker applies only to this browser and Firebase UID.
  localStorage.setItem(marker, "complete");

  return {
    imported,
    skipped,
    unmatched,
    rejected: 0,
    errors,
    complete: true,
    settingsSkipped,
  };
}

// Save application records to Firestore with ownership checks.
// - Booking payloads are filtered to the rules allowlist.
// - Bookings are never CREATED here (see createBookingWithSeats), only updated.
// - A denied or failed write is logged and skipped; the loop continues so one
//   bad record can never block the records after it (e.g. a cancellation).
// Returns { saved, failed, skipped }; never throws for a single record.
export async function saveCloudRecords(name, records, user) {
  const result = { saved: 0, failed: 0, skipped: 0 };

  if (!Array.isArray(records)) {
    return result;
  }
  // Guests may only create support tickets (userId 'guest'); rules enforce it.
  if (!user?.id && name !== "supportTickets") {
    return result;
  }

  const isAdmin = user?.role === "ADMIN";

  for (const item of records) {
    if (!item?.id) {
      continue;
    }

    if (!isAdmin) {
      if (name === "bookings") {
        const ownsAsPassenger =
          user.role !== "OPERATOR" &&
          item.passengerId === user.id;

        const ownsAsOperator =
          user.role === "OPERATOR" &&
          item.operatorId === user.id;

        if (!ownsAsPassenger && !ownsAsOperator) {
          continue;
        }
      } else if (
        name === "supportTickets" ||
        name === "sosIncidents"
      ) {
        if (item.userId !== (user?.id || "guest")) {
          continue;
        }
      } else if (
        name === "trips" ||
        name === "vehicles"
      ) {
        if (
          user.role !== "OPERATOR" ||
          item.operatorId !== user.id
        ) {
          continue;
        }
      } else if (name === "users") {
        continue;
      }
    }

    const cacheKey = `${name}/${item.id}`;

    // Bookings that never came from (or were created in) the cloud cannot be
    // created by a generic write; the rules require seat claims + payment proof.
    if (name === "bookings" && !syncedSignatures.has(cacheKey)) {
      console.warn(`Booking ${item.id} is not in the cloud; it was not written.`);
      result.skipped++;
      continue;
    }

    const built = buildCloudPayload(name, item);
    const signature = signatureOf(name, item);

    if (syncedSignatures.get(cacheKey) === signature) {
      result.skipped++;
      continue;
    }

    try {
      await setDoc(doc(db, name, String(item.id)), built.main, { merge: true });

      if (built.details) {
        await setDoc(doc(db, "vehicleDocuments", String(item.id)), built.details, {
          merge: true,
        });
      }

      syncedSignatures.set(cacheKey, signature);
      result.saved++;
    } catch (error) {
      result.failed++;
      console.warn(
        `Cloud write ${name}/${item.id} failed (${error?.code || "unknown"}); continuing.`,
        error
      );
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// Duplicate-UTR protection (direct-UPI bookings). A UTR may be used once per
// operator: utrClaims/{operatorId_UTR} is created in the same transaction as
// the booking, and Firestore refuses to create a document that already exists.
// ---------------------------------------------------------------------------
export const UTR_CLAIM_COLLECTION = "utrClaims";

// Upper-case letters and digits only (spaces, dashes etc. removed) so the same
// UTR typed differently maps to the same claim document.
export function normalizeUtr(raw) {
  return String(raw || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

// The ₹20 platform fee is paid to the ConfirmSeats admin UPI, so a UTR
export const UTR_CLAIM_SCOPE = "CONFIRMSEATS";

export function utrClaimId(utr) {
  return `${UTR_CLAIM_SCOPE}_${utr}`;
}

// Friendly pre-check for the checkout screen. Returns true only when the UTR
// is known to be used already; any read problem returns false. The transaction
// in createBookingWithSeats is the authoritative check.
export async function isUtrAlreadyUsed(utr) {
  try {
    const snap = await getDoc(
      doc(db, UTR_CLAIM_COLLECTION, utrClaimId(normalizeUtr(utr)))
    );
    return snap.exists();
  } catch (error) {
    console.warn("UTR pre-check unavailable:", error);
    return false;
  }
}

// Creates a CONFIRMED booking and claims its seats in ONE transaction, so a
// paid booking either fully saves or does not exist. Only allowlisted fields
// are sent. Throws SEAT_ALREADY_BOOKED / SEAT_LOCK_COLLISION when the seats are
// gone, UTR_ALREADY_USED when a direct-UPI UTR was used before,
// BOOKING_ALREADY_EXISTS on a duplicate id, or the Firestore error.
export async function createBookingWithSeats(booking, user) {
  if (!user?.id || booking?.passengerId !== user.id || !booking?.id) {
    throw new Error("BOOKING_OWNER_MISMATCH");
  }

  const bookingId = String(booking.id);
  const payload = pick(booking, BOOKING_CREATE_FIELDS);
  const missing = BOOKING_CREATE_FIELDS.filter((field) => payload[field] === undefined);
  if (missing.length) {
    throw new Error(`BOOKING_FIELDS_MISSING: ${missing.join(", ")}`);
  }

  const keys = seatClaimKeys(payload.seats, payload.originSeq, payload.destSeq);
  const bookingRef = doc(db, "bookings", bookingId);
  const mapRef = doc(db, SEAT_MAP_COLLECTION, payload.tripId);
  const lockRef = doc(db, SEAT_LOCK_COLLECTION, payload.tripId);

  // Direct-UPI bookings also claim their UTR (once per operator).
  let utrRef = null;
  if (payload.paymentMode === "UPI_MANUAL") {
    payload.utr = normalizeUtr(payload.utr);
    if (!/^[A-Z0-9]{6,64}$/.test(payload.utr)) {
      throw new Error("UTR_INVALID");
    }
    utrRef = doc(
      db,
      UTR_CLAIM_COLLECTION,
      utrClaimId(payload.utr)
    );
  }

  await runTransaction(db, async (tx) => {
    const bookingSnap = await tx.get(bookingRef);
    const mapSnap = await tx.get(mapRef);
    const lockSnap = await tx.get(lockRef);
    const utrSnap = utrRef ? await tx.get(utrRef) : null;

    if (bookingSnap.exists()) {
      throw new Error("BOOKING_ALREADY_EXISTS");
    }
    if (utrSnap && utrSnap.exists()) {
      throw new Error("UTR_ALREADY_USED");
    }

    const claims = mapSnap.exists() ? mapSnap.data().claims || {} : {};
    if (keys.some((key) => Object.prototype.hasOwnProperty.call(claims, key))) {
      throw new Error("SEAT_ALREADY_BOOKED");
    }

    // Another passenger's live hold on the same seats/segment also blocks us.
    const now = Date.now();
    const holds = lockSnap.exists() ? lockSnap.data().holds || {} : {};
    const heldByOther = Object.entries(holds).some(([holder, hold]) => {
      if (holder === user.id || !hold || Number(hold.expiresAt) <= now) return false;
      const overlaps =
        Math.max(payload.originSeq, hold.originSeq) <
        Math.min(payload.destSeq, hold.destSeq);
      return (
        overlaps &&
        Array.isArray(hold.seats) &&
        hold.seats.some((seat) => payload.seats.includes(seat))
      );
    });
    if (heldByOther) {
      throw new Error("SEAT_LOCK_COLLISION");
    }

    const claimMap = {};
    keys.forEach((key) => {
      claimMap[key] = bookingId;
    });

    tx.set(bookingRef, payload);
    if (utrRef) {
      tx.set(utrRef, {
        utr: payload.utr,
        operatorId: UTR_CLAIM_SCOPE,
        bookingId,
        createdAt: serverTimestamp(),
      });
    }

    // Add ONLY this booking's claim keys. An existing seat map is changed with
    // explicit field paths (claims.<seat>_<unit>), so other bookings' claims
    // are never touched; a missing seat map is created with just these keys.
    if (mapSnap.exists()) {
      const additions = {
        lastBookingId: bookingId,
        updatedAt: serverTimestamp(),
      };
      keys.forEach((key) => {
        additions[`claims.${key}`] = bookingId;
      });
      tx.update(mapRef, additions);
    } else {
      tx.set(mapRef, {
        tripId: payload.tripId,
        claims: claimMap,
        lastBookingId: bookingId,
        updatedAt: serverTimestamp(),
      });
    }
  });

  rememberSynced("bookings", { ...payload, id: bookingId });
}

// Cancels a CONFIRMED or PENDING_VERIFICATION booking and frees its seat
// claims in ONE transaction. Only the passenger who owns the booking may do
// this (see firestore.rules). A pending UPI booking can be cancelled before
// the operator verifies it; its seat claims are released the same way.
// NOTE: this records refundAmount; it does not move money. A real refund needs
// a server-side Razorpay refund call (follow-up) — legacy CASH bookings paid
// nothing online (refund 0); the ₹20 platform fee is returned by ConfirmSeats.
export async function cancelBookingWithSeats(booking, refundAmount, user) {
  if (!user?.id || !booking?.id || booking.passengerId !== user.id) {
    throw new Error("BOOKING_OWNER_MISMATCH");
  }

  const bookingId = String(booking.id);
  const bookingRef = doc(db, "bookings", bookingId);
  const mapRef = doc(db, SEAT_MAP_COLLECTION, booking.tripId);
  const keys = seatClaimKeys(booking.seats, booking.originSeq, booking.destSeq);

  await runTransaction(db, async (tx) => {
    const bookingSnap = await tx.get(bookingRef);
    const mapSnap = await tx.get(mapRef);

    if (!bookingSnap.exists()) {
      throw new Error("BOOKING_NOT_FOUND");
    }
    if (
      bookingSnap.data().status !== "CONFIRMED" &&
      bookingSnap.data().status !== "PENDING_VERIFICATION"
    ) {
      throw new Error("BOOKING_NOT_CANCELLABLE");
    }

    const claims = mapSnap.exists() ? mapSnap.data().claims || {} : {};
    const ownsAllClaims = keys.every((key) => claims[key] === bookingId);

    tx.update(bookingRef, {
      status: "CANCELLED",
      refundAmount,
      updatedAt: serverTimestamp(),
    });

    // Bookings made before seat claims existed have nothing to release.
    if (ownsAllClaims) {
      const release = {
        lastBookingId: bookingId,
        updatedAt: serverTimestamp(),
      };
      keys.forEach((key) => {
        release[`claims.${key}`] = deleteField();
      });
      tx.update(mapRef, release);
    }
  });

  rememberSynced("bookings", {
    ...booking,
    status: "CANCELLED",
    refundAmount,
  });
}

// Admin decision on a UPI_MANUAL booking (status PENDING_VERIFICATION).
// The ₹20 platform fee is paid to the ConfirmSeats admin UPI, so only an
// admin may decide (see firestore.rules) — never the operator.
// - CONFIRM: the booking becomes CONFIRMED with paymentStatus ADVANCE_PAID;
//   the seat claims stay — the seats were already claimed at creation.
// - REJECT: the booking becomes CANCELLED and its seat claims are released
//   in the SAME transaction, so the seats return to inventory atomically.
//   ConfirmSeats returns the platform fee via UPI; refundAmount records
//   the full fee paid (the app moves no money).
export async function decideUpiPayment(booking, decision, user, isAdmin) {
  if (!user?.id || !booking?.id || isAdmin !== true) {
    throw new Error("BOOKING_OWNER_MISMATCH");
  }
  if (decision !== "CONFIRM" && decision !== "REJECT") {
    throw new Error("INVALID_DECISION");
  }

  const bookingId = String(booking.id);
  const bookingRef = doc(db, "bookings", bookingId);
  const mapRef = doc(db, SEAT_MAP_COLLECTION, booking.tripId);
  const keys = seatClaimKeys(booking.seats, booking.originSeq, booking.destSeq);

  await runTransaction(db, async (tx) => {
    const bookingSnap = await tx.get(bookingRef);
    const mapSnap = await tx.get(mapRef);

    if (!bookingSnap.exists()) {
      throw new Error("BOOKING_NOT_FOUND");
    }
    if (bookingSnap.data().status !== "PENDING_VERIFICATION") {
      throw new Error("BOOKING_NOT_PENDING");
    }

    if (decision === "CONFIRM") {
      tx.update(bookingRef, {
        status: "CONFIRMED",
        paymentStatus: "ADVANCE_PAID",
        updatedAt: serverTimestamp(),
      });
      return;
    }

    // REJECT: cancel + release this booking's seat claims.
    const claims = mapSnap.exists() ? mapSnap.data().claims || {} : {};
    const ownsAllClaims = keys.every((key) => claims[key] === bookingId);
    tx.update(bookingRef, {
      status: "CANCELLED",
      refundAmount: booking.advancePaid,
      updatedAt: serverTimestamp(),
    });
    if (ownsAllClaims) {
      const release = {
        lastBookingId: bookingId,
        updatedAt: serverTimestamp(),
      };
      keys.forEach((key) => {
        release[`claims.${key}`] = deleteField();
      });
      tx.update(mapRef, release);
    }
  });

  rememberSynced("bookings", {
    ...booking,
    status: decision === "CONFIRM" ? "CONFIRMED" : "CANCELLED",
    paymentStatus:
      decision === "CONFIRM" ? "ADVANCE_PAID" : booking.paymentStatus,
    ...(decision === "REJECT" ? { refundAmount: booking.advancePaid } : {}),
  });
}

// Operator marks the cash advance collected for a LEGACY CASH booking
// (paid at boarding). Only the trip's operator may do this (see rules).
// A direct write (not the state write-through): the new state is remembered
// so the write-through does not echo-write it back.
export async function markCashCollected(booking, user) {
  if (!user?.id || !booking?.id || booking.operatorId !== user.id) {
    throw new Error("BOOKING_OWNER_MISMATCH");
  }
  await updateDoc(doc(db, "bookings", String(booking.id)), {
    cashCollected: true,
    updatedAt: serverTimestamp(),
  });
  rememberSynced("bookings", { ...booking, cashCollected: true });
}

// QR boarding check-in (Phase 5, 12 Dec 2026): the operator scans the
// passenger's ticket QR and the booking is marked checked-in. Only the
// trip's operator may do this (see firestore.rules). The transaction
// refuses an already-checked-in or non-CONFIRMED booking, so two phones
// scanning the same ticket cannot double-check-in the passenger.
// A direct write (not the state write-through): the new state is remembered
// so the write-through does not echo-write it back.
export async function markCheckedIn(booking, user) {
  if (!user?.id || !booking?.id || booking.operatorId !== user.id) {
    throw new Error("BOOKING_OWNER_MISMATCH");
  }
  const bookingRef = doc(db, "bookings", String(booking.id));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(bookingRef);
    if (!snap.exists()) {
      throw new Error("BOOKING_NOT_FOUND");
    }
    if (snap.data().status !== "CONFIRMED") {
      throw new Error("BOOKING_NOT_CONFIRMED");
    }
    if (snap.data().checkedIn === true) {
      throw new Error("ALREADY_CHECKED_IN");
    }
    tx.update(bookingRef, {
      checkedIn: true,
      checkedInAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
  rememberSynced("bookings", {
    ...booking,
    checkedIn: true,
    checkedInAt: new Date().toISOString(),
  });
}

// Private vehicle document records (document URLs + RC owner / permit
// numbers). Admin sees all; an operator sees only their own. Passengers and
// guests never subscribe — rules deny them.
export function subscribeVehicleDocuments(user, onData, onError) {
  if (!user?.id) return () => {};
  let source = collection(db, "vehicleDocuments");
  if (user.role !== "ADMIN") {
    source = query(source, where("operatorId", "==", user.id));
  }
  return onSnapshot(
    source,
    (snapshot) => {
      const map = {};
      snapshot.docs.forEach((entry) => {
        map[entry.id] = { ...entry.data(), id: entry.id };
      });
      onData(map);
    },
    onError
  );
}

// ADMIN ONE-OFF: moves RC owner / permit numbers out of the publicly readable
// vehicles/{id} documents into vehicleDocuments/{id}. Run once from the admin
// session after deploying the new rules; it is not called anywhere by default.
export async function moveLegacyVehicleSecrets(user) {
  if (user?.role !== "ADMIN") {
    throw new Error("Only an administrator can run this.");
  }

  const snapshot = await getDocs(collection(db, "vehicles"));
  let moved = 0;

  for (const entry of snapshot.docs) {
    const data = entry.data();
    const secrets = pick(data, VEHICLE_PRIVATE_FIELDS);
    // Legacy vehicles/{id} docs may still carry document download URLs in
    // the documents map — publicly extractable. Move them private and
    // leave only statuses behind.
    const { statuses, urls } = splitVehicleDocuments(data.documents);
    const hasUrls = Object.keys(urls).length > 0;
    if (!Object.keys(secrets).length && !hasUrls) continue;

    const batch = writeBatch(db);
    batch.set(
      doc(db, "vehicleDocuments", entry.id),
      {
        ...secrets,
        ...(hasUrls ? { documentUrls: urls } : {}),
        operatorId: data.operatorId || "",
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    const removal = { documents: statuses };
    VEHICLE_PRIVATE_FIELDS.forEach((field) => {
      if (field in data) removal[field] = deleteField();
    });
    batch.update(entry.ref, removal);
    await batch.commit();
    moved++;
  }

  return { moved };
}

// ---------------------------------------------------------------------------
// v2.5: Trip ratings. tripRatings/{bookingId} — ONE rating per booking, created
// by the passenger after the operator has ended the trip (trip COMPLETED).
// Never updated or deleted (see firestore.rules v2.5).
// ---------------------------------------------------------------------------
export const TRIP_RATING_COLLECTION = "tripRatings";
export const TRIP_RATING_MAX_COMMENT = 300;

// Live ratings visible to this user: a passenger sees their own, an operator
// sees ratings of their own trips, an admin sees all. The queries are filtered
// to match the read rule, so a non-admin never issues an unfiltered list.
export function subscribeTripRatings(user, onData, onError) {
  if (!user?.id) return () => {};

  let source = collection(db, TRIP_RATING_COLLECTION);
  if (user.role !== "ADMIN") {
    source = query(
      source,
      where(user.role === "OPERATOR" ? "operatorId" : "passengerId", "==", user.id)
    );
  }

  return onSnapshot(
    source,
    (snapshot) => {
      onData(snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id })));
    },
    onError
  );
}

// Writes the rating for one booking. The rules enforce: own booking, trip
// COMPLETED, stars 1-5, feltSafe optional boolean, one rating per booking
// (no update).
// CLIENT-SIDE checks (cannot be expressed in rules, so enforced here):
//  - the booking is CONFIRMED (re-read from the server, not trusted from state)
//  - a friendly "already rated" check before writing
// Throws RATING_NOT_ALLOWED, RATING_STARS_INVALID, RATING_FELTSAFE_INVALID,
// RATING_TRIP_NOT_COMPLETED, RATING_BOOKING_INVALID, RATING_ALREADY_EXISTS, or
// the Firestore error.
export async function submitTripRating(booking, stars, feltSafe, user) {
  if (
    !user?.id ||
    user.role === "OPERATOR" ||
    !booking?.id ||
    booking.passengerId !== user.id
  ) {
    throw new Error("RATING_NOT_ALLOWED");
  }
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
    throw new Error("RATING_STARS_INVALID");
  }
  if (feltSafe !== null && feltSafe !== undefined && typeof feltSafe !== "boolean") {
    throw new Error("RATING_FELTSAFE_INVALID");
  }

  const bookingId = String(booking.id);
  const ratingRef = doc(db, TRIP_RATING_COLLECTION, bookingId);

  // Authoritative booking + trip, read fresh from Firestore.
  const bookingSnap = await getDoc(doc(db, "bookings", bookingId));
  if (!bookingSnap.exists()) throw new Error("RATING_BOOKING_INVALID");
  const liveBooking = bookingSnap.data();
  if (liveBooking.passengerId !== user.id || liveBooking.status !== "CONFIRMED") {
    throw new Error("RATING_BOOKING_INVALID");
  }
  const tripSnap = await getDoc(doc(db, "trips", String(liveBooking.tripId)));
  if (!tripSnap.exists() || tripSnap.data().status !== "COMPLETED") {
    throw new Error("RATING_TRIP_NOT_COMPLETED");
  }

  // Friendly duplicate check. A missing own rating can answer permission-denied
  // (the read rule needs an existing document), which means "not rated yet".
  try {
    const existing = await getDoc(ratingRef);
    if (existing.exists()) throw new Error("RATING_ALREADY_EXISTS");
  } catch (error) {
    if (error?.message === "RATING_ALREADY_EXISTS") throw error;
    if (error?.code !== "permission-denied") throw error;
  }

  const payload = {
    id: bookingId,
    tripId: String(liveBooking.tripId),
    bookingId,
    passengerId: user.id,
    operatorId: String(liveBooking.operatorId || ""),
    stars,
    ...(feltSafe === true || feltSafe === false ? { feltSafe } : {}),
    createdAt: serverTimestamp(),
  };

  await setDoc(ratingRef, payload);
  return { ...payload, createdAt: new Date().toISOString() };
}
