# Deploy

Merging to `main` auto-deploys ConfirmSeats live via GitHub Actions to Firebase Hosting. Preview channels are for pull request previews only. Never deploy live manually.

If auto-deploy fails, check the GitHub Actions log first; a stale `FIREBASE_SERVICE_ACCOUNT_CONFIRMSEAT` secret is fixed by the repository owner generating a new Firebase service account key and updating the secret in GitHub (never via chat).

After updating the secret, merge a small pull request to retrigger the live deploy and verify the live site.
