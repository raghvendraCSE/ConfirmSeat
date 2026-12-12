// ConfirmSeats — trip alerts opt-in button (13 Dec 2026).
//
// One tap turns on push alerts for this passenger (delays, cancellations,
// driver updates) via Firebase Cloud Messaging — free, no per-message
// charge. The FCM token is stored on the passenger's own fcmTokens doc
// (see firestore.rules); the Cloud Function src/functions/notifications.js
// sends to those tokens when a trip changes.
//
// The Web Push (VAPID) key must be pasted from the Firebase console
// (Cloud Messaging → Web Push certificates) into VITE_FIREBASE_VAPID_KEY
// — until then this button explains that instead of failing silently.
//
// Props: { user, t, showToast }.
import React, { useState } from "react";
import { enableTripAlerts } from "../lib/notifications.js";

export default function TripAlertsButton({ user, t, showToast }) {
  const [state, setState] = useState("idle"); // idle | enabling | enabled | error | nokey

  if (!user) return null;

  const handleEnable = async () => {
    if (state === "enabling" || state === "enabled") return;
    setState("enabling");
    try {
      await enableTripAlerts(user);
      setState("enabled");
      showToast(t("alerts.enabled"), "success");
    } catch (error) {
      console.error("Could not enable trip alerts:", error);
      if (error?.code === "VAPID_KEY_MISSING") {
        setState("nokey");
        showToast(t("alerts.needKey"), "error");
      } else {
        setState("error");
        showToast(t("alerts.error"), "error");
      }
    }
  };

  if (state === "enabled") {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 flex items-center gap-2">
        <i className="fa-solid fa-bell text-emerald-600"></i>
        <span className="font-bold">{t("alerts.enabled")}</span>
        <span className="text-emerald-800">{t("alerts.note")}</span>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-700 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleEnable}
          disabled={state === "enabling"}
          className="rounded-xl bg-brand-navy hover:bg-slate-800 text-white font-bold px-3 py-2 flex items-center gap-2 disabled:opacity-60"
        >
          <i className="fa-solid fa-bell"></i>
          <span>
            {state === "enabling" ? t("alerts.enabling") : t("alerts.enable")}
          </span>
        </button>
        <span className="text-slate-500">{t("alerts.note")}</span>
      </div>
      {state === "error" && (
        <p className="text-rose-700 font-semibold">{t("alerts.error")}</p>
      )}
      {state === "nokey" && (
        <p className="text-amber-800 font-semibold">{t("alerts.needKey")}</p>
      )}
    </div>
  );
}
