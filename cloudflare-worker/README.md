# ConfirmSeat RC verification — Cloudflare Worker (free, no Blaze)

This Worker replaces the `verifyVehicleRc` Cloud Function so vehicle RC
checks work WITHOUT a Firebase Blaze plan. It holds the provider API keys
as Worker secrets, verifies the caller's Firebase ID token, tries API
Sathi first and Attestr RC Check API as fallback, and caches results for
7 days in Workers KV so a repeat check for the same RC number costs
nothing.

Way2API was removed 11 Dec 2026 — its Lite database missed real vehicles
(including the live bus UP32DE4356) and masked outages as "not found".
Do not add it back. The fallback is Attestr, which returns an EXPLICIT
`commercial` boolean (v2), so Attestr results are stored with
`commercialConfidence: "explicit"`; API Sathi results stay `"inferred"`
(no explicit flag on its endpoint).

Free-tier room: Workers free allows 100,000 requests a day. KV free allows
100,000 reads and 1,000 writes a day with 1 GB stored. RC checks run a few
times a day, so usage stays far inside the free tier. No card is needed for
a free Cloudflare account.

## Deploy (dashboard, no wrangler needed)

1. Create a free account at dash.cloudflare.com (email signup, no card).
2. Open Workers & Pages, then Create, then paste the whole `worker.js`
   file as the Worker code. The live Worker is named
   `onfirmseat-rc-verify` (typo, missing "c" — do not rename it; the app
   already calls that URL).
3. Deploy. Note the Worker URL, for example
   `https://onfirmseat-rc-verify.<your-subdomain>.workers.dev`.
4. Create the cache: Storage, then KV, then Create namespace named
   `confirmseat-rc-cache`.
5. Bind it: open the Worker, then Settings, then Variables, then KV
   Namespace Bindings, then Add binding with variable name `RC_CACHE`
   and the namespace from step 4. (Optional: the check still works
   without it, it just cannot dedupe repeats.)
6. Add the secrets: in the same Variables page, Add secret for each key
   that exists.
   - `API_SATHI_KEY` — API Sathi LIVE key. Needs the API Sathi account
     plus wallet recharge first (₹500 minimum on the wallet page). Until
     the wallet is recharged the Worker answers 503 `unavailable`.
   - `ATTEST_TOKEN` — Attestr RC Check API auth token (Basic auth).
     Needs an Attestr business account with Vehicle RC Check access
     approved and demo credits granted; generate the token via Register
     App on the Attestr dashboard. Attestr can return 4039 for a
     non-whitelisted IP and the Worker has no static egress IP, so test
     after approval before relying on it.
   With only one secret set the Worker uses that provider alone; the
   other can be added later.
7. Save and deploy again after adding bindings and secrets.

## Wire the app to the Worker

1. Set `VITE_RC_WORKER_URL` to the Worker URL from step 3.
2. Rebuild the app and deploy the preview channel again.
3. In the app, open a vehicle form as an operator, enter an RC number
   and tap Verify RC. The result card appears when the Worker answers.
   The verification is also written onto the vehicle document, which
   needs the Firestore rules allowance in `firestore.rules` (v2.5:
   operator/admin `rcVerification` write, providers `apisathi` and
   `attestr`). Rules deploy needs the user's go-ahead because preview
   shares the live Firestore project.

## Test without the app

Call the Worker with a real Firebase ID token from a signed-in session:

```text
curl -X POST https://onfirmseat-rc-verify.<your-subdomain>.workers.dev/verify \
  -H "Authorization: Bearer <FIREBASE_ID_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"vehicleId": "VEH-TEST", "rcNumber": "DL3CAB1234"}'
```

A missing token answers 401 unauthenticated. A bad RC number answers
400 invalid-argument with no API call and no charge. No record answers
404 not-found. No keys set (or an empty API Sathi wallet) answers 503
`unavailable`.

## Limits

- The Worker never writes to Firestore and never returns owner PII.
- The Worker checks that the caller is signed in, but role and vehicle
  ownership are enforced by the app UI and the Firestore rules, not here.
- The Cache API is not used; the KV binding is the only cache.
- If KV is not bound, every check calls the provider and is charged.
- There is NO manual RC-marking path anymore (removed 11 Dec 2026 on
  the user's instruction). Unverified vehicles can still be added, but
  only the automatic API check can mark one commercial/personal.
