import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from "firebase/firestore";

import { updateProfile } from "firebase/auth";
import { auth, authReady, db } from "./firebase.js";

const CLOUD_NAME = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "uxhkydwn";
const UPLOAD_PRESET = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || "confirmseat_profile";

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

// Save profile details and the persistent Cloudinary photo URL.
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

// Upload the image to Cloudinary, not to local browser storage.
export async function uploadProfilePhoto(file, uid) {
  await authReady;

  if (!uid || auth.currentUser?.uid !== uid) {
    throw new Error("Please sign in again before uploading.");
  }

  if (!CLOUD_NAME || !UPLOAD_PRESET) {
    throw new Error(
      "Check VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET in your .env file."
    );
  }

  if (!file || !file.type.startsWith("image/")) {
    throw new Error("Please select a valid image.");
  }

  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Choose an image smaller than 5 MB.");
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", UPLOAD_PRESET);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`,
    {
      method: "POST",
      body: formData,
    }
  );

  const result = await response.json();

  if (!response.ok || !result.secure_url) {
    throw new Error(
      result.error?.message || "Photo upload failed."
    );
  }

  return result.secure_url;
}
