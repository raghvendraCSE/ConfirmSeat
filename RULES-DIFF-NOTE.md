# Firestore rules: Claude's file vs the live merged rules

Date: 2026-12-10. Files compared:
- `firestore.rules.claude` — Claude's 324-line rules (in this work copy; NOT deployed)
- `firestore.rules` — this copy's 104-line repo rules (unchanged)
- `../ConfirmSeat_Merged/firestore.rules` — the 382-line merged rules **currently live**

## Verdict

**Do NOT deploy Claude's file as a wholesale replacement for the live merged
rules.** It is much stronger where the audit aimed (bookings, seat claims,
vehicle privacy, operator activation), but it LOSES several protections the
merged live rules have. The right move is a merge: Claude's rules as the base
for bookings / seatMaps / seatLocks / vehicleDocuments / operatorStatus, with
the items in "What would be lost" ported back from the merged rules first.
No rules deploy has been done from this work copy.

## Claude vs the copy's 104-line rules (what Claude adds)

- `operatorIsActive()` + `isPaymentId()` helpers.
- `operatorStatus/{operatorId}` match: create/update only by the approved
  operator themself, `activeUntil` within 24h (+5 min grace), Razorpay
  payment id (`pay_…`) required.
- `vehicleDocuments/{vehicleId}` match: RC owner / permit numbers live here,
  readable only by the owning operator and admins.
- `seatMaps/{tripId}` + `seatLocks/{tripId}` matches for the new claim/hold
  model (per-trip docs, not per-lock docs).
- Bookings: strict create allowlist (`BOOKING_CREATE_FIELDS`, must match
  `lib/cloudData.js`), `advancePaid == 20 * seats`, `balanceDue ==
  totalFare - advancePaid`, `paymentMode == 'RAZORPAY'` + payment id,
  trip must be SCHEDULED with matching operator/vehicle, operator must be
  active, seat-map claims (first + last key + count) must exist.
- Vehicles: create requires `status == 'PENDING'`, `id == vehicleId`, and no
  private fields; update can never change `status`, `documents`,
  `approvedCapacity` or private fields.
- Trips: operators may only update trips they already own.

## What would be LOST if Claude's file replaced the live merged rules

1. **Trip update restrictions (biggest loss).** Merged allows exactly two
   transitions, nothing else: SCHEDULED → IN_PROGRESS (only `status` +
   `startedAt`) and IN_PROGRESS → COMPLETED (only `status` + `completedAt`),
   and only by a verified user who owns the trip; `delete: if false`.
   Claude allows an operator to update ANY field of their own trip (fare,
   date, status jumps such as SCHEDULED → COMPLETED directly), has no
   `id == tripId` / field allowlist / SCHEDULED requirement on create, and
   lets operators DELETE their own trips. The end-trip-before-arrival hole
   gets wider at the rules layer, not narrower.
2. **Email-verification gating (`verifiedUser()`).** Merged requires
   `request.auth.token.email_verified == true` for: users read, operator
   applications, bookings read/create/update, support tickets, SOS incidents,
   and trip updates. Claude requires only `signedIn()` everywhere — unverified
   accounts would gain access the live rules currently deny.
3. **Legacy-import allowances (`legacyImportedAt` / `legacyImportedBy`).**
   Merged allows them on users / trips / vehicles / bookings /
   supportTickets / sosIncidents (11 + 5 mentions). Claude's file has one
   `legacyImportedAt` mention (users key allowlist only). A user signing in
   from a fresh browser would have their local trips / vehicles / bookings
   import denied. The new client degrades gracefully (skips them, keeps the
   browser recovery copy) but the data would not migrate.
4. **`users/{uid}` paths.** Merged allows the activation mirror
   (`activeUntil` + `updatedAt` inside the 24h recharge bound via
   `validRecharge()`), `businessName` changes, and admin-only role setting
   (`role` in PASSENGER/OPERATOR/ADMIN, and clients can NEVER write `role`).
   Claude's users allowlist has none of `activeUntil`, `businessName` or
   `role`: the activation mirror to `users/{uid}` would be denied (best-effort
   in the client, so non-blocking), and admins would have no client path to
   set a role at all. (Clients still cannot write `role` under Claude's file —
   it is simply absent from the allowlist — so that specific protection is
   preserved implicitly, not explicitly.)
5. **Old seat-lock model.** Merged has `seatLocks/{lockId}` (per-lock docs).
   Claude has no match for it, so existing lock documents become
   inaccessible (catch-all deny). The new client no longer uses that model,
   but in-flight holds from the old client would die with the rules change.
6. **Field allowlists on trip/vehicle create.** Merged requires
   `id == tripId` / `id == vehicleId` and strict key lists on create; Claude's
   trips create has neither.

## What Claude ADDS vs the live merged rules (keep these)

- Booking create: payment proof (`paymentMode == 'RAZORPAY'` + `pay_…` id),
  trip SCHEDULED + operator/vehicle match, operator-must-be-active gate,
  seat-map claim check. Merged `validBookingCreate()` checks the allowlist,
  `advancePaid == 20 * groupSize` and the balance math, but has no payment
  proof, no trip-status check, no operator-active check and no seat claims.
  (Still open in both: `totalFare` is not checked against the trip's fare —
  a passenger can set `totalFare == advancePaid` and owe ₹0 balance.)
- `seatMaps` + new `seatLocks/{tripId}` model with claim/hold rules.
- `vehicleDocuments` split — RC/permit numbers leave publicly readable
  `vehicles/{id}` (merged allows them in the vehicle allowlist).
- `operatorStatus` now requires a Razorpay payment id (merged requires only
  the 24h bound; note the id is still client-supplied, not server-verified).

## Interaction with the client code in this work copy

- The new client's `createBookingWithSeats` / `createRemoteSeatLock` write
  whole maps with `set(..., { merge: true })`, which REPLACES the
  `claims` / `holds` map instead of adding one entry (Firestore merge is
  shallow). Under Claude's rules the write is then DENIED (the rules check
  the diff only adds the caller's keys), so a second booking / hold on the
  same trip would fail outright instead of silently wiping the first one.
  Either way the client must be fixed to dot-notation updates
  (`claims.<key>`, `holds.<uid>`) before these rules go live — see the
  parent agent's report. `cancelBookingWithSeats` already uses dot-notation
  and is correct.
- `releaseRemoteSeatLock` uses a nested `deleteField()` under merge; whether
  that deletes only the caller's key or wipes the map is not verified — needs
  a check before relying on it.
