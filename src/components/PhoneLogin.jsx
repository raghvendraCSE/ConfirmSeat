// ConfirmSeats — Phone OTP login UI (Phase 4, Dec 2026).
//
// Standalone component: it only talks to src/lib/phoneAuth.js and reports
// the signed-in user upward. It does NOT touch App.jsx state directly.
// Mount it in the AUTH view next to the email login (see
// PHASE4-INTEGRATION.md for the exact anchor).
//
// Props:
//   onSuccess(userCredential) — called after OTP verify + profile check.
//   onUseEmail()              — "Use email instead" link.
//   initialPhone?             — optional prefilled 10-digit number.
//
// Flow: phone number (+91) -> "Send OTP" -> 6-digit code -> "Verify".
// Resend has a 30s cooldown. The invisible reCAPTCHA container must be
// present in the DOM, so it is rendered here (empty div).

import { useEffect, useRef, useState } from "react";
import {
  PHONE_AUTH_CONTAINER_ID,
  clearRecaptcha,
  ensurePhoneUserProfile,
  friendlyPhoneAuthError,
  isPhoneSessionExpired,
  normalizePhoneNumber,
  startPhoneLink,
  startPhoneLogin,
  verifyOtp,
} from "../lib/phoneAuth.js";

const RESEND_COOLDOWN_SECONDS = 30;

export default function PhoneLogin({ onSuccess, onUseEmail, onNoAccount, initialPhone = "", linkMode = false, L = (s) => s }) {
  const [step, setStep] = useState("phone"); // "phone" | "otp" | "done"
  const [phone, setPhone] = useState(initialPhone);
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [profileNote, setProfileNote] = useState("");
  const confirmationRef = useRef(null);
  const timerRef = useRef(null);
  // After any failed send/verify the cached reCAPTCHA verifier is spent;
  // the next send must build a fresh one or it keeps failing.
  const verifierSpentRef = useRef(false);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      clearRecaptcha();
    };
  }, []);

  const startCooldown = () => {
    setCooldown(RESEND_COOLDOWN_SECONDS);
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setCooldown((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  // Paste can bring "+91 98765 43210", "091-98765-43210" or spaces and
  // dashes. Keep the LAST 10 digits: slicing the FIRST 10 of
  // "919876543210" would send the OTP to 9198765432 — a wrong number.
  const normalizePastedPhone = (value) => {
    const digits = String(value || "").replace(/\D/g, "");
    return digits.length > 10 ? digits.slice(-10) : digits;
  };

  // An OTP paste can bring a whole SMS ("123456 is your code…"). Keep
  // the last 6 digits so a number written before the code cannot push
  // the real code out.
  const normalizePastedOtp = (value) => {
    const digits = String(value || "").replace(/\D/g, "");
    return digits.length > 6 ? digits.slice(-6) : digits;
  };

  const handleSendOtp = async (event) => {
    event?.preventDefault();
    setError("");
    if (!normalizePhoneNumber(phone)) {
      setError("Enter a valid 10-digit mobile number.");
      return;
    }
    setBusy(true);
    try {
      // Login only: unregistered number goes to Sign up BEFORE any OTP
      // is sent (15 Dec 2026). If the check itself fails, fall through
      // to the old flow (post-OTP check still protects).
      if (!linkMode && onNoAccount) {
        try {
          const { httpsCallable } = await import("firebase/functions");
          const { functions } = await import("../lib/firebase.js");
          const digits = String(phone).replace(/\D/g, "").slice(-10);
          const res = await httpsCallable(functions, "checkPhoneRegistered")({ phone: digits });
          if (res.data?.registered === false) {
            onNoAccount(digits);
            return;
          }
        } catch { /* check unavailable: continue with OTP */ }
      }
      if (verifierSpentRef.current) {
        clearRecaptcha();
        verifierSpentRef.current = false;
      }
      confirmationRef.current = linkMode ? await startPhoneLink(phone) : await startPhoneLogin(phone);
      setStep("otp");
      setOtp("");
      startCooldown();
    } catch (err) {
      console.error("Could not send OTP:", err);
      setError(friendlyPhoneAuthError(err));
      clearRecaptcha();
      verifierSpentRef.current = true;
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (event) => {
    event?.preventDefault();
    setError("");
    setBusy(true);
    try {
      const credential = await verifyOtp(confirmationRef.current, otp);
      const profile = await ensurePhoneUserProfile(credential.user);
      if (!profile.alreadyExisted && !profile.profileCreated) {
        // Login succeeded; only the profile write failed (rules not yet
        // updated for phone users). The app should prompt for name/email.
        setProfileNote(
          "Signed in. Please complete your name and email in your profile before booking.",
        );
      }
      setStep("done");
      onSuccess?.(credential);
    } catch (err) {
      console.error("OTP verification failed:", err);
      setError(friendlyPhoneAuthError(err));
      verifierSpentRef.current = true;
      if (isPhoneSessionExpired(err)) {
        // Dead session: this ConfirmationResult can never succeed.
        // Drop it and unlock Resend so a fresh code can be requested
        // right away instead of retrying into the same error.
        confirmationRef.current = null;
        clearRecaptcha();
        if (timerRef.current) clearInterval(timerRef.current);
        setCooldown(0);
        setOtp("");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4" aria-live="polite">
      {/* Invisible reCAPTCHA mount point — must stay in the DOM. */}
      <div id={PHONE_AUTH_CONTAINER_ID} />

      {step === "phone" && (
        <form onSubmit={handleSendOtp} className="space-y-4">
          <div>
            <label
              htmlFor="phone-login-number"
              className="block text-xs font-bold text-slate-600 mb-1.5"
            >
              {L("Mobile number")}
            </label>
            <div className="flex rounded-xl border border-slate-300 overflow-hidden focus-within:border-brand-teal focus-within:ring-2 focus-within:ring-teal-100">
              <span className="px-3 py-3 bg-slate-50 text-sm font-bold text-slate-600 border-r border-slate-300">
                +91
              </span>
              <input
                id="phone-login-number"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder="98765 43210"
                value={phone}
                onChange={(e) =>
                  setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))
                }
                onPaste={(e) => {
                  e.preventDefault();
                  setPhone(
                    normalizePastedPhone(
                      e.clipboardData?.getData("text") || "",
                    ),
                  );
                }}
                className="flex-1 px-3 py-3 text-sm outline-none"
              />
            </div>
            <p className="text-xs text-slate-500 mt-1.5">
              {L("We will send a 6-digit code by SMS. Standard SMS charges may apply.")}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs p-3"
            >
              {L(error)}
            </div>
          )}

          <button
            type="submit"
            disabled={busy || phone.replace(/\D/g, "").length !== 10}
            className="w-full rounded-xl bg-brand-teal hover:bg-brand-tealDark disabled:opacity-60 text-white font-extrabold py-3.5 text-sm"
          >
            {busy ? L("Sending code…") : L("Send OTP")}
          </button>
        </form>
      )}

      {step === "otp" && (
        <form onSubmit={handleVerifyOtp} className="space-y-4">
          <p className="text-sm text-slate-600">
            {L("Code sent to +91 {0}.", phone.replace(/\D/g, ""))}{" "}
            <button
              type="button"
              onClick={() => {
                setStep("phone");
                setError("");
              }}
              className="font-bold text-brand-teal hover:underline"
            >
              {L("Change number")}
            </button>
          </p>

          <div>
            <label
              htmlFor="phone-login-otp"
              className="block text-xs font-bold text-slate-600 mb-1.5"
            >
              {L("6-digit code")}
            </label>
            <input
              id="phone-login-otp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              value={otp}
              onChange={(e) =>
                setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              onPaste={(e) => {
                e.preventDefault();
                setOtp(
                  normalizePastedOtp(e.clipboardData?.getData("text") || ""),
                );
              }}
              className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm tracking-[0.3em] text-center outline-none focus:border-brand-teal focus:ring-2 focus:ring-teal-100"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs p-3"
            >
              {L(error)}
            </div>
          )}

          <button
            type="submit"
            disabled={busy || otp.replace(/\D/g, "").length !== 6}
            className="w-full rounded-xl bg-brand-teal hover:bg-brand-tealDark disabled:opacity-60 text-white font-extrabold py-3.5 text-sm"
          >
            {busy ? L("Verifying…") : linkMode ? L("Verify & link phone") : L("Verify & sign in")}
          </button>

          <button
            type="button"
            onClick={handleSendOtp}
            disabled={busy || cooldown > 0}
            className="w-full text-xs font-bold text-brand-teal hover:underline disabled:opacity-60 disabled:no-underline"
          >
            {cooldown > 0 ? L("Resend code in {0}s", cooldown) : L("Resend code")}
          </button>
        </form>
      )}

      {step === "done" && profileNote && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs p-3"
        >
          {L(profileNote)}
        </div>
      )}

      {onUseEmail && (
        <button
          type="button"
          onClick={onUseEmail}
          className="w-full text-xs font-bold text-slate-500 hover:text-brand-teal"
        >
          {L("Use email instead")}
        </button>
      )}
    </div>
  );
}
