// ConfirmSeats — family live-trip share button (13 Dec 2026).
//
// Creates a share record for the trip (tripShares/{tripId}) and copies a
// link anyone can open WITHOUT signing in: the Track Bus view for that
// trip, with the live position readable while sharing is on (see
// firestore.rules — the livePositions read is allowed only while a
// non-expired tripShares doc exists for the trip, and the share expires
// at the end of the trip day). Stopping sharing deletes the record, and
// the position stops being publicly readable at once.
//
// Props: { trip, user, t, showToast }. Only rendered for a CONFIRMED
// booking on a SCHEDULED / IN_PROGRESS trip.
import React, { useEffect, useState } from "react";
import {
  buildShareLink,
  createTripShare,
  deleteTripShare,
  getTripShare,
} from "../lib/notifications.js";

export default function ShareTripButton({ trip, user, t, showToast }) {
  const [shared, setShared] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    if (!trip?.id) return undefined;
    getTripShare(trip.id)
      .then((share) => {
        if (active) setShared(Boolean(share));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [trip?.id]);

  if (!trip || !user) return null;

  const copyLink = async (link) => {
    try {
      await navigator.clipboard.writeText(link);
      showToast(t("shareTrip.copied"), "success");
    } catch {
      // Clipboard blocked (older browsers): show the link so the user can
      // copy it by hand instead of failing silently.
      window.prompt("Copy your live trip link:", link);
    }
  };

  const handleShare = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await createTripShare(trip, user);
      setShared(true);
      await copyLink(buildShareLink(trip.id));
    } catch (error) {
      console.error("Could not share live trip:", error);
      showToast(t("shareTrip.error"), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    await copyLink(buildShareLink(trip.id));
  };

  const handleStop = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await deleteTripShare(trip.id);
      setShared(false);
      showToast(t("shareTrip.stopped"), "info");
    } catch (error) {
      console.error("Could not stop live sharing:", error);
      showToast(t("shareTrip.error"), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {!shared ? (
          <button
            type="button"
            onClick={handleShare}
            disabled={busy}
            className="rounded-xl bg-[#008CFF] hover:bg-[#0072E6] text-white font-bold px-3 py-2 flex items-center gap-2 disabled:opacity-60"
          >
            <i className="fa-solid fa-share-nodes"></i>
            <span>{t("shareTrip.share")}</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={handleCopy}
              className="rounded-xl bg-[#008CFF] hover:bg-[#0072E6] text-white font-bold px-3 py-2 flex items-center gap-2"
            >
              <i className="fa-solid fa-link"></i>
              <span>{t("shareTrip.copy")}</span>
            </button>
            <button
              type="button"
              onClick={handleStop}
              disabled={busy}
              className="rounded-xl bg-white border border-sky-300 text-sky-900 font-bold px-3 py-2 disabled:opacity-60"
            >
              {t("shareTrip.stop")}
            </button>
          </>
        )}
      </div>
      <p className="flex items-start gap-1.5">
        <i className="fa-solid fa-circle-info mt-0.5"></i>
        <span>{t("shareTrip.note")}</span>
      </p>
    </div>
  );
}
