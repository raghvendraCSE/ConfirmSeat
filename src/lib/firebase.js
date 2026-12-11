import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
} from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getFunctions } from "firebase/functions";
import { getDatabase } from "firebase/database";
import { getStorage } from "firebase/storage";


const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyBGAcOcwWITNDOFhMuWewyhiDfRQcSN2M8",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "confirmseat-e39a8.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "confirmseat-e39a8",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "confirmseat-e39a8.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "310297372257",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:310297372257:web:caaed3d3146b58a9faac20",
  ...((import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || "G-NX9RL5JL2Y")
    ? { measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || "G-NX9RL5JL2Y" }
    : {}),
};

const requiredKeys = ["apiKey", "authDomain", "projectId", "appId"];
const missingKeys = requiredKeys.filter((key) => !firebaseConfig[key]);

if (missingKeys.length) {
  throw new Error(
    `Missing Firebase environment variables: ${missingKeys.join(", ")}`
  );
}

export const firebaseApp = getApps().length
  ? getApp()
  : initializeApp(firebaseConfig);

export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);
// Firebase Storage (12 Dec 2026) — profile photos + operator documents.
// Bucket confirmseat-e39a8.firebasestorage.app, rules in storage.rules.
export const storage = getStorage(firebaseApp);
// Cloud Functions (asia-south1) — callable functions only. No API keys live
// in this client; the RC verification keys now live in the Cloudflare Worker
// (cloudflare-worker/worker.js), not in Functions env/secrets.
export const functions = getFunctions(firebaseApp, "asia-south1");
export const rtdb = getDatabase(
  firebaseApp,
  "https://confirmseat-e39a8-default-rtdb.asia-southeast1.firebasedatabase.app"
);



// Keep Firebase sign-in persistent in this browser.
export const authReady = setPersistence(auth, browserLocalPersistence);

export default firebaseApp;