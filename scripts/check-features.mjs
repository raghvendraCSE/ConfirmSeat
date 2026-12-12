// Feature guard: fails the build if a shipped ConfirmSeat feature
// disappears from src/ — e.g. when someone pushes an old copy of
// App.jsx and silently overwrites a teammate's work (this happened
// on 2026-12-12 with "Delete my account" twice and the Google
// sign-in button once).
//
// Wired into `npm run build`, so CI, PR previews AND the
// merge-to-main live deploy all stop before a broken build ships.
// The live site keeps serving the previous good build instead.
//
// When a feature is intentionally removed or renamed, update this
// list in the same PR — that is the point: removal becomes a
// deliberate, reviewed change instead of a silent overwrite.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const SRC = new URL("../src", import.meta.url).pathname;

const REQUIRED = [
  // Auth: phone OTP is the primary sign-in, Google + email secondary.
  "Continue with Google",
  "handleGoogleSignIn",
  "Continue with phone OTP",
  // Phone linking: signup step + profile link, so phone sign-in
  // opens the same account instead of creating a duplicate.
  "Link your phone number",
  "Link phone number",
  // Account deletion (also how duplicate phone accounts are removed).
  "Delete my account",
  // Passenger Login gate: only passengers via Passenger Login.
  "This is an operator account. Choose Operator Login to sign in.",
  // Header/footer branding.
  "confirmseats-logo.svg",
];

function collect(dir) {
  let text = "";
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) text += collect(path);
    else if (/\.(jsx?|tsx?)$/.test(name)) text += readFileSync(path, "utf8");
  }
  return text;
}

const source = collect(SRC);
const missing = REQUIRED.filter((needle) => !source.includes(needle));

if (missing.length > 0) {
  console.error(
    "\n✗ Feature guard: these shipped features are missing from src/:\n" +
      missing.map((m) => `  - ${m}`).join("\n") +
      "\n\nThis usually means an old copy of App.jsx overwrote newer work." +
      "\nPull the latest main, reapply your change on top of it, and push again." +
      "\nIf you removed a feature on purpose, update scripts/check-features.mjs in the same PR.\n"
  );
  process.exit(1);
}

console.log(`✓ Feature guard: all ${REQUIRED.length} shipped features present.`);
