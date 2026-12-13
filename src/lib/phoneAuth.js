// ConfirmSeats — Phone OTP login helpers (Phase 4, Dec 2026).
//
// Firebase Phone Auth (signInWithPhoneNumber + invisible reCAPTCHA).
// Blaze is ON, so SMS sending is unblocked on billing. What code CANNOT do:
// the Phone provider must be enabled once in the Firebase console
// (Authentication -> Sign-in method -> Phone). Until then every call fails
// with auth/operation-not-allowed — see friendlyPhoneAuthError() below.
//
// IMPORTANT rules caveat (see PHASE4-INTEGRATION.md): firestore.rules
// currently gates almost everything on verifiedUser(), which requires
// email_verified == true. A phone user has no email, so until the rules gain
// a phone carve-out (sign_in_provider == 'phone'), the profile-creation
// step in ensurePhoneUserProfile() will fail with permission-denied and the
// user will not be able to book. ensurePhoneUserProfile() therefore reports
// { profileCreated: false } instead of throwing, so login itself still works
// and the app can show "complete your profile" instead of crashing.
//
// No OTP is ever stored, logged or sent anywhere by this file.

import {
  RecaptchaVerifier,
  linkWithPhoneNumber,
  signInWithPhoneNumber,
} from "firebase/auth";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "./firebase.js";

export const PHONE_AUTH_CONTAINER_ID = "phone-login-recaptcha";

// Accepts "9876543210", "919876543210", "+919876543210" (spaces/dashes ok).
// India (+91) is the default; anything else must already carry its "+CC".
export function normalizePhoneNumber(input) {
  const raw = String(input || "").trim();
  if (!raw) return null;
  if (raw.startsWith("+")) {
    const digits = raw.slice(1).replace(/\D/g, "");
    return digits.length >= 10 && digits.length <= 15 ? `+${digits}` : null;
  }
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10 && /^[6-9]/.test(digits)) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91") && /^[6-9]/.test(digits.slice(2))) {
    return `+${digits}`;
  }
  return null;
}

let verifier = null;

// Invisible reCAPTCHA. The container element must already be in the DOM
// (PhoneLogin.jsx renders it) before this is called.
export function ensureRecaptcha(containerId = PHONE_AUTH_CONTAINER_ID) {
  if (verifier) return verifier;
  verifier = new RecaptchaVerifier(auth, containerId, { size: "invisible" });
  return verifier;
}

export function clearRecaptcha() {
  if (!verifier) return;
  try {
    verifier.clear();
  } catch {
    // Already cleared / never rendered — nothing to do.
  }
  verifier = null;
}

// Starts the OTP flow. Returns the ConfirmationResult; keep it (in state,
// never in localStorage) and pass it to verifyOtp().
export async function startPhoneLogin(phoneInput, containerId) {
  const phoneNumber = normalizePhoneNumber(phoneInput);
  if (!phoneNumber) {
    throw new Error("PHONE_INVALID");
  }
  const appVerifier = ensureRecaptcha(containerId);
  return signInWithPhoneNumber(auth, phoneNumber, appVerifier);
}

// Links a phone number to the currently signed-in account, so phone OTP
// sign-in later opens THIS account instead of creating a new one.
export async function startPhoneLink(phoneInput, containerId) {
  const phoneNumber = normalizePhoneNumber(phoneInput);
  if (!phoneNumber) throw new Error("PHONE_INVALID");
  if (!auth.currentUser) throw new Error("auth/no-current-user");
  const appVerifier = ensureRecaptcha(containerId);
  return linkWithPhoneNumber(auth.currentUser, phoneNumber, appVerifier);
}

// Verifies the 6-digit code. Returns the UserCredential. After a successful
// sign-in the caller should run ensurePhoneUserProfile(user).
export async function verifyOtp(confirmationResult, code) {
  const clean = String(code || "").replace(/\D/g, "");
  if (clean.length !== 6) {
    throw new Error("OTP_INVALID");
  }
  if (!confirmationResult || typeof confirmationResult.confirm !== "function") {
    throw new Error("OTP_SESSION_EXPIRED");
  }
  return confirmationResult.confirm(clean);
}

// Creates a minimal users/{uid} profile for a first-time phone user.
// Only the phone number is stored — no name/email is invented. The full
// profile (name, email for tickets) is completed in the app afterwards.
// Returns { profileCreated: boolean, alreadyExisted: boolean, error?: string }.
// NOTE: under the current firestore.rules this write is rejected
// (isOwner requires email_verified). That is expected until the Phase 4
// rules update lands; the caller must not treat it as a login failure.
export async function ensurePhoneUserProfile(user) {
  if (!user?.uid) return { profileCreated: false, alreadyExisted: false };
  try {
    const ref = doc(db, "users", user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) return { profileCreated: false, alreadyExisted: true };
    await setDoc(
      ref,
      {
        phone: user.phoneNumber || "",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    return { profileCreated: true, alreadyExisted: false };
  } catch (error) {
    console.error("Phone user profile could not be created:", error);
    return {
      profileCreated: false,
      alreadyExisted: false,
      error: friendlyPhoneAuthError(error),
    };
  }
}

// True when the verification session is dead (expired / already used /
// invalidated by a resend): the old ConfirmationResult can never succeed,
// so the UI must drop it, reset the reCAPTCHA verifier and let the user
// resend instead of retrying the same code into a generic error.
export function isPhoneSessionExpired(error) {
  const code = error?.code || error?.message || "";
  return [
    "OTP_SESSION_EXPIRED",
    "auth/code-expired",
    "auth/session-expired",
    "auth/invalid-verification-id",
    "auth/missing-verification-id",
    "auth/internal-error",
  ].includes(code);
}

// User-facing messages. Firebase error codes are never shown raw.
export function friendlyPhoneAuthError(error) {
  const code = error?.code || error?.message || "";
  switch (code) {
    case "PHONE_INVALID":
      return "Enter a valid 10-digit mobile number.";
    case "OTP_INVALID":
      return "Enter the 6-digit code sent to your phone.";
    case "OTP_SESSION_EXPIRED":
      return "This code has expired. Please request a new one.";
    case "auth/invalid-phone-number":
    case "auth/missing-phone-number":
      return "Enter a valid 10-digit mobile number.";
    case "auth/invalid-verification-code":
      return "Wrong code. Please check the SMS and try again.";
    case "auth/code-expired":
    case "auth/session-expired":
    case "auth/invalid-verification-id":
    case "auth/missing-verification-id":
      return "This code has expired. Tap Resend code to get a new one.";
    case "auth/missing-verification-code":
      return "Enter the 6-digit code sent to your phone.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a while and try again.";
    case "auth/quota-exceeded":
      return "SMS limit reached for now. Please try again later.";
    case "auth/captcha-check-failed":
      return "Verification check failed. Please try again.";
    case "auth/operation-not-allowed":
      return "Phone sign-in is not enabled yet. Please use email login for now.";
    case "auth/credential-already-in-use":
    case "auth/account-exists-with-different-credential":
      // The number already belongs to another Firebase account (e.g. an
      // earlier phone-OTP sign-in created one), so it cannot be linked
      // here. Say so plainly instead of a generic failure.
      return "This phone number is already registered with another ConfirmSeats account. Skip linking, or sign in with phone OTP to use that account.";
    case "auth/provider-already-linked":
      return "A phone number is already linked to this account.";
    case "auth/requires-recent-login":
      return "For security, sign in again and then link your phone number from your profile.";
    case "auth/user-token-expired":
    case "auth/invalid-user-token":
    case "auth/user-not-found":
      return "Your session has expired. Please sign in again.";
    case "auth/user-disabled":
      return "This account is disabled. Please contact support.";
    case "auth/network-request-failed":
      return "No internet connection. Please check and try again.";
    case "auth/invalid-app-credential":
    case "auth/app-not-authorized":
      return "Phone sign-in is not set up correctly for this website. Please use email login for now.";
    case "auth/internal-error":
      return "This code has expired. Tap Resend code to get a new one.";
    default:
      return "Something went wrong. Please try again.";
  }
}
