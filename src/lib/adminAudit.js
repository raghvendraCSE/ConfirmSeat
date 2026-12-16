import {
  addDoc,
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "./firebase.js";

// Permanent admin audit trail (17 Dec 2026, admin batch 3).
// Entries live in adminAuditLog/{autoId}: admin-only read, append-only
// create by a verified admin (actorId must be the caller), no update or
// delete in the Firestore rules. The old trail was React state only, so a
// refresh wiped who approved what.
export const ADMIN_AUDIT_ACTIONS = [
  "OPERATOR_APPROVED",
  "OPERATOR_REJECTED",
  "OPERATOR_SUSPENDED",
  "OPERATOR_UNSUSPENDED",
  "VEHICLE_APPROVED",
  "VEHICLE_REJECTED",
  "VEHICLE_REVOKED",
  "DRIVER_APPROVED",
  "DRIVER_REJECTED",
  "SOS_STATUS_UPDATED",
  "SUPPORT_TICKET_UPDATED",
  "FREE_PUBLISHING_ON",
  "FREE_PUBLISHING_OFF",
  "TRIAL_RESET",
  "TRIP_HIDDEN",
  "TRIP_RESTORED",
  "TRIP_CANCELLED_BY_ADMIN",
  "BOOKING_CANCELLED_BY_ADMIN",
  "PASSENGER_BLOCKED",
  "PASSENGER_UNBLOCKED",
];

// Fire-and-forget from the caller's point of view: the admin action itself
// has already been saved, so a failed audit write must not roll it back or
// show a false failure. It is logged to the console for diagnosis.
export async function logAdminAction({ actorId, action, targetType, targetId, message }) {
  if (!actorId || !action) return;
  try {
    await addDoc(collection(db, "adminAuditLog"), {
      actorId,
      actorRole: "ADMIN",
      action,
      targetType: String(targetType || ""),
      targetId: String(targetId || ""),
      message: String(message || "").slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.error("Admin audit log write failed:", error);
  }
}

export function subscribeAdminAuditLog(onData, onError) {
  const source = query(
    collection(db, "adminAuditLog"),
    orderBy("createdAt", "desc"),
    limit(100),
  );
  return onSnapshot(
    source,
    (snap) =>
      onData(
        snap.docs.map((entry) => {
          const data = entry.data() || {};
          const at = data.createdAt;
          const date =
            typeof at?.toDate === "function" ? at.toDate() : at ? new Date(at) : null;
          return {
            id: entry.id,
            action: data.action || "",
            targetType: data.targetType || "",
            targetId: data.targetId || "",
            message: data.message || "",
            role: data.actorRole || "ADMIN",
            time:
              date && !Number.isNaN(date.getTime())
                ? date.toLocaleString("en-IN")
                : "",
          };
        }),
      ),
    onError,
  );
}
