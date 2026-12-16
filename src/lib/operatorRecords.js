// Operator staff + expenses live in Firestore (userSettings/{uid}, owner-only
// rules), not localStorage — they must survive device/browser changes.
// Legacy localStorage lists are migrated once on first read.
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "./firebase.js";

async function load(uid) {
  const ref = doc(db, "userSettings", uid);
  const snap = await getDoc(ref);
  const data = snap.exists() ? snap.data() : {};
  let staff = Array.isArray(data.operatorStaff) ? data.operatorStaff : null;
  let expenses = Array.isArray(data.operatorExpenses)
    ? data.operatorExpenses
    : null;
  if (staff === null || expenses === null) {
    const legacy = (key) => {
      try {
        return JSON.parse(localStorage.getItem(key) || "[]");
      } catch {
        return [];
      }
    };
    staff = staff ?? legacy(`cs-staff-${uid}`);
    expenses = expenses ?? legacy(`cs-expenses-${uid}`);
    await setDoc(ref, { operatorStaff: staff, operatorExpenses: expenses }, { merge: true });
  }
  return { staff, expenses };
}

export async function getOperatorStaff(uid) {
  return (await load(uid)).staff;
}
export async function getOperatorExpenses(uid) {
  return (await load(uid)).expenses;
}
// Driver approval lives ONLY in driverApplications (admin-written).
// Strip any approval-shaped fields from staff entries so an operator can
// never self-approve a driver by writing their own staff list.
export function sanitizeStaffEntry(entry) {
  const clean = { ...(entry || {}) };
  delete clean.identityApproved;
  delete clean.approved;
  delete clean.status;
  return clean;
}

export async function addOperatorStaff(uid, entry) {
  const { staff } = await load(uid);
  const next = [...staff.map(sanitizeStaffEntry), sanitizeStaffEntry(entry)];
  await setDoc(doc(db, "userSettings", uid), { operatorStaff: next }, { merge: true });
  return next;
}
export async function addOperatorExpense(uid, entry) {
  const { expenses } = await load(uid);
  const next = [...expenses, entry];
  await setDoc(doc(db, "userSettings", uid), { operatorExpenses: next }, { merge: true });
  return next;
}
