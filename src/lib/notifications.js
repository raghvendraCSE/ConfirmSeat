// ConfirmSeats — passenger notifications + family live-trip sharing
// (13 Dec 2026).
//
// PUSH (free): Firebase Cloud Messaging. Sending costs nothing
// (no-cost product on both Firebase plans); the app already runs on
// Firebase, so there is no new bill. The passenger opts in once; the
// token is stored on their own fcmTokens doc and the Cloud Function
// (src/functions/notifications.js) sends to it when a trip changes.
//
// ONE service worker (public/sw.js, scope /) handles BOTH the offline
// cache and background push. Two workers at the same scope evict each
// other — only one can be active — so the old separate
// firebase-messaging-sw.js could never work reliably alongside the
// app-shell worker and was retired (13 Dec 2026).
//
// The Web Push (VAPID) key comes from the Firebase console (Cloud
// Messaging → Web Push certificates) as VITE_FIREBASE_VAPID_KEY, with
// a built-in fallback key (PR #51) when the env var is empty, so
// enableTripAlerts() no longer fails for a missing key.
//
// WHATSAPP (paid, ~₹0.115/message + GST at Meta India rates): handled
// server-side only, in src/functions/notifications.js, using the Meta
// WhatsApp Cloud API with secrets. This file has no WhatsApp code.
//
// FAMILY SHARE: tripShares/{tripId} — a passenger shares their trip so
// family can open the Track Bus view without signing in. The share
// expires at the end of the trip day; the livePositions read rule only
// allows the public read while a non-expired share exists.
import { getMessaging, getToken, onMessage } from "firebase/messaging";
import {
  Timestamp,
  arrayUnion,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { db, firebaseApp } from "./firebase.js";

const SHARE_TTL_AFTER_TRIP_DAY_MS = 24 * 60 * 60 * 1000;

// App-shell service worker (offline cache + background push,
// public/sw.js). Registered once at startup from main.jsx; safe to
// call twice. The single registration (scope /) replaces any older
// separate firebase-messaging-sw.js registration on next visit,
// because both shared the same scope.
export function registerAppServiceWorker() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return Promise.resolve(null);
  }
  return navigator.serviceWorker.register("/sw.js").catch((error) => {
    console.warn("Service worker registration failed:", error);
    return null;
  });
}

// Where can this browser receive push alerts? iOS web push needs
// iOS 16.4+ AND the app installed via "Add to Home Screen"; inside
// WhatsApp/Instagram webviews push cannot work at all. Returns one
// of: supported | ios-install-needed | ios-too-old | in-app-browser |
// unsupported. Pure function of the user agent + standalone state.
export function getPushSupport() {
  const fallback = { status: "unsupported", isIOS: false, isInstalled: false };
  if (typeof window === "undefined" || !window.navigator) return fallback;
  const ua = window.navigator.userAgent || "";
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (ua.includes("Macintosh") && (window.navigator.maxTouchPoints || 0) > 1);
  const isInstalled =
    (typeof window.matchMedia === "function" &&
      window.matchMedia("(display-mode: standalone)").matches) ||
    window.navigator.standalone === true;
  const base = { isIOS, isInstalled };
  // In-app webviews (WhatsApp, Instagram, Facebook) cannot do push,
  // and cannot install the PWA either — say so first.
  if (/Instagram|FBAN|FBAV|WhatsApp|Line\/|Twitter|Snapchat|TikTok/.test(ua)) {
    return { ...base, status: "in-app-browser" };
  }
  if (isIOS) {
    const match = ua.match(/OS (\d+)_(\d+)/);
    const major = match ? parseInt(match[1], 10) : 0;
    const minor = match ? parseInt(match[2], 10) : 0;
    if (major < 16 || (major === 16 && minor < 4)) {
      return { ...base, status: "ios-too-old" };
    }
  }
  if (!("serviceWorker" in navigator) || !("Notification" in window)) {
    return { ...base, status: "unsupported" };
  }
  if (isIOS && !isInstalled) {
    return { ...base, status: "ios-install-needed" };
  }
  return { ...base, status: "supported" };
}

function vapidKey() {
  const key =
    import.meta.env.VITE_FIREBASE_VAPID_KEY ||
    "BD4LgDb4X1aJyqXyju9KPd9_V4A9q7r46rpZAO35M1bbcC0k8X4tfixu_fm7RfMk4Y0u63egTVNTBc2Tztlw8qY";
  return typeof key === "string" ? key.trim() : "";
}

// Turn on push alerts for one passenger. Resolves with the FCM token.
// Throws VAPID_KEY_MISSING when no Web Push key is available, or a
// plain Error when permission is denied / unsupported. Throws
// IOS_INSTALL_NEEDED on iPhone when the app is not on the Home Screen
// yet — iOS web push cannot work from Safari alone.
export async function enableTripAlerts(user) {
  if (!user?.id) throw new Error("A signed-in user is required.");
  if (typeof window === "undefined" || !("Notification" in window)) {
    throw new Error("Notifications are not supported by this browser.");
  }
  if (!("serviceWorker" in navigator)) {
    throw new Error("Service workers are not supported by this browser.");
  }
  const support = getPushSupport();
  if (support.status === "ios-install-needed") {
    const error = new Error(
      "On iPhone, add ConfirmSeats to your Home Screen first, then turn alerts on.",
    );
    error.code = "IOS_INSTALL_NEEDED";
    throw error;
  }
  if (support.status === "in-app-browser") {
    throw new Error(
      "Alerts can't be turned on inside WhatsApp or Instagram. Open confirmseats.in in Safari or Chrome.",
    );
  }
  const key = vapidKey();
  if (!key) {
    const error = new Error(
      "Web Push (VAPID) key is not configured. Add VITE_FIREBASE_VAPID_KEY from the Firebase console.",
    );
    error.code = "VAPID_KEY_MISSING";
    throw error;
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("Notification permission was not granted.");
  }
  const messaging = getMessaging(firebaseApp);
  // Single service worker (public/sw.js, scope /): it handles both the
  // offline cache and background push. getRegistration() returns the
  // registration for this page — the same one main.jsx registers at
  // startup — so enabling alerts can no longer evict the cache worker.
  const registration =
    (await navigator.serviceWorker.getRegistration()) ||
    (await navigator.serviceWorker.register("/sw.js"));
  const token = await getToken(messaging, {
    vapidKey: key,
    serviceWorkerRegistration: registration,
  });
  if (!token) throw new Error("Could not get a push token.");
  await setDoc(
    doc(db, "fcmTokens", String(user.id)),
    {
      tokens: arrayUnion(token),
      platform: "web",
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
  return token;
}

// Foreground messages (app open): returns an unsubscribe function.
export function listenForegroundAlerts(handler) {
  if (typeof window === "undefined" || typeof handler !== "function") {
    return () => {};
  }
  try {
    return onMessage(getMessaging(firebaseApp), (payload) => {
      handler(payload);
    });
  } catch (error) {
    console.warn("Foreground alerts listener failed:", error);
    return () => {};
  }
}

// --- Family live-trip sharing ------------------------------------------------

export function buildShareLink(tripId) {
  return `${window.location.origin}/?track=${encodeURIComponent(
    String(tripId),
  )}&share=1`;
}

export async function getTripShare(tripId) {
  if (!tripId) return null;
  const snap = await getDoc(doc(db, "tripShares", String(tripId)));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

function randomShareId() {
  if (
    typeof window !== "undefined" &&
    window.crypto?.getRandomValues
  ) {
    const bytes = new Uint8Array(15);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return `share-${Date.now().toString(36)}-${Math.floor(
    Math.random() * 1e9,
  ).toString(36)}`;
}

// Share this trip with family. The share expires at the end of the trip
// day (trip date 23:59 IST + 24h); without a date it lasts 24h.
export async function createTripShare(trip, user) {
  if (!trip?.id || !user?.id) {
    throw new Error("A trip and a signed-in user are required.");
  }
  let expiryMs = Date.now() + SHARE_TTL_AFTER_TRIP_DAY_MS;
  if (trip.date && /^\d{4}-\d{2}-\d{2}$/.test(trip.date)) {
    const endOfTripDay = new Date(`${trip.date}T23:59:59+05:30`).getTime();
    if (Number.isFinite(endOfTripDay)) {
      expiryMs = endOfTripDay + SHARE_TTL_AFTER_TRIP_DAY_MS;
    }
  }
  const share = {
    tripId: String(trip.id),
    shareId: randomShareId(),
    createdBy: String(user.id),
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromDate(new Date(expiryMs)),
  };
  await setDoc(doc(db, "tripShares", String(trip.id)), share);
  return share;
}

export async function deleteTripShare(tripId) {
  if (!tripId) return;
  await deleteDoc(doc(db, "tripShares", String(tripId)));
}
