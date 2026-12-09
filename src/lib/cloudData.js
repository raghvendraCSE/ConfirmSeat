
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  serverTimestamp,
  query,
  where,
} from "firebase/firestore";

import { db } from "./firebase.js";

const LEGACY_KEYS = {
  bookings: "confirmseat_bookings",
  supportTickets: "confirmseat_support_tickets",
  sosIncidents: "confirmseat_sos_incidents",
  trips: "confirmseat_operator_trips",
  vehicles: "confirmseat_operator_vehicles",
};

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
      onData(
        snapshot.docs.map((entry) => ({
          ...entry.data(),
          id: entry.id,
        }))
      );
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

        await setDoc(documentRef, payload);

        imported++;
      } catch (error) {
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
export async function saveCloudRecords(name, records, user) {
  if (!user?.id || !Array.isArray(records)) {
    return;
  }

  const isAdmin = user.role === "ADMIN";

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
        if (item.userId !== user.id) {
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

    const payload = { ...item };

    delete payload.id;

    await setDoc(
      doc(db, name, String(item.id)),
      payload,
      { merge: true }
    );
  }
}
