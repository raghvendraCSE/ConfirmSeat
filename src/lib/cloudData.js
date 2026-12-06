import {
  collection, doc, getDoc, onSnapshot, setDoc, serverTimestamp, query, where,
} from "firebase/firestore";
import { db } from "./firebase.js";

const COLLECTIONS = ["bookings", "supportTickets", "sosIncidents", "trips", "vehicles"];

export function subscribeCloudCollection(name, onData, onError, user) {
  let source = collection(db, name);
  if (user?.role !== "ADMIN") {
    const ownerField = name === "bookings"
      ? (user?.role === "OPERATOR" ? "operatorId" : "passengerId")
      : name === "supportTickets" || name === "sosIncidents" ? "userId"
      : name === "users" ? "__none__" : null;
    if (ownerField) source = query(source, where(ownerField, "==", user.id));
  }
  return onSnapshot(source, (snapshot) => {
    onData(snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id })));
  }, onError);
}

export async function migrateLegacyBrowserData(user) {
  if (!user?.id) return { imported: 0, skipped: 0 };
  const marker = `confirmseat_cloud_migration_v2_${user.id}`;
  if (localStorage.getItem(marker) === "complete") return { imported: 0, skipped: 0, alreadyDone: true };

  const isAdmin = user.role === "ADMIN";
  const sources = [
    ["bookings", "confirmseat_bookings", (item) => isAdmin || item.passengerId === user.id],
    ["supportTickets", "confirmseat_support_tickets", (item) => isAdmin || item.userId === user.id],
    ["sosIncidents", "confirmseat_sos_incidents", (item) => isAdmin || item.userId === user.id],
    ["trips", "confirmseat_operator_trips", (item) => isAdmin || (user.role === "OPERATOR" && item.operatorId === user.id)],
    ["vehicles", "confirmseat_operator_vehicles", (item) => isAdmin || (user.role === "OPERATOR" && item.operatorId === user.id)],
  ];

  let imported = 0;
  let skipped = 0;
  for (const [collectionName, storageKey, allowed] of sources) {
    let records = [];
    try { records = JSON.parse(localStorage.getItem(storageKey) || "[]"); } catch { records = []; }
    for (const item of records) {
      if (!item?.id || !allowed(item)) continue;
      const ref = doc(db, collectionName, String(item.id));
      // Import only when the cloud record does not already exist.
      const existing = await getDoc(ref);
      const exists = existing.exists();
      if (exists) { skipped++; continue; }
      await setDoc(ref, { ...item, legacyImportedAt: serverTimestamp(), legacyImportedBy: user.id });
      imported++;
    }
  }

  let settings = {};
  try { settings = JSON.parse(localStorage.getItem("confirmseat_settings") || "{}"); } catch { settings = {}; }
  if (settings && Object.keys(settings).length) {
    await setDoc(doc(db, "userSettings", user.id), {
      ...settings, uid: user.id, legacyImportedAt: serverTimestamp(),
    }, { merge: true });
  }

  const localUsers = (() => {
    try { return JSON.parse(localStorage.getItem("confirmseat_users") || "[]"); }
    catch { return []; }
  })();
  const own = localUsers.find((item) => item.id === user.id);
  if (own) {
    await setDoc(doc(db, "users", user.id), {
      fullName: own.fullName || user.fullName || "",
      email: user.email || own.email || "",
      phone: own.phone || user.phone || "",
      role: user.role,
      legacyImportedAt: serverTimestamp(),
    }, { merge: true });
  }
  localStorage.setItem(marker, "complete");
  return { imported, skipped };
}

export async function saveCloudRecords(name, records, user) {
  if (!user?.id || !Array.isArray(records)) return;
  const isAdmin = user.role === "ADMIN";
  const ownerField = name === "bookings" ? "passengerId" :
    name === "supportTickets" || name === "sosIncidents" ? "userId" : null;
  for (const item of records) {
    if (!item?.id) continue;
    if (!isAdmin && ownerField && item[ownerField] !== user.id) continue;
    if (!isAdmin && !ownerField && (user.role !== "OPERATOR" || item.operatorId !== user.id)) continue;
    const payload = { ...item };
    delete payload.id;
    await setDoc(doc(db, name, String(item.id)), payload, { merge: true });
  }
}
