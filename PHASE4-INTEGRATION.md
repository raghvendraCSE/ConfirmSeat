# Phase 4 integration notes — Phone OTP + cancellation/reschedule

New files (already written, standalone, NOT wired in yet):
- `src/lib/phoneAuth.js`
- `src/components/PhoneLogin.jsx`
- `src/components/RescheduleFlow.jsx`
- `src/components/RefundPolicy.jsx`

Do the wiring AFTER the Phase 5 agent lands (it is editing App.jsx,
firestore.rules, tests/rules.test.js, tracking.js, TrackBus.jsx right now).
Do NOT deploy rules or hosting until the wiring + preview check pass.

## 0. The one thing that will break phone login if missed

App.jsx enforces verified EMAIL in three places. A phone user has no email,
so `emailVerified` is always false for them and the app will sign them out
again right after a successful OTP login. All three spots must treat a
phone-auth user as verified:

1. **Auth-state listener, ~line 1251** — search for
   `// Never restore an unverified Firebase account as signed in.` Change the
   guard to skip the sign-out when the user signed in by phone, e.g.:
   `const isPhoneUser = (firebaseUser.providerData || []).some(p => p.providerId === 'phone') || !!firebaseUser.phoneNumber;`
   and only force AUTH + signOut when `!firebaseUser.emailVerified && !isPhoneUser`.
2. **Email login handler, ~line 1977** (`handleAuthSubmit`, after
   `await credential.user.reload()`) — email-only path, leave as-is. Phone
   login does NOT go through `handleAuthSubmit`.
3. **Operator callable guards, ~lines 3246 / 3492** — operator-only, leave as-is.
   Operator signup stays email-based (see §4).

Also: a phone user's `currentUser` will have empty email/fullName until the
profile is completed. That is fine — the checkout passenger-details form
already collects name/phone/email per booking (`buildBookingBase`, ~line 2766),
so a phone user can book by filling those in at checkout. Do NOT invent an
email for them.

## (a) Mount PhoneLogin — AUTH view

- Anchor: `src/App.jsx`, `{currentView === "AUTH" && (` (~line 4891), inside the
  `authMode === "login"` block (the email form, ~line 5229, just above the
  “Forgot password?” button at ~line 5244).
- Add a local boolean state, e.g. `const [phoneLoginOpen, setPhoneLoginOpen] = useState(false);`
  Do NOT add a new `authMode` value — `handleAuthSubmit` branches on
  `authMode === "signup"` vs login, and a new value would break it.
- When `phoneLoginOpen` is false, show a divider + button under the email
  form: “Continue with phone OTP”. When true, render:
  `<PhoneLogin onSuccess={handlePhoneLoginSuccess} onUseEmail={() => setPhoneLoginOpen(false)} />`
- `handlePhoneLoginSuccess(credential)` (new, small): hide the phone form,
  then let the fixed auth-state listener (§0) restore the session — or, if the
  listener is slow, set the user/role the same way the email-login success
  path does (~line 1990 onwards: admin check, `migrateLegacyBrowserData`,
  profile load). Reuse that code; do not duplicate the role logic.
- PhoneLogin renders its own invisible reCAPTCHA container
  (`#phone-login-recaptcha`); it must stay mounted while the OTP step is open.

## (b) Mount RescheduleFlow — My Bookings

- Anchor: `src/App.jsx`, the Cancel button at ~line 7513
  (`onClick={() => handleCancelBooking(bkg.id)}`, label
  `t("bookings.cancel")`). Add a “Reschedule” button next to it, shown only
  for `CONFIRMED` / `PENDING_VERIFICATION` bookings.
- On click, open RescheduleFlow (modal or inline section) with:
  `booking={bkg} currentUser={currentUser} trips={trips}`
  `availableSeats` / `takenSeats` from the existing seat-map state if
  available (else omit — the component defaults to seats 1–16 and fails
  closed with SEAT_ALREADY_BOOKED at confirmation).
- `onCheckout(newTrip, seats, meta)`: run the EXISTING checkout for that trip
  (select trip + seats, go to checkout). Pass `meta.rescheduledFrom` through
  so the booking created by checkout can carry it once §4's optional step is
  done. `onDone`: refresh bookings, show the result (component already shows
  a success state).
- `onCancel`: close the flow. Nothing is cancelled until Confirm is pressed.

## (c) Link RefundPolicy

- Footer: `src/components/AppFooter.jsx` (~line 15, next to the “Safety
  Policy” button that navigates to POLICIES). Two options — pick one:
  (1) add a footer button that opens RefundPolicy as a view, or
  (2) add it as a tab in the POLICIES view (`currentView === "POLICIES"`,
  ~line 10049; LegalDocs tabs live there). Option (2) keeps all legal pages
  in one place; it needs a new `legalTab` value and a render branch.
- My Bookings cancel flow: `handleCancelBooking` (~line 2973) cancels
  immediately on click today — there is no confirm dialog. When wiring, add a
  small confirm step showing the refund amount + a “Read refund policy” link
  that opens RefundPolicy, before calling `cancelBookingWithSeats`. Do not
  change the refund formula itself.

## (d) firestore.rules additions (LOCAL edit, deploy with the batch)

Apply AFTER Phase 5's rules edits land, on top of them — do not overwrite
their `livePositions` / check-in changes.

1. **Phone users are verified users.** `verifiedUser()` currently requires
   `email_verified == true`, which a phone user can never satisfy. Widen it
   (find `function verifiedUser()`):
   ```js
   function verifiedUser() {
     return signedIn()
       && (request.auth.token.email_verified == true
         || request.auth.token.firebase.sign_in_provider == 'phone');
   }
   ```
   This also unlocks `isOwner()` (users profile create/update) and booking
   create/read for phone users. Operator signup stays email-only because
   `operatorApplications` create requires
   `request.resource.data.email == request.auth.token.email` — a phone user
   has no token email, so that check still fails for them. Intended.
2. **Reschedule link on the old booking.** In the passenger-cancel branch of
   `match /bookings/{bookingId}` (the `allow update` whose affectedKeys are
   `['status', 'refundAmount', 'cancelledAt', 'updatedAt']`, ~line 706), add
   `'rescheduledTo'` to that list and add a type guard alongside the
   `refundAmount` guard:
   ```js
   && (!('rescheduledTo' in request.resource.data)
     || request.resource.data.rescheduledTo is string)
   ```
   Without this, RescheduleFlow's best-effort `rescheduledTo` write is
   rejected — harmless (the reschedule itself does not depend on it).
3. **Optional — `rescheduledFrom` on the NEW booking.** Only if the link on
   the new booking is wanted: add `'rescheduledFrom'` to `bookingFields()`
   AND to `BOOKING_CREATE_FIELDS` in `src/lib/cloudData.js` AND make
   `buildBookingBase` always send `rescheduledFrom: ""`. This is all-or-
   nothing because `validNewBooking` uses `hasAll(bookingFields())` — a
   missing field fails EVERY new booking. If skipped, the field is silently
   dropped by `createBookingWithSeats()`'s `pick()` and the reschedule still
   works via the `rescheduledTo` link in (2).
4. **Tests:** extend `tests/rules.test.js` (after Phase 5's tests land):
   phone user can create a users profile + a valid booking; phone user cannot
   create an operator application; passenger cancel with `rescheduledTo`
   succeeds; cancel with any other extra field still fails.

## (e) Firebase console step (code cannot do this)

1. Firebase console → Authentication → Sign-in method → **Phone** → Enable.
   Until this is on, every OTP attempt fails `auth/operation-not-allowed`
   and PhoneLogin shows “Phone sign-in is not enabled yet.”
2. Same page → **Phone numbers for testing**: add a test number (e.g.
   +91 98765 43210 with a fixed code) for preview testing without spending SMS.
3. Authentication → Settings → Authorized domains: confirm `confirmseats.in`
   and `confirmseat-e39a8.web.app` are listed (they already are for email
   login — verify, do not assume). Phone Auth's invisible reCAPTCHA will not
   work on a domain that is not listed.
4. No API key or secret is involved. Never paste any key for this.

## (f) What real-money refund still waits on

- **Phase 1 deploy + Razorpay keys.** Cancelling today only RECORDS
  `refundAmount` on the booking (`cancelBookingWithSeats`); no money moves.
  Cash = ₹0 (nothing paid), UPI-manual = the operator returns the advance
  via UPI by hand, online = recorded, server refund after Phase 1 deploys.
  The Phase 1 scaffold (`src/functions/payments.js`, `refundCancelledBooking`
  trigger) exists but is not deployed. It needs: Blaze (ON — verified),
  Razorpay Key ID from Raghvendra, Key Secret via
  `firebase functions:secrets:set` (never in chat/files). Test keys first.
- RefundPolicy.jsx already says this in its “How the refund reaches you”
  section so passengers are not misled.

## Decisions needed from Raghvendra / the user (marked TO CONFIRM)

1. **Processing fee: ₹10 per booking or ₹10 per seat?** LegalDocs says “a ₹10
   processing fee”; the app code keeps ₹10 × seats. Flagged in RefundPolicy
   §1 and in RescheduleFlow's refund math (which follows the code).
2. **UPI-manual refund timeline:** how fast must the operator return the
   advance (e.g. within 24 hours)? No timeline exists today.
3. **Reschedule fee / fare-difference refund:** is there a fee, and is a
   lower new fare refunded or only adjusted against the balance due?
4. **Operator-cancelled trip auto-refund:** until Phase 1 deploys, who pays
   it out manually — operator or support/admin?
