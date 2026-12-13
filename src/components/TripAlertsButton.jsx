// ConfirmSeats — trip alerts opt-in button (13 Dec 2026).
//
// One tap turns on push alerts for this passenger (delays, cancellations,
// driver updates) via Firebase Cloud Messaging — free, no per-message
// charge. The FCM token is stored on the passenger's own fcmTokens doc
// (see firestore.rules); the Cloud Function src/functions/notifications.js
// sends to those tokens when a trip changes.
//
// The Web Push (VAPID) key comes from VITE_FIREBASE_VAPID_KEY with a
// built-in fallback (PR #51), so a missing key no longer blocks this.
//
// iPhone: web push needs iOS 16.4+ AND the app installed via "Add to
// Home Screen". When the app is opened in Safari (not installed), this
// button shows the install steps instead of a dead enable button, and
// inside WhatsApp/Instagram webviews it says plainly that alerts
// cannot work there. All of that comes from getPushSupport() in
// src/lib/notifications.js — the button never guesses.
//
// Props: { user, t, showToast }.
import React, { useState } from "react";
import { enableTripAlerts, getPushSupport } from "../lib/notifications.js";

export default function TripAlertsButton({ user, t, showToast }) {
  const [state, setState] = useState("idle"); // idle | enabling | enabled | error | nokey
  const [support, setSupport] = useState(() => getPushSupport());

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
      } else if (error?.code === "IOS_INSTALL_NEEDED") {
        setSupport({ ...getPushSupport(), status: "ios-install-needed" });
        setState("idle");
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

  // iPhone, opened in Safari but not on the Home Screen yet: push
  // cannot work here. Show the install steps instead of a button
  // that would only error.
  if (support.status === "ios-install-needed") {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 space-y-2">
        <div className="flex items-center gap-2 font-bold">
          <i className="fa-solid fa-mobile-screen text-amber-600"></i>
          <span>{t("alerts.iosInstallTitle")}</span>
        </div>
        <ol className="list-decimal ml-5 space-y-1 text-amber-800">
          <li>{t("alerts.iosInstallStep1")}</li>
          <li>{t("alerts.iosInstallStep2")}</li>
          <li>{t("alerts.iosInstallStep3")}</li>
        </ol>
        <p className="text-amber-800">{t("alerts.iosInstallNote")}</p>
        <button
          type="button"
          onClick={() => setSupport(getPushSupport())}
          className="rounded-xl bg-brand-navy hover:bg-slate-800 text-white font-bold px-3 py-2"
        >
          {t("alerts.iosRecheck")}
        </button>
      </div>
    );
  }

  // Push cannot work in this browser at all: say so plainly instead
  // of showing a button that only errors.
  if (
    support.status === "ios-too-old" ||
    support.status === "in-app-browser" ||
    support.status === "unsupported"
  ) {
    const messageKey =
      support.status === "ios-too-old"
        ? "alerts.iosTooOld"
        : support.status === "in-app-browser"
          ? "alerts.inAppBrowser"
          : "alerts.unsupported";
    return (
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-700 flex items-center gap-2">
        <i className="fa-solid fa-bell-slash text-slate-400"></i>
        <span>{t(messageKey)}</span>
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
