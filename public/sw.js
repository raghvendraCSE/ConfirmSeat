/* ConfirmSeats service worker — app-shell cache + background push.
   ONE worker for scope / handles both jobs. Two workers at the same
   scope evict each other (only one can be active), so a separate
   firebase-messaging-sw.js could never work reliably alongside this
   one — alerts with the app closed broke, or the offline cache did.

   Same-origin static assets: cache-first (works offline).
   Everything else (Firebase Auth/Firestore, Google APIs, CDNs):
   network only — never served from cache, so login and bookings
   can never break on a stale cached response. */

/* --- Firebase Cloud Messaging: background trip alerts ---------------
   The importScripts calls are wrapped in try/catch ON PURPOSE: if the
   Firebase CDN is unreachable, background push is skipped and the
   offline cache below keeps working exactly as before. A CDN failure
   can never break the app shell.
   Firebase web config: same public keys as src/lib/firebase.js —
   update both if the Firebase project changes. */
let fcmMessaging = null;
try {
  importScripts(
    "https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js",
  );
  importScripts(
    "https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js",
  );
  firebase.initializeApp({
    apiKey: "AIzaSyBGAcOcwWITNDOFhMuWewyhiDfRQcSN2M8",
    authDomain: "confirmseat-e39a8.firebaseapp.com",
    projectId: "confirmseat-e39a8",
    storageBucket: "confirmseat-e39a8.firebasestorage.app",
    messagingSenderId: "310297372257",
    appId: "1:310297372257:web:caaed3d3146b58a9faac20",
    measurementId: "G-NX9RL5JL2Y",
  });
  fcmMessaging = firebase.messaging();
} catch (error) {
  // Background push unavailable — the offline cache below still works.
}

if (fcmMessaging) {
  fcmMessaging.onBackgroundMessage((payload) => {
    const title = payload.notification?.title || "ConfirmSeats";
    const body = payload.notification?.body || "Trip update";
    self.registration.showNotification(title, {
      body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: payload.data || {},
    });
  });

  self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    event.waitUntil(clients.openWindow("/"));
  });
}

const CACHE = 'confirmseat-shell-v1';
const SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Only same-origin requests are cached. Firebase / Google / CDN
  // traffic goes straight to the network untouched.
  if (url.origin !== self.location.origin) return;

  // Navigations: network first, fall back to cached shell offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('/index.html', copy));
          return res;
        })
        .catch(() => caches.match('/index.html')),
    );
    return;
  }

  // Static same-origin assets: cache first, refresh in background.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(request, copy));
        }
        return res;
      });
      return cached || network;
    }),
  );
});
