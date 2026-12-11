import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from "firebase/firestore";

import { updateProfile } from "firebase/auth";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { auth, authReady, db, storage } from "./firebase.js";

// Load the saved profile from Firestore.
export async function loadUserProfile(uid) {
  await authReady;

  if (!uid || auth.currentUser?.uid !== uid) {
    throw new Error("Please sign in to load your profile.");
  }

  const snapshot = await getDoc(doc(db, "users", uid));

  if (!snapshot.exists()) {
    return null;
  }

  const data = snapshot.data();

  return {
    ...data,
    photoURL: data.photoURL || data.profilePhoto || "",
  };
}

// Save profile details and the persistent Firebase Storage photo URL.
export async function saveUserProfile(uid, profile) {
  await authReady;

  if (!uid || auth.currentUser?.uid !== uid) {
    throw new Error("Please sign in to update your profile.");
  }

  const fullName = String(profile.fullName || "").trim();
  const phone = String(profile.phone || "").trim();
  const photoURL = String(
    profile.photoURL || profile.profilePhoto || ""
  );

  await setDoc(
    doc(db, "users", uid),
    {
      fullName,
      phone,
      photoURL,
      profilePhoto: photoURL,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  await updateProfile(auth.currentUser, {
    displayName: fullName,
    photoURL: photoURL || null,
  });

  return {
    fullName,
    phone,
    photoURL,
    profilePhoto: photoURL,
  };
}

// Upload the image to Firebase Storage (12 Dec 2026 — moved off
// Cloudinary), not to local browser storage. Returns the download URL.
export async function uploadProfilePhoto(file, uid) {
  await authReady;

  if (!uid || auth.currentUser?.uid !== uid) {
    throw new Error("Please sign in again before uploading.");
  }

  if (!file || !file.type.startsWith("image/")) {
    throw new Error("Please select a valid image.");
  }

  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Choose an image smaller than 5 MB.");
  }

  const ext =
    (String(file.name).split(".").pop() || "jpg").replace(/[^A-Za-z0-9]/g, "") ||
    "jpg";
  const path = "profile-photos/" + uid + "/" + Date.now() + "." + ext;
  const fileRef = ref(storage, path);
  await uploadBytes(fileRef, file, { contentType: file.type });

  return getDownloadURL(fileRef);
}
