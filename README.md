# ConfirmSeat — Premium React + Firebase

## Run locally
Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
```

## Firebase project
This project is configured for Firebase project `confirmseat-e39a8`. Firebase web configuration is public client configuration and is embedded as defaults in `src/lib/firebase.js`; it can be overridden with `.env` values. Cloudinary defaults are configured in `src/lib/profile.js`.

Enable Email/Password in Firebase Authentication. Add your local and production domains under Authentication → Settings → Authorized domains.

## Deploy Firestore rules and Hosting
From this folder (the one containing `package.json` and `firebase.json`):

```bash
npm install -g firebase-tools
firebase login
firebase use confirmseat-e39a8
firebase deploy --only firestore:rules,hosting
```

For a production build only:

```bash
npm run build
```

Firebase Hosting serves `dist/` and rewrites app routes to `index.html`.

## Cloud data and legacy import
After a verified Firebase user signs in, the app imports eligible legacy records from the current browser's localStorage into Firestore. It preserves localStorage as a backup and uses a per-user migration marker. Existing Firestore documents are not overwritten during the one-time import.

Cloud collections:
- `users/{uid}` — user profile (profile photos remain in Cloudinary; URL is in Firestore)
- `admins/{uid}` — trusted admin authorization; create/manage manually in Firebase Console
- `operatorApplications/{uid}` — operator onboarding and approval
- `trips/{tripId}` and `vehicles/{vehicleId}` — shared operator inventory
- `bookings/{bookingId}` — passenger booking records
- `supportTickets/{ticketId}` — support requests
- `sosIncidents/{incidentId}` — SOS reports

Legacy data migration reads the browser where a user signs in. An admin can import all records available in that browser; a passenger imports only their own bookings/tickets/SOS reports. An operator imports only trips/vehicles whose `operatorId` matches their Firebase UID. Repeat on each browser that contains legacy local data. Do not clear browser storage until the cloud records have been checked.

## Firestore Security Rules
The included `firestore.rules` file:
- reserves admin documents for manual Firebase Console management;
- lets users read/write only their own profile;
- limits operator application review to trusted admins;
- restricts bookings, tickets and SOS records by owner/admin;
- allows approved operators to manage their own trips/vehicles.

Publish the rules before testing. The first admin must be bootstrapped manually in Firestore at `admins/{Firebase Auth UID}` with `enabled: true`.

## Important limitations — not production-ready for live paid bookings
This migration adds shared Firestore storage and legacy import for profiles, trips, vehicles, bookings, support tickets and SOS incidents. Browser localStorage is retained as a backup/cache.

The existing seat-lock flow is still client-side and is not an atomic Firestore reservation. The payment flow remains a simulation. Before accepting real bookings/payments, implement server-enforced transactional seat inventory/locks, payment gateway verification/webhooks, cancellation/refund handling, and security-rule/emulator tests. Audit logs and some UI-only preferences also remain browser-local. Review vehicle/document fields before exposing the vehicle collection to all signed-in users.

Firebase client API keys and Cloudinary unsigned upload preset are public browser configuration, not secrets. Never place service-account credentials or Cloudinary API secrets in frontend files.
