# ConfirmSeat — React + Vite refactor

This project refactors the supplied standalone HTML into a Vite React application. The existing screen flows and UI markup are retained in `src/App.jsx`; shared styles, Firebase initialization, booking calculations, operator validation, seed data, and admin UI helpers are split into modules.

## Requirements
- Node.js 18+ (Node.js 20+ recommended)
- npm

## Run locally
```bash
npm install
npm run dev
```
Open the local URL printed by Vite.

## Production build
```bash
npm run build
npm run preview
```

## Project structure
- `src/App.jsx` — existing application screens and shared state
- `src/styles.css` — custom CSS extracted from the HTML
- `src/lib/firebase.js` — Firebase initialization
- `src/data/seedData.js` — route stops, demo vehicles/trips/bookings, operator form constants
- `src/features/booking/bookingLogic.js` — fares, segment overlap, occupied seats, self-tests
- `src/features/operator/operatorLogic.js` — Aadhaar checksum and operator/vehicle input validation helpers
- `src/features/admin/adminAccess.js` — UI-level admin email helper
- `src/components/AppFooter.jsx` — reusable application footer component
- `src/main.jsx` — React entry point

## Firebase setup
The existing Firebase client configuration is retained as defaults to make the migration easy. You can override it using `.env` values based on `.env.example`. Enable Email/Password under Firebase Console → Authentication → Sign-in method, and add your development/production domains under Authentication → Settings → Authorized domains.

Firebase client config is not a server secret. Never put service-account credentials in frontend code. Restrict API keys where applicable and use Firebase Security Rules / trusted backend authorization before using real passenger data.

## Important limitations retained from the original prototype
- Trips, vehicles, bookings, profile metadata, support tickets, SOS incidents, and user metadata still use browser `localStorage`; they do **not** sync across devices yet.
- Firebase Authentication is converted to the modular SDK, but Firestore is not added in this refactor.
- The profile photo handler still stores a compressed data URL locally. Cloudinary upload is not implemented in this refactor.
- Operator OTP is demo-only (`123456`); Aadhaar format/checksum validation is not identity verification. Do not collect or store Aadhaar numbers or documents in production without a compliant verification provider and secure handling.
- Admin UI checks based on email are not secure authorization. Enforce admin/operator roles using trusted server logic and Firebase Security Rules / custom claims.
- Seat locks are currently client-side only. Real booking requires backend-enforced atomic transactions to prevent double booking.

This refactor focuses on organizing the current project and preserving its current prototype behavior; it does not turn the prototype into a production booking backend.


## Phase A — Firestore operator applications (new)

New operator applications are written to `operatorApplications/{firebaseAuthUid}`. The admin dashboard subscribes to this collection and approval/rejection is saved to Firestore. Operator login checks this shared application status, so approval can work across browsers.

### Required one-time Firebase setup

1. In Firebase Console → Firestore Database → Rules, publish the contents of `firestore.rules`.
2. Sign in with the intended administrator account at least once, then open Firebase Console → Authentication → Users and copy that account's UID.
3. In Firestore Data, create a document in the `admins` collection whose document ID is exactly that UID, with field `enabled` (boolean) set to `true`. Create this record manually as the trusted project owner; client-side code is deliberately not allowed to create admin records.
4. Keep the intended admin email in `src/data/seedData.js` aligned with the admin account. The email check controls which UI is displayed; Firestore rules use the `admins/{uid}` record to authorize access to application data.
5. Test operator signup and admin review with non-production test accounts first.

### Current scope and remaining phases

Phase A covers shared operator application submission, admin review, and status lookup. Legacy local-only applications may still need to be resubmitted because they were never stored in Firestore. Trips, vehicles, bookings, support tickets, and SOS incidents are still local prototype data. Seat locks remain client-side, and the payment screen is a simulation. Do not use this build for real bookings or payments until Phases B–E, security review, and staging tests are complete.


## Phase B — Cross-device profile photos

Profile photos are uploaded to Cloudinary and the resulting HTTPS URL is saved in `users/{firebaseAuthUid}` in Firestore as `photoURL`. On login, the app loads the Firestore profile and restores the photo URL. The loader also recognizes the legacy `profilePhoto` field for existing records.

Before testing, create a local `.env` file from `.env.example` and set the real Firebase and Cloudinary values. In Cloudinary, use an **unsigned upload preset** configured for image uploads; never put an API secret in frontend environment variables. Restart Vite after changing `.env`. Publish the updated `firestore.rules` from this project if you need compatibility with older profile documents containing `uid`, `email`, or `profilePhoto`.

### Profile-photo verification
1. Sign in with a test account.
2. Upload a small image (under 5 MB). Wait for the success message.
3. In Firestore, open `users/{the same Firebase Auth UID}` and verify `photoURL` contains an HTTPS Cloudinary URL.
4. Log out and log back in; verify the photo returns.
5. Sign in with the same account on another browser/device; verify the same photo appears.
6. Test changing the photo and saving profile name/phone.

If upload fails, inspect the browser Console for a Cloudinary preset error or Firestore `permission-denied`. Do not store image data URLs or Cloudinary API secrets in Firestore/frontend code.
