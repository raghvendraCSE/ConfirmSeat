import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, authReady, db } from './firebase.js';

const applications = collection(db, 'operatorApplications');

export async function submitOperatorApplication(uid, applicant) {
  await authReady;
  if (!uid || auth.currentUser?.uid !== uid) {
    throw new Error('Please sign in again before submitting the operator application.');
  }
  const ref = doc(db, 'operatorApplications', uid);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    const status = existing.data().status;
    if (status === 'APPROVED') throw new Error('This account already has approved operator access.');
    if (status === 'PENDING') throw new Error('An operator application for this account is already pending review.');
    throw new Error('An operator application already exists for this account. Contact the administrator if you need to reapply.');
  }
  await setDoc(ref, {
    uid,
    fullName: String(applicant.fullName || '').trim(),
    email: String(applicant.email || '').trim().toLowerCase(),
    phone: String(applicant.phone || '').trim(),
    operatorProfile: applicant.operatorProfile || {},
    status: 'PENDING',
    rejectionReason: '',
    createdAt: serverTimestamp(),
    reviewedAt: null,
  });
}

export async function getOperatorApplication(uid) {
  await authReady;
  if (!uid || auth.currentUser?.uid !== uid) {
    throw new Error('Please sign in to check operator access.');
  }
  const snapshot = await getDoc(doc(db, 'operatorApplications', uid));
  return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
}

export function subscribeOperatorApplications(onData, onError) {
  return onSnapshot(
    applications,
    (snapshot) => onData(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))),
    onError
  );
}

export async function reviewOperatorApplication(uid, approved, reason = '') {
  await authReady;
  if (!uid || !auth.currentUser) {
    throw new Error('Please sign in as an administrator to review applications.');
  }
  await updateDoc(doc(db, 'operatorApplications', uid), {
    status: approved ? 'APPROVED' : 'REJECTED',
    rejectionReason: approved ? '' : String(reason).trim(),
    reviewedAt: serverTimestamp(),
    reviewedBy: auth.currentUser.uid,
  });
}
