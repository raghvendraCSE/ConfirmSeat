# ConfirmSeat Firestore migration changes

## What changed

- `src/App.jsx` no longer reads or writes application records, profiles, settings, or a hand-built login session through `localStorage`.
- Bookings, support tickets, SOS incidents, trips, vehicles, profiles, and account settings are loaded from or synchronized to Firestore.
- Firebase Authentication remains responsible for authentication/session persistence. Its internal browser persistence is not application data and must not be removed.
- `src/lib/cloudData.js` performs a per-Firebase-UID legacy import at sign-in/session restoration.
- The importer checks ownership before importing: passengers import their own bookings/tickets/SOS; operators import their own trips/vehicles; every user imports only their own profile and eligible legacy settings.
- Legacy operator applications are recovered from the matching UID's legacy user record.
- Existing cloud documents are not overwritten during import. A per-user/per-browser completion marker is written only after all attempted owned-record imports succeed. Failed records cause retry on the next sign-in.
- The old local records are intentionally retained as a recovery copy. Do not delete them until the Firestore records have been checked.
- Operator booking balance updates are now eligible for the operator's Firestore sync path.
- Shared trip/vehicle listeners are recreated when the authenticated UID changes.

## Important migration boundary

Browser `localStorage` is isolated by browser profile and device. A user's legacy data can only be imported from the browser where that legacy data exists, when that user signs in. The app cannot read data from other users' browsers. This is deliberate: an admin browser must not impersonate other users to create their bookings or support records. If old records exist only in another device/browser that is no longer accessible, a separate trusted Admin SDK migration from an exported backup is required.

## Settings safety

The old `confirmseat_settings` key was browser-global. It is imported only when the old cached `confirmseat_session.id` matches the currently authenticated Firebase UID. Otherwise it is left untouched to avoid assigning one person's preferences to another account.

## Security / deployment status

- `firestore.rules` has not been replaced or deployed by this change.
- Do not deploy until the current candidate rules pass Firestore Emulator tests for passenger A/B, operator A/B, admin, account switching, and all collection writes.
- The existing simulated ₹20 payment flow is unchanged. Its status remains a demo simulation, not evidence of real money received.
- No legacy localStorage data is automatically deleted.

## Verification performed in this package

- JavaScript syntax check for `src/lib/cloudData.js`.
- TypeScript JSX transpile/syntax check for `src/App.jsx`.
- Full Vite production build and live Firestore Emulator tests still need to be run in the project's Windows environment, where its installed dependencies and emulator are available.
