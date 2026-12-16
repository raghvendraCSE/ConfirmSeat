import React, { useState, useEffect, useMemo, useRef, Suspense, lazy } from "react";

import {
  loadUserProfile,
  saveUserProfile,
  uploadProfilePhoto,
} from "./lib/profile.js";

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  sendEmailVerification,
  signOut,
  deleteUser,
  updateProfile,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
} from "firebase/auth";

import { auth, db, authReady } from "./lib/firebase.js";
import {
  cancelBookingWithSeats,
  createBookingWithSeats,
  decideUpiPayment,
  isUtrAlreadyUsed,
  markCashCollected,
  migrateLegacyBrowserData,
  saveCloudRecords,
  subscribeCloudCollection,
  subscribeVehicleDocuments,
  moveLegacyVehicleSecrets,
  submitTripRating,
  subscribeTripRatings,
} from "./lib/cloudData.js";
import {
  adminCancelBooking,
  adminCancelTrip,
  adminSetTripHidden,
  setPassengerBlocked,
  submitGuestSupportTicket,
} from "./lib/adminControl.js";
import { getOperatorStaff, getOperatorExpenses, addOperatorStaff, addOperatorExpense } from "./lib/operatorRecords.js";
import { uploadOperatorDoc } from "./lib/storageUpload.js";
import {
  saveOperatorUpiId,
  subscribeOperatorStatus,
} from "./lib/operatorStatus.js";
import {
  doc,
  getDoc,
  getDocs,
  setDoc,
  collection,
  query,
  where,
  onSnapshot,
  updateDoc,
  writeBatch,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";
import {
  getOperatorApplication,
  reviewOperatorApplication,
  setOperatorSuspension,
  submitOperatorApplication,
  subscribeOperatorApplications,
} from "./lib/operatorApplications.js";

import {
  AUTHORIZED_STOPS,
  DEMO_DATE,
  INITIAL_VEHICLES,
  INITIAL_TRIPS,
  ADMIN_EMAIL,
  OP_VEHICLE_TYPES,
  OP_DL_TYPES,
  OP_DOC_LABELS,
  EMPTY_OP_FORM,
  calculateFare,
  getOccupiedSeatsForSegment,
  normalizeReg,
  isValidReg,
  formatReg,
  isFutureDate,
  tripServesSegment,
  tripHasCrossedStop,
  isValidTripRoute,
  boardingPointsFor,
  defaultBoardingPoint,
  CITY_MASTER_LIST,
  POPULAR_CITY_IDS,
  searchMasterList,
  nearestEnabledPoint,
  districtPointsFor,
  linkedOperatorVehicles,
  approvedOperatorVehicles,
  normalizeIndianMobile,
  manifestEmptyMessage,
} from "./data/index.js";

import AppFooter from "./components/AppFooter.jsx";
import LegalDocContent, { LEGAL_TABS } from "./components/LegalDocs.jsx";
import TicketQR, { UpiQr } from "./components/TicketQR.jsx";
const TrackBus = lazy(() => import("./components/TrackBus.jsx"));
const BoardingScanner = lazy(() => import("./components/BoardingScanner.jsx"));
import PhoneLogin from "./components/PhoneLogin.jsx";
const RescheduleFlow = lazy(() => import("./components/RescheduleFlow.jsx"));
const RefundPolicy = lazy(() => import("./components/RefundPolicy.jsx"));
// Passenger High-5 (13 Dec 2026): trip-status banner, driver & car card,
// family live-trip share, trip alerts opt-in.
import TripStatusBanner from "./components/TripStatusBanner.jsx";
import DriverCarCard from "./components/DriverCarCard.jsx";
import ShareTripButton from "./components/ShareTripButton.jsx";
import TripAlertsButton from "./components/TripAlertsButton.jsx";
import { SupportLiveChat, AdminLiveChatInbox } from "./components/LiveChat.jsx";
import { listenForegroundAlerts } from "./lib/notifications.js";
import {
  startLiveSharing,
  stopLiveSharing,
  setLiveSharingPassengers,
} from "./lib/liveLocation.js";
import { STRINGS, translateText } from "./lib/i18n.js";
import {
  subscribeRemoteSeatLocks,
  subscribeRemoteSeatClaims,
  createRemoteSeatLock,
  releaseRemoteSeatLock,
} from "./lib/seatLocks.js";
import {
  isRazorpayConfigured,
  openRazorpayCheckout,
} from "./lib/razorpay.js";
import {
  tripPublishFeeRupees,
  publishFeeRupees,
  isFreePublishOperator,
  hasTrialStarted,
  isTrialActive,
  trialDaysLeft,
  FREE_TRIAL_DURATION_MS,
  tripPaymentDocId,
  buildTripPaymentRecord,
} from "./lib/tripPayments.js";
import { verifyVehicleRc } from "./lib/rcVerification.js";
import { logAdminAction, subscribeAdminAuditLog } from "./lib/adminAudit.js";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import { passwordChecks, isStrongPassword, splitVehicleDocuments, reviewedDocumentStatuses, VEHICLE_DOCUMENT_KEYS } from "./lib/coreLogic.ts";
import { motion, AnimatePresence } from "framer-motion";
import { staggerContainer, staggerItem } from "./motion.jsx";
import "./styles.css";

// ---------------------------------------------------------------------------
// v2.5: Rate your trip — gold star helpers + premium rating modal.
// ---------------------------------------------------------------------------
const RATING_POPUP_VIEWS = ["HOME", "SEARCH", "SEATS", "MY_BOOKINGS", "TRACK"];


function RatingStar({ filled, size = 44, outline = false }) {
  const emptyFill = outline ? "#FFFFFF" : "#E2E8F0";
  const emptyStroke = outline ? "#475569" : "#CBD5E1";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{
        display: "block",
        filter: filled ? "drop-shadow(0 3px 5px rgba(245,179,1,0.45))" : "none",
      }}
    >
      <defs>
        <linearGradient id="csGold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFD84D" />
          <stop offset="1" stopColor="#F5A300" />
        </linearGradient>
      </defs>
      <path
        d="M12 2.5l2.94 5.96 6.58.96-4.76 4.64 1.12 6.55L12 17.5l-5.88 3.09 1.12-6.55L2.48 9.42l6.58-.96L12 2.5z"
        fill={filled ? "url(#csGold)" : emptyFill}
        stroke={filled ? "#D99200" : emptyStroke}
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StarsReadonly({ value, size = 14 }) {
  const rounded = Math.round(Number(value) || 0);
  return (
    <span
      className="inline-flex items-center gap-0.5"
      role="img"
      aria-label={`${value} / 5`}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <RatingStar key={n} filled={n <= rounded} size={size} />
      ))}
    </span>
  );
}

// Rapido-style rating card (11 Dec 2026): Paid row, driver-safety question,
// 5 gold stars, Done. No comment box. Renders whenever ratingModal is set —
// the submit path + rules verify the booking belongs to the passenger, so no
// role gate here (the old PASSENGER-only gate left the button dead for admins).
function RateTripModal({ target, onSubmit, onClose, onNeedHelp, t }) {
  const { booking, trip } = target;
  const [stars, setStars] = useState(0);
  const [hover, setHover] = useState(0);
  const [feltSafe, setFeltSafe] = useState(null); // null | true | false
  const [phase, setPhase] = useState("idle"); // idle | submitting | thanks
  const [errorKey, setErrorKey] = useState("");

  const fare = booking.totalFare ?? booking.fare ?? trip?.farePerPassenger ?? "";
  const shown = hover || stars;

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape" && phase !== "submitting") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, onClose]);

  useEffect(() => {
    if (phase !== "thanks") return undefined;
    const timer = setTimeout(onClose, 2400);
    return () => clearTimeout(timer);
  }, [phase, onClose]);

  const submit = async () => {
    if (stars < 1 || phase === "submitting") return;
    setPhase("submitting");
    setErrorKey("");
    try {
      await onSubmit(stars, feltSafe);
      setPhase("thanks");
    } catch (error) {
      const message = String(error?.message || "");
      setErrorKey(
        message.includes("RATING_ALREADY_EXISTS")
          ? "rating.errorAlready"
          : message.includes("RATING_TRIP_NOT_COMPLETED")
            ? "rating.errorNotCompleted"
            : "rating.errorGeneric",
      );
      setPhase("idle");
    }
  };

  const pill =
    "flex-1 min-h-[3rem] rounded-full border px-3 py-2.5 text-sm font-semibold transition-colors";

  return (
    <div
      className="fixed inset-0 z-[110] bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rate-trip-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && phase !== "submitting") onClose();
      }}
    >
      <motion.div
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.25 }}
        className="w-full sm:max-w-md bg-white rounded-t-[2rem] sm:rounded-[2rem] shadow-2xl max-h-[92vh] overflow-y-auto"
      >
        {/* Paid row */}
        <div className="flex items-center gap-3 px-5 pt-5 pb-4 text-base font-bold text-slate-900">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-emerald-600 text-white">
            <i className="fa-solid fa-check text-sm" aria-hidden="true" />
          </span>
          <span>
            {t("rating.paid")} {fare !== "" ? `₹${fare}` : ""}
          </span>
          <i className="fa-solid fa-chevron-right ml-1 text-sm" aria-hidden="true" />
        </div>

        {phase === "thanks" ? (
          <div className="mx-4 mb-5 flex flex-col items-center gap-3 rounded-3xl border border-slate-200 px-4 py-6 text-center">
            <StarsReadonly value={stars} size={36} />
            <p className="text-lg font-bold text-slate-900">{t("rating.thanksTitle")}</p>
            <p className="text-sm text-slate-500">{t("rating.thanksNote")}</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-2 w-full rounded-full bg-[#008CFF] hover:bg-[#0072E6] py-3.5 text-base font-bold text-white"
            >
              {t("rating.close")}
            </button>
          </div>
        ) : (
          <>
            <div className="mx-4 rounded-3xl border border-slate-200 p-4">
              {/* Driver safety question */}
              <div className="flex items-center gap-4">
                <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-blue-500 text-white">
                  <i className="fa-solid fa-user-tie text-2xl" aria-hidden="true" />
                </span>
                <p
                  id="rate-trip-title"
                  className="flex-1 text-lg font-bold leading-snug text-slate-900"
                >
                  {t("rating.safeQuestion")}
                </p>
              </div>
              <div className="mt-4 flex gap-3">
                <button
                  type="button"
                  disabled={phase === "submitting"}
                  onClick={() => setFeltSafe(true)}
                  className={`${pill} border-emerald-700 ${feltSafe === true
                      ? "bg-emerald-700 text-white"
                      : "bg-white text-emerald-800 hover:bg-emerald-50"}`}
                >
                  {t("rating.safeYes")}
                </button>
                <button
                  type="button"
                  disabled={phase === "submitting"}
                  onClick={() => setFeltSafe(false)}
                  className={`${pill} border-red-800 ${feltSafe === false
                      ? "bg-red-800 text-white"
                      : "bg-white text-red-800 hover:bg-red-50"}`}
                >
                  {t("rating.safeNo")}
                </button>
              </div>

              <div className="my-5 border-t border-dashed border-slate-300" />

              {/* Stars */}
              <div className="flex flex-col items-center gap-2">
                <p className="text-center text-lg font-bold text-slate-900">
                  {t("rating.starsTitle")}
                </p>
                <div
                  className="flex items-center justify-center gap-1"
                  role="radiogroup"
                  aria-label={t("rating.starsTitle")}
                  onMouseLeave={() => setHover(0)}
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={stars === n}
                      aria-label={`${n} — ${t(`rating.star${n}`)}`}
                      disabled={phase === "submitting"}
                      onMouseEnter={() => setHover(n)}
                      onClick={() => setStars(n)}
                      className="rounded-lg p-0.5 transition-transform active:scale-90"
                    >
                      <RatingStar filled={n <= shown} size={46} outline />
                    </button>
                  ))}
                </div>
                <div className="min-h-[1.25rem] text-center text-sm font-bold text-[#0B3D91]">
                  {shown ? (
                    t(`rating.star${shown}`)
                  ) : (
                    <span className="text-xs font-medium text-slate-400">
                      {t("rating.tapToRate")}
                    </span>
                  )}
                </div>
              </div>

              {errorKey && (
                <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
                  {t(errorKey)}
                </p>
              )}

              {/* Done */}
              <button
                type="button"
                onClick={submit}
                disabled={stars < 1 || phase === "submitting"}
                className={`mt-4 w-full rounded-full py-3.5 text-base font-bold transition-colors ${stars < 1 || phase === "submitting"
                    ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                    : "bg-[#008CFF] hover:bg-[#0072E6] text-white shadow-md shadow-blue-500/30"}`}
              >
                {phase === "submitting" ? t("rating.submitting") : t("rating.done")}
              </button>

              <button
                type="button"
                onClick={onClose}
                disabled={phase === "submitting"}
                className="mt-3 w-full text-center text-xs font-bold text-slate-500 hover:text-slate-700"
              >
                {t("rating.later")}
              </button>
            </div>

            <div className="mt-5 border-t border-dashed border-slate-300" />

            {/* Help */}
            <div className="space-y-4 px-4 py-5">
              <p className="flex items-center gap-4 px-1 text-base font-semibold text-slate-900">
                <span
                  className="relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-blue-600 text-base font-black text-white"
                  aria-hidden="true"
                >
                  ?
                  <span className="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 bg-blue-600" />
                </span>
                {t("rating.issueTitle")}
              </p>
              <button
                type="button"
                onClick={onNeedHelp}
                className="flex w-full items-center gap-4 rounded-3xl border border-slate-200 p-4 text-left hover:bg-slate-50"
              >
                <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-500">
                  <i className="fa-solid fa-headset text-xl" aria-hidden="true" />
                </span>
                <span className="flex-1">
                  <span className="block text-base font-bold text-slate-900">
                    {t("rating.needHelp")}
                  </span>
                  <span className="block text-sm text-slate-500">
                    {t("rating.needHelpNote")}
                  </span>
                </span>
                <i className="fa-solid fa-chevron-right text-slate-700" aria-hidden="true" />
              </button>
            </div>
          </>
        )}
      </motion.div>
    </div>
  );
}


// Millis a trip was completed (Firestore Timestamp, ISO string, or fallback to
// its scheduled date) — used to find the OLDEST unrated trip first.
function tripCompletedMillis(trip) {
  const done = trip?.completedAt;
  if (done?.toMillis) return done.toMillis();
  const parsed = Date.parse(done || `${trip?.date || ""} ${trip?.departureTime || ""}`);
  return Number.isFinite(parsed) ? parsed : 0;
}

// Stop photos (Unsplash / Pexels / CloudFront — all verified HTTP 200 + viewed).
// Short stop label for narrow screens: "Lucknow (Transport Nagar / Chander Nagar)"
// -> "Lucknow". Cities are unique on this corridor, so the city part is enough.
function shortStopName(name) {
  return (name || "")
    .split("(")[0]
    .replace(/\s+(Toll Plaza|Cut Waypoint|Interchange|Link Connector|Bypass Junction|District Link|Terminal|Cut)$/i, "")
    .trim();
}


// From/To type-ahead (14 Dec 2026): opening the field shows only
// the popular enabled cities; typing searches ALL 75 UP districts
// plus enabled cities' boarding points (English or Hindi). Enabled
// cities are bookable as before. A non-enabled district is visible
// in results, marked "buses & cars do not run from here yet", and picking
// it selects the NEAREST enabled city with approximate distance —
// it never becomes a bookable From/To itself. Coordinates are
// baked in from OpenStreetMap — no live geocoding, no Google API.
function CitySearchField({ stopId, onSelect, L, language, ariaLabel }) {
  const selected = AUTHORIZED_STOPS.find((st) => st.id === stopId);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const displayText = open ? text : L(shortStopName(selected?.name || ""));
  const query = text.trim().toLowerCase();
  const enabled = CITY_MASTER_LIST.filter((c) => c.enabledInFromTo);
  const cityName = (c) => (language === "HI" ? c.nameHi : c.name);
  // Empty field: only the popular enabled cities (user, 14 Dec:
  // "search krne pr dikhe otherwise 5-6 hi dikhe").
  const popularCities = POPULAR_CITY_IDS.map((id) =>
    enabled.find((c) => c.id === id),
  ).filter(Boolean);
  // Typing: search every district; enabled first, then the rest.
  const districtMatches = query ? searchMasterList(text) : [];
  const enabledMatches = districtMatches.filter((c) => c.enabledInFromTo);
  const disabledMatches = districtMatches
    .filter((c) => !c.enabledInFromTo)
    .map((place) => ({ place, nearest: nearestEnabledPoint(place) }))
    .filter((row) => row.nearest);
  const pointMatches = query
    ? enabled.flatMap((c) =>
        boardingPointsFor(c.id)
          .filter(
            (point) =>
              point.toLowerCase().includes(query) ||
              L(point).includes(text.trim()),
          )
          .map((point) => ({ city: c, point })),
      )
    : [];
  const pick = (cityId) => {
    onSelect(cityId);
    setText("");
    setOpen(false);
  };
  const enabledRow = (c) => (
    <button
      key={c.id}
      type="button"
      onMouseDown={(e) => {
        e.preventDefault();
        pick(c.id);
      }}
      className="w-full px-4 py-2.5 hover:bg-slate-50 flex items-center gap-2 text-left"
    >
      <i className="fa-solid fa-location-dot text-[#008CFF] text-xs"></i>
      <span className="font-bold text-brand-navy">{cityName(c)}</span>
    </button>
  );
  return (
    <div className="relative">
      <input
        type="text"
        value={displayText}
        aria-label={ariaLabel}
        placeholder={L("Type city or boarding point")}
        onFocus={() => {
          setText("");
          setOpen(true);
        }}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        className="w-full bg-transparent text-xl sm:text-2xl font-extrabold text-brand-navy focus:outline-none pr-6 placeholder:text-base placeholder:font-semibold placeholder:text-slate-400"
      />
      <i className="fa-solid fa-chevron-down text-xs text-slate-400 absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none"></i>
      {open && (
        <div className="absolute left-0 right-0 top-full mt-2 z-30 bg-white rounded-2xl border border-slate-200 shadow-2xl shadow-slate-900/15 max-h-72 overflow-y-auto py-1.5 text-left">
          {!query && popularCities.map(enabledRow)}
          {!query && (
            <div className="px-4 py-2 text-xs text-slate-400 border-t border-slate-100">
              {L("Type to search all 75 districts")}
            </div>
          )}
          {query && enabledMatches.map(enabledRow)}
          {pointMatches.map(({ city, point }) => (
            <button
              key={city.id + point}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                pick(city.id);
              }}
              className="w-full px-4 py-2.5 hover:bg-slate-50 flex items-center gap-2 text-left"
            >
              <i className="fa-solid fa-map-pin text-emerald-500 text-xs"></i>
              <span className="font-semibold text-slate-700">
                {L(point)}
                <span className="text-slate-400 font-normal"> · {cityName(city)}</span>
              </span>
            </button>
          ))}
          {disabledMatches.map(({ place, nearest }) => (
            <button
              key={place.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                pick(nearest.city.id);
              }}
              className="w-full px-4 py-2.5 hover:bg-amber-50 flex items-start gap-2 text-left"
            >
              <i className="fa-solid fa-route text-amber-500 text-xs mt-1"></i>
              <span>
                <span className="block font-bold text-slate-500">
                  {cityName(place)}
                  {language !== "HI" && place.district !== place.name && (
                    <span className="text-slate-400 font-normal"> · {place.district}</span>
                  )}
                  {" — "}
                  {L("buses & cars do not run from here yet")}
                </span>
                <span className="block text-xs text-slate-500">
                  {L("Nearest point")}: {L(nearest.point)} · {cityName(nearest.city)} (
                  {L("approx")} {Math.round(nearest.km)} {L("km")})
                </span>
                <span className="block text-xs text-slate-400">
                  {districtPointsFor(place.id)
                    .map((pt) => (language === "HI" ? pt.nameHi : pt.name))
                    .join(" · ")}
                </span>
              </span>
            </button>
          ))}
          {query.length >= 2 &&
            enabledMatches.length === 0 &&
            pointMatches.length === 0 &&
            disabledMatches.length === 0 && (
              <div className="px-4 py-3 text-sm text-slate-500">
                {L("No match. Try your district name.")}
              </div>
            )}
        </div>
      )}
    </div>
  );
}

// Dates are IST (UTC+5:30), matching DEMO_DATE, so the chips never show "tomorrow"
// during 00:00–05:30 IST. Returns [{ value: "YYYY-MM-DD", day: "11", weekday: "Fri", isToday: true }].

const QUICK_DATE_MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
const QUICK_DATE_MONTHS_HI = [
  "जन", "फ़र", "मार", "अप्र", "मई", "जून",
  "जुल", "अग", "सित", "अक्ट", "नव", "दिस",
];
// Short label like "20 Dec" for a "YYYY-MM-DD" date, or "" when invalid.

function App() {
  // Role Switcher: 'PASSENGER' | 'OPERATOR' | 'ADMIN'
  const [currentRole, setCurrentRole] = useState("PASSENGER");

  // Firebase-authenticated session state is declared before effects that depend on it.
  const [currentUser, setCurrentUser] = useState(null);
  // Approved operators never use passenger features (search/book/track/my bookings).
  const isOperatorAccount = currentUser?.role === "OPERATOR";
  const [authInitializing, setAuthInitializing] = useState(true);

  // Current page / view
  const [currentView, setCurrentView] = useState("HOME");
  const [splashDone, setSplashDone] = useState(
    () => sessionStorage.getItem("cs-splash-seen") === "1",
  );
  useEffect(() => {
    if (splashDone) return undefined;
    const timer = setTimeout(() => {
      sessionStorage.setItem("cs-splash-seen", "1");
      setSplashDone(true);
    }, 2700);
    return () => clearTimeout(timer);
  }, [splashDone]);
  // Legal-docs tab inside the Policies view: "regulations" is the default
  // (the existing Expressway Regulations page); the consent line and the
  // footer open one of the four legal documents instead.
  const [legalTab, setLegalTab] = useState("regulations");
  // Phase 4 (Dec 2026): phone OTP login form open in the AUTH view.
  const [bookingTab, setBookingTab] = useState("UPCOMING");
  const [phoneLoginOpen, setPhoneLoginOpen] = useState(true);
  const [linkPhoneOpen, setLinkPhoneOpen] = useState(false);
  const [signupPhoneLinkPending, setSignupPhoneLinkPending] = useState(false);
  const [deleteAccountConfirm, setDeleteAccountConfirm] = useState(false);
  const [deleteAccountBusy, setDeleteAccountBusy] = useState(false);
  // Phase 4 (Dec 2026): booking being rescheduled, reschedule checkout
  // meta (carries rescheduledFrom into the new booking), and the
  // cancel-confirm step (booking id + computed refund amount).
  const [rescheduleBooking, setRescheduleBooking] = useState(null);
  const [rescheduleDone, setRescheduleDone] = useState(false);
  const [rescheduleMeta, setRescheduleMeta] = useState(null);
  const [cancelConfirm, setCancelConfirm] = useState(null);
  const openLegal = (doc) => {
    setLegalTab(doc);
    setCurrentView("POLICIES");
  };

  // MakeMyTrip-style consent line (11 Dec 2026): shown under the sign-up /
  // log-in button; the document names open the matching legal tab.
  const renderConsentLine = () => (
    <div className="mt-3 space-y-1.5 rounded-2xl bg-slate-50 border border-slate-200/70 px-3.5 py-2.5">
      <p className="text-[11px] text-slate-500 text-center leading-relaxed">
        {L("By proceeding, you agree to ConfirmSeats'")}{" "}
        <button
          type="button"
          onClick={() => openLegal("terms-use")}
          className="font-bold text-[#008CFF] hover:underline"
        >
          {L("Terms of Use")}
        </button>
        {", "}
        <button
          type="button"
          onClick={() => openLegal("terms-service")}
          className="font-bold text-[#008CFF] hover:underline"
        >
          {L("Terms of Service")}
        </button>{" "}
        {L("and")}{" "}
        <button
          type="button"
          onClick={() => openLegal("privacy")}
          className="font-bold text-[#008CFF] hover:underline"
        >
          {L("Privacy Policy")}
        </button>
        .
      </p>
      <p className="text-[11px] text-slate-400 text-center leading-relaxed">
        {L("ConfirmSeats is a booking platform connecting passengers with verified independent operators. Timings, fares and seat availability are as published by the operator.")}{" "}
        <button
          type="button"
          onClick={() => openLegal("disclaimer")}
          className="font-bold text-[#008CFF] hover:underline"
        >
          {L("Read our Disclaimer")}
        </button>
      </p>
    </div>
  );
  // Mobile navigation menu (hamburger, below md breakpoint only)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  // HOME, SEARCH, SEATS, CHECKOUT, SUCCESS, MY_BOOKINGS, SUPPORT,
  // OPERATOR_DASH, ADMIN_DASH, TESTS, POLICIES, TRACK

  // Global Data State
  // Start empty: trips/vehicles come only from Firestore after sign-in.
  // Demo seed trips must never show — a failed load shows an error, not
  // stale demo data.
  const [vehicles, setVehicles] = useState([]);
  // Private vehicle document records (URLs + review stamp), keyed by
  // vehicle id. Only admins and the owning operator can read these.
  const [vehicleDocumentRecords, setVehicleDocumentRecords] = useState({});
  const [vehicleDecisionBusyId, setVehicleDecisionBusyId] = useState(null);
  // Destructive admin actions (revoke/reject/suspend) never run on the
  // first click: the button only opens this confirmation modal, which
  // names the vehicle/operator/driver and needs an explicit second
  // click (plus a reason where one is required).
  const [adminConfirm, setAdminConfirm] = useState(null);
  const [adminConfirmReason, setAdminConfirmReason] = useState("");
  const [adminConfirmBusy, setAdminConfirmBusy] = useState(false);
  const askAdminConfirm = (config) => {
    setAdminConfirmReason("");
    setAdminConfirm(config);
  };
  const runAdminConfirm = async () => {
    if (!adminConfirm || adminConfirmBusy) return;
    const reason = adminConfirmReason.trim();
    if (adminConfirm.reasonRequired && !reason) return;
    setAdminConfirmBusy(true);
    try {
      await adminConfirm.onConfirm(reason);
      setAdminConfirm(null);
      setAdminConfirmReason("");
    } finally {
      setAdminConfirmBusy(false);
    }
  };
  const [trips, setTrips] = useState([]);
  // Loading flag is set by the Firestore subscriptions; no UI reads it yet.
  const [firestoreDataLoading, setFirestoreDataLoading] = useState(true);
  const [firestoreDataError, setFirestoreDataError] = useState("");
  // True while trips are hidden because nobody is signed in (the rules
  // require a signed-in user to read trips/vehicles).
  const [tripsNeedSignIn, setTripsNeedSignIn] = useState(false);
  // Prevent rapid double-submission while Firestore is saving a trip.
  const tripPublishInProgress = useRef(false);
  const [tripForm, setTripForm] = useState({
    vehicleId: "",
    driverId: "",
    originId: "LKO",
    destinationId: "GZP",
    date: "",
    departureTime: "08:00",
    estimatedArrivalTime: "13:00",
    farePerKm: "1.2",
    baseFare: "50",
    acceptedPaymentMethods: "BOTH",
    womenOnly: false,
    alsoReturnTrip: true,
    // Boarding point (origin city) + drop point (destination city);
    // "__custom" means the operator writes their own point.
    boardingPoint: defaultBoardingPoint("LKO"),
    customBoardingPoint: "",
    dropPoint: defaultBoardingPoint("GZP"),
    customDropPoint: "",
  });
  const [vehicleForm, setVehicleForm] = useState({
    regNo: "",
    category: "Sedan (4 seats)",
    model: "",
    colour: "",
    year: String(new Date().getFullYear()),
    capacity: "4",
    rcOwner: "",
    permitNo: "",
    permitValidUpto: "",
    fitnessValidUpto: "",
    insuranceValidUpto: "",
    comfortTags: [],
  });
  // RC verification for the vehicle form (API Sathi primary, Way2API
  // fallback — both called from the verifyVehicleRc Cloud Function).
  // status: idle | checking | done | error. The result is a pre-submit
  // check only: it is NOT put on the submitted vehicle (Firestore rules
  // reject unknown keys on vehicle create) — after submit, the function is
  // called once more with the real vehicle id and copies its cached result
  // onto the vehicle document.
  const [rcVerify, setRcVerify] = useState({
    status: "idle",
    result: null,
    error: null,
  });
  // Id reserved for the vehicle being filled in, so the pre-submit RC
  // check and the submitted vehicle share one id.
  const [pendingVehId, setPendingVehId] = useState(
    () => "VEH-" + Date.now().toString().slice(-8),
  );
  const [tripStartCandidate, setTripStartCandidate] = useState(null);
  const [clockNow, setClockNow] = useState(Date.now());

  // Refresh the start-button eligibility automatically as departure approaches.
  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const [bookings, setBookings] = useState([]);
  // v2.5: trip ratings. ratingsLoaded gates every popup/button so a booking
  // that is already rated never flashes a prompt before the first snapshot.
  const [tripRatings, setTripRatings] = useState([]);
  const [ratingsLoaded, setRatingsLoaded] = useState(false);
  const [ratingModal, setRatingModal] = useState(null); // { booking, trip }
  const [ratingShownIds, setRatingShownIds] = useState([]); // auto-shown this session
  const ratingAutoShownRef = useRef(false); // at most one auto popup per "visit"
  const [seatLocks, setSeatLocks] = useState([]); // [{ tripId, seats: [], originSeq, destSeq, expiresAt, lockId }]
  // Permanent admin audit trail: read from Firestore (adminAuditLog),
  // never local-only state, so a refresh keeps who did what.
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditLogState, setAuditLogState] = useState("idle"); // idle|loading|ready|error
  const recordAdminAudit = (action, targetType, targetId, message) => {
    if (!currentUser?.id) return;
    logAdminAction({ actorId: currentUser.id, action, targetType, targetId, message });
  };
  // Language (EN / HI) — every screen follows it (language-purity rule).
  const [language, setLanguage] = useState(
    () => localStorage.getItem("confirmseat_language") || "EN",
  );
  const [theme, setTheme] = useState(() => localStorage.getItem("confirmseat_theme") || "light");
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    try { localStorage.setItem("confirmseat_theme", theme); } catch { /* ignore */ }
  }, [theme]);
  const t = (key) => STRINGS[language.toLowerCase()]?.[key] ?? STRINGS.en[key] ?? key;
  // L("English text", ...vars) — Hindi mode looks the text up in HI_TEXT.
  const L = (text, ...vars) => translateText(language, text, vars);

  // Live password checklist for signup (16 Dec 2026): ticks update as the
  // user types so the rule is clear before they submit.
  const renderPasswordChecklist = (password) => {
    const checks = passwordChecks(password || "");
    const items = [
      [checks.length, L("At least 8 characters")],
      [checks.letter, L("At least one letter (a-z)")],
      [checks.number, L("At least one number (0-9)")],
    ];
    return (
      <ul className="mt-1.5 space-y-0.5 text-[11px] leading-tight" aria-live="polite">
        {items.map(([ok, label]) => (
          <li key={label} className={ok ? "text-emerald-600 font-semibold" : "text-slate-400"}>
            <i className={`fa-solid ${ok ? "fa-circle-check" : "fa-circle"} mr-1.5 text-[9px] align-middle`}></i>
            {label}
          </li>
        ))}
      </ul>
    );
  };
  // A booking is "mine" by passengerId (the account that booked it).
  // Email/phone match stays only as a fallback for legacy bookings made
  // before passengerId was stored — matching on email/phone alone hid
  // bookings made for a relative with different contact details (P0 fix).
  const isMyBooking = (b) =>
    !!currentUser &&
    (b.passengerId === currentUser.id ||
      (!b.passengerId &&
        (b.passengerEmail?.toLowerCase() === currentUser.email ||
          (!!currentUser.phone && b.passengerPhone === currentUser.phone))));
  useEffect(() => {
    try {
      localStorage.setItem("confirmseat_language", language);
    } catch {
      // storage unavailable — language just resets next visit
    }
    document.documentElement.lang = language === "HI" ? "hi" : "en";
    document.title =
      language === "HI"
        ? "ConfirmSeats — लखनऊ से गाज़ीपुर बस और कार बुकिंग | पूर्वांचल एक्सप्रेसवे"
        : "ConfirmSeats — Lucknow to Ghazipur Bus & Car Booking | Purvanchal Expressway";
  }, [language]);
  // Trip-result filters (MMT style).
  const [resultSort, setResultSort] = useState("RECOMMENDED");
  const [resultAcOnly, setResultAcOnly] = useState(false);
  const [resultWomenOnly, setResultWomenOnly] = useState(false);
  const [resultTimeOfDay, setResultTimeOfDay] = useState("ALL");
  // Per-trip publish fee (16 Dec 2026): flat ₹49 per trip, including women-only trips.
  const [publishPayProcessing, setPublishPayProcessing] = useState(false);
  // A paid-but-not-yet-published attempt is remembered so a retry after a
  // failed trip write never charges the operator twice for the same trip.
  const paidPublishAttemptRef = useRef(null);
  // Past Trips list: show 2 at first, expand with Show more.
  const [showAllPastTrips, setShowAllPastTrips] = useState(false);
  // Real-time seat locks from Firestore (local locks stay as fallback).
  const [remoteSeatLocks, setRemoteSeatLocks] = useState([]);
  const [trackTrip, setTrackTrip] = useState(null);
  // Live GPS sharing (Phase 5): which of the operator's trips is sharing
  // its phone location right now, or null. Never auto-starts.
  const [liveSharingTripId, setLiveSharingTripId] = useState(null);
  const [liveSharingError, setLiveSharingError] = useState("");
  // QR boarding scanner modal (operator manifest).
  const [showBoardingScanner, setShowBoardingScanner] = useState(false);
  const [publicOperator, setPublicOperator] = useState(null);
  const [operatorStaffList, setOperatorStaffList] = useState([]);
  useEffect(() => { if (currentUser?.id) getOperatorStaff(currentUser.id).then(setOperatorStaffList).catch(() => {}); }, [currentUser?.id]);
  const [vehiclesOpen] = useState(true);
  const [addTripOpen, setAddTripOpen] = useState(false);
  const [manifestOpen, setManifestOpen] = useState(false);
  const [collectionOpen] = useState(true);
  const [collectionRange, setCollectionRange] = useState("TODAY");
  const [collectionFrom, setCollectionFrom] = useState("");
  const [collectionTo, setCollectionTo] = useState("");
  const [collectionExpenses, setCollectionExpenses] = useState([]);
  const [expenseLabel, setExpenseLabel] = useState("");
  const [vehicleFiles, setVehicleFiles] = useState({ rc: null, permit: null, fitness: null, insurance: null, vehiclePhoto: null });
  const [scanTarget, setScanTarget] = useState(null);
  const scanVideoRef = useRef(null);
  const scanStreamRef = useRef(null);
  const [driverSubmitting, setDriverSubmitting] = useState(false);
  const [driverOcrDetail, setDriverOcrDetail] = useState("");
  const [driverOcrStatus, setDriverOcrStatus] = useState("");
  const [driverApplications, setDriverApplications] = useState([]);
  const [driverFiles, setDriverFiles] = useState({ dlFront: null, dlBack: null, photo: null });
  const [driverForm, setDriverForm] = useState({ name: "", phone: "", dob: "", dlName: "", licenceNo: "", dlRto: "", dlType: "LMV-TR", dlValidUpto: "", psvBadge: "", experience: "" });
  const [expenseAmount, setExpenseAmount] = useState("");
  useEffect(() => {
    if ((currentView === "COLLECTION" || currentView === "VEHICLES") && currentUser?.id) {
      getOperatorExpenses(currentUser.id).then(setCollectionExpenses).catch(() => setCollectionExpenses([]));
      getOperatorStaff(currentUser.id).then(setOperatorStaffList).catch(() => {});
    }
  }, [currentView, currentUser?.id]);
  // driverApplications subscription lives below, after admin verification:
  // an unfiltered collection query is denied by rules for operators
  // (list requires operatorId == uid), which hid every approval.
  const [openTripPassengers, setOpenTripPassengers] = useState(null);
  const [manifestFilter, setManifestFilter] = useState("BOOKED");
  const [openPastManifestTrips, setOpenPastManifestTrips] = useState([]);
  const [myTripsOpen, setMyTripsOpen] = useState(false);
  const [pastTripsOpen, setPastTripsOpen] = useState(false);
  // Keep the live-position doc's passenger list fresh while sharing, so
  // passengers who book after sharing started can still read the bus
  // position (the read rule checks membership in that list).
  useEffect(() => {
    if (!liveSharingTripId) return;
    setLiveSharingPassengers(
      bookings
        .filter((b) => b.tripId === liveSharingTripId && b.status === "CONFIRMED")
        .map((b) => b.passengerId),
    );
  }, [bookings, liveSharingTripId]);
  const ownRemoteLockRef = useRef(null);
  const razorpayPaymentIdRef = useRef(null);
  const [supportTickets, setSupportTickets] = useState([]);
  const [supportForm, setSupportForm] = useState({
    guestName: "",
    guestPhone: "",
    category: "Booking problem",
    priority: "Normal",
    subject: "",
    description: "",
    bookingId: "",
  });
  const [supportFilter, setSupportFilter] = useState("ALL");
  // Guest-ticket spam guard: honeypot field (humans never see/fill it)
  // + when the support form was opened (bots submit instantly).
  const [supportHoneypot, setSupportHoneypot] = useState("");
  const supportFormOpenedAtRef = useRef(Date.now());
  // Admin batch 4: trip/booking/passenger search + block records.
  const [adminTripSearch, setAdminTripSearch] = useState("");
  const [adminBookingSearch, setAdminBookingSearch] = useState("");
  const [adminPassengerSearch, setAdminPassengerSearch] = useState("");
  const [blockedUsersMap, setBlockedUsersMap] = useState({});
  const [adminUsers, setAdminUsers] = useState([]);
  const [myBlock, setMyBlock] = useState(null);
  // Admin reply drafts, keyed by ticket id, kept separate from the saved
  // adminReply: typing or pressing Cancel can never erase the reply the
  // user already received. Only a status button saves the draft.
  const [supportReplyDrafts, setSupportReplyDrafts] = useState({});
  const [sosIncidents, setSosIncidents] = useState([]);
  // Admin SOS feed: realtime, all incidents. adminSosState keeps loading /
  // error honest — the dashboard must never show a false "0 open" when the
  // subscription failed.
  const [adminSosIncidents, setAdminSosIncidents] = useState([]);
  const [adminSosState, setAdminSosState] = useState("idle"); // idle|loading|ready|error
  const adminSosKnownIdsRef = useRef(null);
  // Persistent in-view feedback for the last SOS report submit (11 Dec 2026):
  // the old code only fired a 4-second toast the moment the report was added
  // to local state — before the cloud write finished, and with no failure
  // path at all. sosStatus stays visible in the SOS view until the next
  // submit. { type: 'success' | 'error', text } or null.
  const [sosStatus, setSosStatus] = useState(null);
  const [sosForm, setSosForm] = useState({
    type: "Safety concern",
    description: "",
    tripId: "",
    location: "",
  });
  // Cloud write-through for operator trips and vehicles. Snapshot hashes
  // prevent echo writes when the Firestore listener feeds state back.
  const cloudReadyRef = useRef(false);
  const cloudHashesRef = useRef({});
  const cloudDataStartedRef = useRef("");
  useEffect(() => {
    if (!currentUser?.id || !cloudReadyRef.current) return;
    const extras = trips.filter((t) => !INITIAL_TRIPS.some((seed) => seed.id === t.id));
    const hash = JSON.stringify(extras);
    if (cloudHashesRef.current.trips === hash) return;
    cloudHashesRef.current.trips = hash;
    saveCloudRecords("trips", extras, currentUser).catch((error) => console.error("Trip cloud sync failed:", error));
  }, [trips, currentUser?.id, currentUser?.role]);
  useEffect(() => {
    if (!currentUser?.id || !cloudReadyRef.current) return;
    const extras = vehicles.filter((v) => !INITIAL_VEHICLES.some((seed) => seed.id === v.id));
    const hash = JSON.stringify(extras);
    if (cloudHashesRef.current.vehicles === hash) return;
    cloudHashesRef.current.vehicles = hash;
    saveCloudRecords("vehicles", extras, currentUser).catch((error) => console.error("Vehicle cloud sync failed:", error));
  }, [vehicles, currentUser?.id, currentUser?.role]);
  // FIRESTORE: SHARED TRIPS AND VEHICLES.
  // Published trips and vehicles are public (rules allow list on both),
  // so the listeners subscribe for everyone, including logged-out guests,
  // and re-subscribe whenever the signed-in user changes. Search needs
  // the vehicle (APPROVED + capacity) to show a trip, so guests load it.
  // Load failure: clear to empty — never fall back to demo seed trips.
  useEffect(() => {
    setTripsNeedSignIn(false);
    let tripsLoaded = false;
    let vehiclesLoaded = false;

    const checkLoading = () => {
      if (tripsLoaded && vehiclesLoaded) {
        setFirestoreDataLoading(false);
      }
    };

    setFirestoreDataLoading(true);
    setFirestoreDataError("");

    const unsubscribeTrips = onSnapshot(
      collection(db, "trips"),
      (snapshot) => {
        const firestoreTrips = snapshot.docs.map((item) => ({
          ...item.data(),
          id: item.id,
        }));

        // Firestore is the source of truth for trip status: a trip is only
        // Completed when the cloud copy says so (an operator end-trip that
        // the rules denied is never shown as completed locally).
        setTrips(() => {
          cloudHashesRef.current.trips = JSON.stringify(firestoreTrips.filter((t) => !INITIAL_TRIPS.some((seed) => seed.id === t.id)));
          return firestoreTrips;
        });
        tripsLoaded = true;
        checkLoading();
      },
      (error) => {
        console.error("Firestore trips loading failed:", error);
        setTrips([]);
        setFirestoreDataError(L("Unable to load published trips."));
        setFirestoreDataLoading(false);
      },
    );

    const unsubscribeVehicles = onSnapshot(
      collection(db, "vehicles"),
      (snapshot) => {
        const firestoreVehicles = snapshot.docs.map((item) => ({
          ...item.data(),
          id: item.id,
        }));

        cloudHashesRef.current.vehicles = JSON.stringify(firestoreVehicles.filter((v) => !INITIAL_VEHICLES.some((seed) => seed.id === v.id)));
        setVehicles(firestoreVehicles);
        vehiclesLoaded = true;
        checkLoading();
      },
      (error) => {
        console.error("Firestore vehicles loading failed:", error);
        setVehicles([]);
        setFirestoreDataError(L("Unable to load approved vehicles."));
        setFirestoreDataLoading(false);
      },
    );

    return () => {
      unsubscribeTrips();
      unsubscribeVehicles();
    };
  }, [currentUser?.id]);
  // REAL-TIME SEAT LOCKS (Firestore) — merged with local locks below.
  // If Firestore is unreachable, remoteSeatLocks stays [] and local locks
  // keep booking working (offline fallback).
  useEffect(() => {
    // Guests (11 Dec 2026, guest seat map): subscribe to CONFIRMED-seat
    // claims only — seatMaps is public in the rules (claims hold only
    // bookingIds, no PII). Live holds (seatLocks) stay signed-in-only
    // because they are keyed by uid, and guests cannot book anyway.
    if (!currentUser?.id) {
      setRemoteSeatLocks([]);
      const unsubscribeClaims = subscribeRemoteSeatClaims((locks) => {
        const mine = ownRemoteLockRef.current;
        setRemoteSeatLocks(locks.filter((l) => l.lockId !== mine));
      });
      return unsubscribeClaims;
    }
    const unsubscribe = subscribeRemoteSeatLocks((locks) => {
      const mine = ownRemoteLockRef.current;
      setRemoteSeatLocks(locks.filter((l) => l.lockId !== mine));
    });
    return unsubscribe;
  }, [currentUser?.id]);

  // Effective locks = local locks + live remote locks from other users.
  const effectiveSeatLocks = useMemo(() => {
    const seen = new Set(seatLocks.map((l) => l.lockId));
    return [
      ...seatLocks,
      ...remoteSeatLocks.filter((l) => !seen.has(l.lockId)),
    ];
  }, [seatLocks, remoteSeatLocks]);

  // Operator status (public collection) — holds the operator UPI ID and
  // the admin-granted freePublish flag; users/{uid} docs are private.
  const [operatorStatusMap, setOperatorStatusMap] = useState({});
  useEffect(() => {
    if (!currentUser?.id) {
      return undefined;
    }
    return subscribeOperatorStatus(
      (records) => {
        const map = {};
        records.forEach((r) => {
          map[r.operatorId || r.id] = r;
        });
        setOperatorStatusMap(map);
      },
      () => {},
    );
  }, [currentUser?.id]);

  // Cloud migration and cross-device synchronization for legacy app collections.
  useEffect(() => {
    if (!currentUser?.id) {
      cloudReadyRef.current = false;
      cloudDataStartedRef.current = "";
      setBookings([]); setSupportTickets([]); setSosIncidents([]);
      setTripRatings([]); setRatingsLoaded(false);
      setRatingModal(null); setRatingShownIds([]);
      ratingAutoShownRef.current = false;
      setSettingsPrefs({ bookingUpdates: true, productAnnouncements: false });
      return undefined;
    }
    let active = true;
    const uid = currentUser.id;
    const startKey = `${uid}:${currentUser.role}`;
    if (cloudDataStartedRef.current === startKey) return undefined;
    cloudDataStartedRef.current = startKey;
    cloudReadyRef.current = false;

    let unsubscribers = [];
    (async () => {
      try {
        const result = await migrateLegacyBrowserData(currentUser);
        const settingsSnapshot = await getDoc(doc(db, "userSettings", uid));
        if (active && settingsSnapshot.exists()) {
          const cloudSettings = { ...settingsSnapshot.data() };
          delete cloudSettings.uid;
          delete cloudSettings.legacyImportedAt;
          setSettingsPrefs((previous) => ({ ...previous, ...cloudSettings }));
        }
        if (!active) return;
        if (result.imported || result.skipped || result.rejected) {
          console.info("ConfirmSeats cloud migration result:", result);
        }
        if (result.complete === false) {
          throw new Error(`Legacy migration incomplete: ${result.rejected} record(s) could not be imported. Local recovery data has been retained.`);
        }
        if (result.settingsSkipped) {
          console.warn("Legacy browser-wide settings were not assigned to this account because their owner cannot be verified.");
        }
        const subscribe = (name, setter) => subscribeCloudCollection(
          name,
          (records) => {
            if (!active) return;
            cloudHashesRef.current[name] = JSON.stringify(records);
            setter(records);
          },
          (error) => console.error(`Could not subscribe to ${name}:`, error),
          currentUser,
        );
        unsubscribers = [
          subscribe("bookings", setBookings),
          subscribe("supportTickets", setSupportTickets),
          subscribe("sosIncidents", setSosIncidents),
          // v2.5: ratings (own for passengers, own trips for operators).
          subscribeTripRatings(
            currentUser,
            (records) => {
              if (!active) return;
              setTripRatings(records);
              setRatingsLoaded(true);
            },
            (error) => console.error("Could not subscribe to tripRatings:", error),
          ),
        ];
        cloudReadyRef.current = true;
        if (currentUser.role === "ADMIN") {
          unsubscribers.push(subscribe("users", setAdminUsers));
        }
      } catch (error) {
        console.error("ConfirmSeats legacy migration failed:", error);
        if (active) setFirestoreDataError(L("Cloud migration failed. Check Firestore rules and your connection; local backups are preserved."));
      }
    })();
    return () => {
      active = false;
      unsubscribers.forEach((unsubscribe) => unsubscribe());
    };
  }, [currentUser?.id, currentUser?.role]);

  // Write-through synchronization. Snapshot hashes prevent echo writes.
  useEffect(() => {
    if (!currentUser?.id || !cloudReadyRef.current) return;
    const hash = JSON.stringify(bookings);
    if (cloudHashesRef.current.bookings === hash) return;
    cloudHashesRef.current.bookings = hash;
    saveCloudRecords("bookings", bookings, currentUser).catch((error) =>
      console.error("Booking cloud sync failed:", error));
  }, [bookings, currentUser?.id, currentUser?.role]);
  useEffect(() => {
    // Guests: cloudReadyRef stays false (no account sync), but guest
    // support tickets must still reach Firestore/admin.
    if (currentUser?.id && !cloudReadyRef.current) return;
    const hash = JSON.stringify(supportTickets);
    if (cloudHashesRef.current.supportTickets === hash) return;
    cloudHashesRef.current.supportTickets = hash;
    saveCloudRecords("supportTickets", supportTickets, currentUser).catch((error) =>
      console.error("Support ticket cloud sync failed:", error));
  }, [supportTickets, currentUser?.id, currentUser?.role]);
  useEffect(() => {
    if (!currentUser?.id || !cloudReadyRef.current) return;
    const hash = JSON.stringify(sosIncidents);
    if (cloudHashesRef.current.sosIncidents === hash) return;
    cloudHashesRef.current.sosIncidents = hash;
    // saveCloudRecords never throws for a single record — it reports
    // { saved, failed, skipped }. Check failed, or a lost SOS report
    // still looks "saved" to the passenger (P0 fix, 15 Dec 2026).
    saveCloudRecords("sosIncidents", sosIncidents, currentUser).then((result) => {
      if (!result || result.failed === 0) return;
      console.error("SOS cloud sync failed:", result);
      // The submit toast fires on the local add, before this write — if the
      // cloud save fails the user must know, or the report is silently lost.
      showToast(
        L("Your SOS report could not be saved to the cloud. Please try again — or call 112 now if anyone is in immediate danger."),
        "error",
      );
      setSosStatus({
        type: "error",
        text: L("Could not save your report to the cloud. Please try again — or call 112 now if anyone is in immediate danger."),
      });
    });
  }, [sosIncidents, currentUser?.id, currentUser?.role]);

  // Search & Booking State
  const [searchQuery, setSearchQuery] = useState({
    fromStopId: "LKO",
    toStopId: "GZP",
    date: DEMO_DATE,
    passengersCount: 1,
    timeSlot: "ALL",
  });
  const [selectedTrip, setSelectedTrip] = useState(null);
  const [selectedSeats, setSelectedSeats] = useState([]);
  // Whole-car booking (13 Dec 2026): when on, every seat of the vehicle
  // is selected at once; the previous group size is restored on toggle-off.
  const [wholeCar, setWholeCar] = useState(false);
  const prevGroupSizeRef = useRef(null);
  // Operator-cancel reconciliation (13 Dec 2026): bookings already
  // reconciled once this session, so the effect never retries them.
  const operatorCancelReconciledRef = useRef(new Set());
  // Family share deep link (?track=TRIP-…): applied once, when trips load.
  const sharedLinkHandledRef = useRef(false);
  const [passengerDetails, setPassengerDetails] = useState({
    fullName: "",
    phone: "",
    email: "",
    gender: "",
    age: "",
    emergencyContact: "",
  });
  // Medium car features (13 Dec 2026): luggage choice and optional
  // pickup location pin, saved on the booking for the driver/operator.
  const [luggageOption, setLuggageOption] = useState("SMALL_BAG");
  const [pickupPin, setPickupPin] = useState(null); // { lat, lng } | null
  const [activeLockTimer, setActiveLockTimer] = useState(null); // remaining seconds
  const [lockingSeats, setLockingSeats] = useState(false); // remote lock in flight
  const [latestBooking, setLatestBooking] = useState(null);
  // True while the ticket PDF is being rendered for download.
  const [downloadingTicket, setDownloadingTicket] = useState(false);
  const [paymentSimState, setPaymentSimState] = useState("IDLE"); // IDLE, PROCESSING, SUCCESS, FAILED
  // Checkout payment mode: RAZORPAY (online), CASH (pay at boarding), or
  // UPI_MANUAL (pay the operator directly via UPI, operator confirms).
  const [payMode, setPayMode] = useState("RAZORPAY");
  const [utrInput, setUtrInput] = useState("");
  // Operator's own UPI ID (VPA) for direct payments — set in Profile settings.
  const [upiIdInput, setUpiIdInput] = useState("");
  const [upiIdSaving, setUpiIdSaving] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);
  // Admin access must be verified using the trusted Firestore record.
  const [isAdminVerified, setIsAdminVerified] = useState(false);
  const [adminCheckLoading, setAdminCheckLoading] = useState(false);
  useEffect(() => {
    let cancelled = false;

    async function verifyAdminAccess() {
      console.log("Admin verification started");
      setIsAdminVerified(false);

      if (!currentUser?.id) {
        setAdminCheckLoading(false);
        return;
      }

      setAdminCheckLoading(true);

      try {
        await authReady;

        // Ensure the Firebase account matches the app session.
        if (!auth.currentUser || auth.currentUser.uid !== currentUser.id) {
          return;
        }

        const adminRef = doc(db, "admins", auth.currentUser.uid);
        const adminSnapshot = await getDoc(adminRef);

        if (cancelled) return;

        const authorized =
          adminSnapshot.exists() && adminSnapshot.data().enabled === true;

        setIsAdminVerified(authorized);
        console.log("Admin verification result:", authorized);
      } catch (error) {
        console.error("Admin verification failed:", error);
        if (!cancelled) {
          setIsAdminVerified(false);
        }
      } finally {
        if (!cancelled) {
          setAdminCheckLoading(false);
        }
      }
    }

    verifyAdminAccess();

    return () => {
      cancelled = true;
    };
  }, [currentUser?.id]);

  // Private document records for admin review / operator's own vehicles.
  useEffect(() => {
    if (!currentUser?.id) {
      setVehicleDocumentRecords({});
      return undefined;
    }
    const role = isAdminVerified ? "ADMIN" : currentUser.role;
    if (role !== "ADMIN" && role !== "OPERATOR") {
      setVehicleDocumentRecords({});
      return undefined;
    }
    return subscribeVehicleDocuments(
      { id: currentUser.id, role },
      setVehicleDocumentRecords,
      (error) => console.warn("Vehicle documents loading failed:", error),
    );
  }, [currentUser?.id, currentUser?.role, isAdminVerified]);
  // Operator requests are sourced from Firestore only.
  const [firestoreOperatorRequests, setFirestoreOperatorRequests] = useState(
    [],
  );
  useEffect(() => {
    if (!currentUser?.id || !isAdminVerified || adminCheckLoading) {
      setFirestoreOperatorRequests([]);
      return undefined;
    }
    const unsubscribe = subscribeOperatorApplications(
      (applications) => {
        setFirestoreOperatorRequests(
          applications.map((application) => ({
            ...application,
            role:
              application.status === "PENDING"
                ? "OPERATOR_PENDING"
                : application.status === "APPROVED"
                  ? "OPERATOR"
                  : "PASSENGER",
            operatorRejection:
              application.status === "REJECTED"
                ? {
                    reason: application.rejectionReason || L("Not approved"),
                    at: application.reviewedAt || null,
                  }
                : undefined,
          })),
        );
      },
      (error) => {
        console.error(
          "Could not load Firestore operator applications. Check the admins/{uid} document and Firestore rules.",
          error,
        );
      },
    );
    return unsubscribe;
  }, [currentUser?.id, isAdminVerified, adminCheckLoading]);
  // Driver applications: admin sees all; an operator sees only their own
  // (the where() filter is what the rules require for list). This is the
  // single source of truth for driver approval.
  useEffect(() => {
    if (!currentUser?.id || adminCheckLoading) return undefined;
    const source = isAdminVerified
      ? collection(db, "driverApplications")
      : query(
          collection(db, "driverApplications"),
          where("operatorId", "==", currentUser.id),
        );
    return onSnapshot(
      source,
      (snap) => setDriverApplications(snap.docs.map((d) => ({ ...d.data(), id: d.id }))),
      (error) => {
        console.error("Could not load driver applications:", error);
        setDriverApplications([]);
      },
    );
  }, [currentUser?.id, isAdminVerified, adminCheckLoading]);

  // Admin SOS realtime feed with new-incident alert (banner + sound).
  useEffect(() => {
    if (!currentUser?.id || !isAdminVerified || adminCheckLoading) {
      setAdminSosState("idle");
      adminSosKnownIdsRef.current = null;
      return undefined;
    }
    setAdminSosState("loading");
    return onSnapshot(
      collection(db, "sosIncidents"),
      (snap) => {
        const records = snap.docs
          .map((d) => ({ ...d.data(), id: d.id }))
          .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
        const openIds = records.filter((r) => r.status !== "RESOLVED").map((r) => r.id);
        if (adminSosKnownIdsRef.current === null) {
          adminSosKnownIdsRef.current = new Set(openIds);
        } else {
          const fresh = openIds.filter((id) => !adminSosKnownIdsRef.current.has(id));
          fresh.forEach((id) => adminSosKnownIdsRef.current.add(id));
          if (fresh.length > 0) {
            showToast(L("New SOS alert received. Open the admin dashboard to review it."), "error");
            try {
              const Ctx = window.AudioContext || window.webkitAudioContext;
              if (Ctx) {
                const ctx = new Ctx();
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.frequency.value = 880;
                gain.gain.value = 0.08;
                osc.connect(gain).connect(ctx.destination);
                osc.start();
                osc.stop(ctx.currentTime + 0.6);
              }
            } catch { /* sound is best-effort; banner still shows */ }
          }
        }
        setAdminSosIncidents(records);
        setAdminSosState("ready");
      },
      (error) => {
        console.error("Could not load SOS incidents:", error);
        setAdminSosState("error");
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, isAdminVerified, adminCheckLoading]);

  // Admin audit trail subscription (Firestore, survives refresh).
  useEffect(() => {
    if (!currentUser?.id || !isAdminVerified || adminCheckLoading) {
      setAuditLogs([]);
      setAuditLogState("idle");
      return undefined;
    }
    setAuditLogState("loading");
    return subscribeAdminAuditLog(
      (records) => {
        setAuditLogs(records);
        setAuditLogState("ready");
      },
      (error) => {
        console.error("Could not load admin audit log:", error);
        setAuditLogState("error");
      },
    );
  }, [currentUser?.id, isAdminVerified, adminCheckLoading]);

  // Own passenger-block record (batch 4): honest message + booking gate.
  useEffect(() => {
    if (!currentUser?.id) { setMyBlock(null); return undefined; }
    return onSnapshot(
      doc(db, "blockedUsers", currentUser.id),
      (snap) => setMyBlock(snap.exists() ? snap.data() : null),
      () => setMyBlock(null),
    );
  }, [currentUser?.id]);
  useEffect(() => {
    if (currentView === "SUPPORT") supportFormOpenedAtRef.current = Date.now();
  }, [currentView]);
  // Admin: all passenger-block records.
  useEffect(() => {
    if (!currentUser?.id || !isAdminVerified || adminCheckLoading) {
      setBlockedUsersMap({});
      return undefined;
    }
    return onSnapshot(
      collection(db, "blockedUsers"),
      (snap) => {
        const map = {};
        snap.docs.forEach((d) => { map[d.id] = { ...d.data(), id: d.id }; });
        setBlockedUsersMap(map);
      },
      (error) => console.error("Could not load blocked users:", error),
    );
  }, [currentUser?.id, isAdminVerified, adminCheckLoading]);

  const [authMode, setAuthMode] = useState("login");
  const [authPurpose, setAuthPurpose] = useState("PASSENGER"); // PASSENGER or OPERATOR
  const [authForm, setAuthForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [profileForm, setProfileForm] = useState({ fullName: "", phone: "" });
  const [profilePhoto, setProfilePhoto] = useState("");
  // Keep the displayed photo tied to the currently signed-in account.
  // Without this sync, React can retain the previous account's photo after switching IDs.
  useEffect(() => {
    setProfilePhoto(currentUser?.profilePhoto || "");
  }, [currentUser?.id, currentUser?.profilePhoto]);
  const handleProfilePhotoChange = async (event) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;

    if (!currentUser?.id) {
      showToast(L("Please sign in before changing your profile photo."), "error");
      input.value = "";
      return;
    }

    try {
      showToast(L("Uploading profile photo..."), "info");
      // Upload the image to Firebase Storage, then save its URL to Firestore.
      const photoURL = await uploadProfilePhoto(file, currentUser.id);
      const savedProfile = await saveUserProfile(currentUser.id, {
        fullName: profileForm.fullName || currentUser.fullName || "",
        phone: profileForm.phone || currentUser.phone || "",
        photoURL,
      });

      const updatedUser = {
        ...currentUser,
        fullName: savedProfile.fullName,
        phone: savedProfile.phone,
        profilePhoto: savedProfile.profilePhoto,
      };
      setCurrentUser(updatedUser);
      setProfilePhoto(photoURL);
      showToast(L("Profile photo uploaded and saved successfully."), "success");
    } catch (error) {
      console.error("Profile photo upload failed:", error);
      showToast(
        L(error?.message) || L("Could not upload your profile photo."),
        "error",
      );
    } finally {
      // Let the user select the same file again if necessary.
      input.value = "";
    }
  };
  const [showProfileSettings, setShowProfileSettings] = useState(false);
  const [settingsResetBusy, setSettingsResetBusy] = useState(false);
  const [settingsPrefs, setSettingsPrefs] = useState({ bookingUpdates: true, productAnnouncements: false });
  const updateSettingsPref = async (key, value) => {
    const next = { ...settingsPrefs, [key]: value };
    setSettingsPrefs(next);
    if (currentUser?.id) {
      try {
        await setDoc(doc(db, "userSettings", currentUser.id), { ...next, uid: currentUser.id }, { merge: true });
        showToast(L("Setting saved on this browser."), "success");
      } catch (error) {
        console.error("Cloud settings save failed:", error);
        showToast(L("Could not save this setting to your account. Please retry."), "error");
      }
    } else {
      showToast(L("Please sign in to save account settings."), "warning");
    }
  };
  const sendPasswordResetFromProfile = async () => {
    const email = (currentUser?.email || "").trim();
    if (!email) {
      showToast(
        L("No email address is linked to this profile. Please sign in again."),
        "error",
      );
      return;
    }
    if (settingsResetBusy) return;
    setSettingsResetBusy(true);
    try {
      // Firebase Authentication sends the secure password-reset link to this email.
      await sendPasswordResetEmail(auth, email);
      showToast(
        L("Password reset email sent to {0}. Check your inbox and spam folder.", email),
        "success",
      );
    } catch (err) {
      if (err.code === "auth/invalid-email") {
        showToast(
          L("The email address on this profile is invalid. Please update your account email."),
          "error",
        );
      } else if (err.code === "auth/user-not-found") {
        showToast(
          L("No Firebase account was found for this email. Sign in with the registered account."),
          "error",
        );
      } else if (err.code === "auth/too-many-requests") {
        showToast(
          L("Too many reset requests. Please wait a while and try again."),
          "error",
        );
      } else if (
        err.code === "auth/unauthorized-continue-uri" ||
        err.code === "auth/invalid-continue-uri"
      ) {
        showToast(
          L("Firebase is blocking the reset link domain. Add this site domain in Firebase Authentication settings."),
          "error",
        );
      } else {
        console.error("ConfirmSeats password reset email error:", err);
        showToast(
          L("Could not send reset email. Check your internet connection and Firebase Authentication settings."),
          "error",
        );
      }
    } finally {
      setSettingsResetBusy(false);
    }
  };
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [emailVerificationPending, setEmailVerificationPending] =
    useState(false);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState("");
  // Restore the Firebase session once when the app first loads.
  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    // Never trap the user on the restoring screen if Firebase auth hangs;
    // a late auth result still updates the session when it arrives.
    const authTimeout = window.setTimeout(() => {
      if (active) setAuthInitializing(false);
    }, 8000);

    const initializeAuth = async () => {
      try {
        await authReady;

        if (!active) return;

        unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
          // This effect handles initial restoration only.
          unsubscribe();

          if (!active) return;

          try {
            if (!firebaseUser) {
              setCurrentUser(null);
              setCurrentRole("PASSENGER");
              setCurrentView("HOME");
              return;
            }

            await firebaseUser.reload();

            // Never restore an unverified Firebase account as signed in.
            // Phase 4: a phone-OTP user has no email, so a phone sign-in
            // counts as verified — otherwise OTP login would sign itself
            // straight back out here.
            const isPhoneUser =
              (firebaseUser.providerData || []).some(
                (p) => p.providerId === "phone",
              ) || !!firebaseUser.phoneNumber;
            if (!firebaseUser.emailVerified && !isPhoneUser) {
              setCurrentUser(null);
              setCurrentRole("PASSENGER");
              setAuthMode("login");
              setAuthError(
                L("Please verify your email address using the link sent to your inbox, then log in."),
              );
              setCurrentView("AUTH");
              await signOut(auth);
              return;
            }

            const uid = firebaseUser.uid;
            const email = (firebaseUser.email || "").toLowerCase();

            // Admin scope comes only from the trusted Firestore record.
            const adminSnapshot = await getDoc(doc(db, "admins", uid));
            const isAdmin =
              adminSnapshot.exists() && adminSnapshot.data().enabled === true;
            const migrationResult = await migrateLegacyBrowserData({
              id: uid, email, role: isAdmin ? "ADMIN" : "PASSENGER",
              fullName: firebaseUser.displayName || email.split("@")[0],
            });
            if (migrationResult.complete === false) {
              throw new Error(`Legacy data migration is incomplete (${migrationResult.rejected} records failed). Your browser recovery data has been retained; retry after checking Firestore rules and connectivity.`);
            }

            let operatorApplication = null;

            if (!isAdmin) {
              operatorApplication = await getOperatorApplication(uid);
            }

            let role = "PASSENGER";

            if (isAdmin) {
              role = "ADMIN";
            } else if (operatorApplication?.status === "APPROVED") {
              role = "OPERATOR";
            } else if (operatorApplication?.status === "PENDING") {
              await signOut(auth);
              setCurrentUser(null);
              setCurrentRole("PASSENGER");
              setAuthMode("login");
              setAuthPurpose("OPERATOR");
              setAuthError(
                L("Your operator access request is pending admin approval."),
              );
              setCurrentView("AUTH");
              return;
            }

            const cloudProfile = await loadUserProfile(uid);

            const session = {
              id: uid,
              fullName:
                cloudProfile?.fullName ||
                firebaseUser.displayName ||
                email.split("@")[0],
              email,
              phone: cloudProfile?.phone || "",
              profilePhoto:
                cloudProfile?.photoURL ||
                cloudProfile?.profilePhoto ||
                firebaseUser.photoURL ||
                "",
              role,
              businessName:
                operatorApplication?.operatorProfile?.businessName || "",
              operatorStatus: operatorApplication?.status || "",
              operatorRejectionReason:
                operatorApplication?.rejectionReason || "",
            };

            setCurrentUser(session);
            setCurrentRole(role);
            setProfilePhoto(session.profilePhoto);
            setProfileForm({
              fullName: session.fullName,
              phone: normalizeIndianMobile(session.phone),
            });

            setPassengerDetails((prev) => ({
              ...prev,
              fullName: session.fullName,
              email: session.email,
              phone: normalizeIndianMobile(session.phone),
            }));

            setCurrentView(
              role === "ADMIN"
                ? "ADMIN_DASH"
                : role === "OPERATOR"
                  ? "OPERATOR_DASH"
                  : "HOME",
            );
          } catch (error) {
            console.error("Firebase session restoration failed:", error);
            setCurrentUser(null);
            setCurrentRole("PASSENGER");
            setCurrentView("HOME");
          } finally {
            if (active) {
              setAuthInitializing(false);
            }
          }
        });
      } catch (error) {
        console.error("Firebase initialization failed:", error);

        if (active) {
          setCurrentUser(null);
          setAuthInitializing(false);
        }
      }
    };

    initializeAuth();

    return () => {
      active = false;
      window.clearTimeout(authTimeout);
      unsubscribe();
    };
  }, []);
  // Operator signup is a single Account form (business name + consent here;
  // name/phone/email/password live in authForm). Identity/vehicle details
  // are collected later, after admin approval.
  const [opForm, setOpForm] = useState(EMPTY_OP_FORM);

  // Mobile fix (11 Dec 2026): every screen change starts at the top,
  // otherwise users land mid-page after Results -> Seats -> Checkout.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [currentView]);

  // Fresh open starts at the top: stop the browser restoring the previous
  // scroll position on reload, which drops operators mid-dashboard.
  useEffect(() => {
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
    window.scrollTo(0, 0);
  }, []);

  // Mobile Back button (11 Dec 2026): keep app views in browser history so
  // the phone Back button goes to the previous screen instead of leaving the site.
  const viewHistoryReadyRef = useRef(false);
  useEffect(() => {
    if (!viewHistoryReadyRef.current) {
      viewHistoryReadyRef.current = true;
      try {
        window.history.replaceState({ view: currentView }, "");
      } catch { /* history API unavailable; non-fatal */ }
    }
  }, []);
  useEffect(() => {
    try {
      if (window.history.state?.view !== currentView)
        window.history.pushState({ view: currentView }, "");
    } catch { /* history API unavailable; non-fatal */ }
  }, [currentView]);
  useEffect(() => {
    const onPopState = (e) => {
      const v = e.state?.view;
      if (typeof v === "string" && v) setCurrentView(v);
      else setCurrentView("HOME");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const setOp = (key, value) => setOpForm((p) => ({ ...p, [key]: value }));

  // Operator signup validation: account fields + consent only.
  const validateOperatorSignup = () => {
    if (!opForm.businessName.trim())
      return L("Enter your operator or business name.");
    if (!authForm.fullName.trim()) return L("Enter your full name.");
    if (!/^\+?[0-9\s-]{10,15}$/.test(authForm.phone.trim()))
      return L("Enter a valid phone number.");
    if (!isStrongPassword(authForm.password))
      return L("Password must be at least 8 characters, with a letter and a number.");
    if (authForm.password !== authForm.confirmPassword)
      return L("Passwords do not match.");
    if (!opForm.consent)
      return L("Confirm that the details are accurate to submit your request.");
    return "";
  };

  // Account-only operator profile. Identity, licence, vehicle and document
  // details are NOT collected at signup; the operator adds their vehicle
  // (with documents) from the operator portal after admin approval.
  const buildOperatorProfile = () => ({
    businessName: opForm.businessName.trim(),
    status: "PENDING_REVIEW",
    submittedAt: new Date().toISOString(),
  });


  const openAuth = (mode = "login", purpose = "PASSENGER") => {
    setAuthMode(mode);
    setAuthPurpose(purpose);
    setAuthError("");
    setEmailVerificationPending(false);
    setPendingVerificationEmail("");
    setCurrentView("AUTH");
  };

  // Phone par site khulte hi pehle login/signup (owner request, 13 Dec 2026):
  // mobile width, not logged in, once per session after splash. Desktop and
  // logged-in users land on HOME as before; guests can still go back/home.
  useEffect(() => {
    if (authInitializing || !splashDone || currentUser) return;
    if (window.innerWidth >= 768) return;
    if (sessionStorage.getItem("cs-mobile-auth-first") === "1") return;
    sessionStorage.setItem("cs-mobile-auth-first", "1");
    openAuth("login", "PASSENGER");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authInitializing, splashDone, currentUser]);

  const completeSignupAfterVerification = async (firebaseUser) => {
    const email = (firebaseUser.email || pendingVerificationEmail)
      .trim()
      .toLowerCase();

    // Save the cloud profile to Firestore.
    try {
      await saveUserProfile(firebaseUser.uid, {
        fullName: authForm.fullName.trim(),
        phone: authForm.phone.trim(),
        photoURL: "",
      });
    } catch (profileSaveError) {
      console.warn(
        "Firebase account created, but Firestore profile save failed:",
        profileSaveError,
      );
    }
    const requestedRole =
      authPurpose === "OPERATOR" ? "OPERATOR_PENDING" : "PASSENGER";
    const user = {
      id: firebaseUser.uid,
      fullName: authForm.fullName.trim(),
      email,
      phone: authForm.phone.trim(),
      role: requestedRole,
      profilePhoto: "",
      createdAt: new Date().toISOString(),
      ...(requestedRole === "OPERATOR_PENDING"
        ? { operatorProfile: buildOperatorProfile() }
        : {}),
    };
    if (requestedRole === "OPERATOR_PENDING") {
      try {
        await submitOperatorApplication(user.id, {
          fullName: user.fullName,
          email: user.email,
          phone: user.phone,
          operatorProfile: user.operatorProfile,
        });
      } catch (applicationError) {
        console.error(
          "Operator application could not be submitted to Firestore:",
          applicationError,
        );
        await signOut(auth).catch(() => {});
        setAuthMode("login");
        setAuthPurpose("OPERATOR");
        setAuthForm({
          fullName: "",
          email,
          phone: authForm.phone.trim(),
          password: "",
          confirmPassword: "",
        });
        setAuthError(
          L("Your Firebase account was created, but the operator application could not be submitted to the shared database. Check Firestore rules, then log in with Operator Login to retry submission."),
        );
        return;
      }
      await signOut(auth);
      setAuthForm({
        fullName: "",
        email,
        phone: "",
        password: "",
        confirmPassword: "",
      });
      setOpForm(EMPTY_OP_FORM);
      setAuthMode("login");
      setAuthPurpose("OPERATOR");
      showToast(
        L("Operator account submitted for admin review. Once approved, log in to the operator portal to add your vehicle and documents."),
        "info",
      );
      return;
    }
    const session = {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      role: requestedRole,
      profilePhoto: "",
    };
    setCurrentUser(session);
    setProfilePhoto("");
    setProfileForm({
      fullName: session.fullName || "",
      phone: session.phone || "",
    });
    setCurrentRole(session.role);
    setPassengerDetails((prev) => ({
      ...prev,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
    }));
    setAuthForm({
      fullName: "",
      email: "",
      phone: "",
      password: "",
      confirmPassword: "",
    });
    setCurrentView("HOME");
    showToast(L("Account created. You are now signed in."), "success");
  };

  const handleCheckEmailVerification = async () => {
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError("");
    try {
      const firebaseUser = auth.currentUser;
      if (!firebaseUser) {
        throw new Error(
          "Your signup session has expired. Please log in and try again.",
        );
      }

      await firebaseUser.reload();
      if (!firebaseUser.emailVerified) {
        setAuthError(
          L("Your email is not verified yet. Open the verification link in your inbox, then check again."),
        );
        return;
      }

      await firebaseUser.getIdToken(true);
      await completeSignupAfterVerification(firebaseUser);
      setEmailVerificationPending(false);
      setPendingVerificationEmail("");
    } catch (error) {
      console.error("Email verification check failed:", error);
      setAuthError(
        L(error?.message) ||
          L("Could not confirm email verification. Please try again."),
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleResendVerificationEmail = async () => {
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError("");
    try {
      if (!auth.currentUser) {
        throw new Error(
          "Your signup session has expired. Please create the account again or log in.",
        );
      }
      await sendEmailVerification(auth.currentUser);
      showToast(
        L("A new verification email has been sent. Check your inbox and spam folder."),
        "success",
      );
    } catch (error) {
      console.error("Resending verification email failed:", error);
      setAuthError(
        error?.code === "auth/too-many-requests"
          ? L("Too many verification emails were requested. Please wait before trying again.")
          : L(error?.message) || L("Could not resend the verification email."),
      );
    } finally {
      setAuthBusy(false);
    }
  };

  // Shared post-login setup (email login + phone OTP login, Phase 4).
  // Runs the admin check, legacy migration, operator-application check and
  // profile load, then sets the session and navigates. The email path calls
  // this AFTER its emailVerified check; the phone path skips that check
  // because the OTP itself is the verification. Throws on migration
  // failure (the caller shows the message); returns early (after signing
  // out) when the account may not use the requested purpose.
  const completeSignIn = async (firebaseUser, email) => {
    const adminSnapshot = await getDoc(doc(db, "admins", firebaseUser.uid));
    const isAdmin = adminSnapshot.exists() && adminSnapshot.data()?.enabled === true;
    const migrationResult = await migrateLegacyBrowserData({
      id: firebaseUser.uid, email, role: isAdmin ? "ADMIN" : "PASSENGER",
      fullName: firebaseUser.displayName || email.split("@")[0],
    });
    if (migrationResult.complete === false) {
      await signOut(auth);
      throw new Error(`Legacy data migration is incomplete (${migrationResult.rejected} records failed). Your local recovery data has been retained; retry after checking Firestore rules and connectivity.`);
    }

    let operatorApplication = null;
    try {
      operatorApplication = await getOperatorApplication(
        firebaseUser.uid,
      );

    } catch (applicationReadError) {
      console.error(
        "Could not verify the operator application from Firestore:",
        applicationReadError,
      );

      await signOut(auth);

      setAuthError(
        L("Unable to verify your account permissions. Please check your connection and try again."),
      );

      return;
    }
    const role = isAdmin
      ? "ADMIN"
      : operatorApplication?.status === "APPROVED"
        ? "OPERATOR"
        : operatorApplication?.status === "PENDING"
          ? "OPERATOR_PENDING"
          : "PASSENGER";
    if (
      authPurpose === "OPERATOR" &&
      role !== "OPERATOR" &&
      operatorApplication?.status !== "REJECTED" &&
      operatorApplication?.status !== "SUSPENDED"
    ) {
      await signOut(auth);
      setAuthError(
        role === "OPERATOR_PENDING"
          ? L("Your operator access request is pending admin approval.")
          : L("This account is not approved for operator access. Use Passenger Login or request operator access."),
      );
      return;
    }
    // REJECTED operators stay signed in as passengers so they can
    // re-apply from the banner; SUSPENDED operators likewise see why.
    if (authPurpose === "OPERATOR" && operatorApplication?.status === "REJECTED") {
      showToast(
        L("Your operator request was not approved: {0}", operatorApplication.rejectionReason || L("You can apply again.")),
        "error",
      );
    }
    if (authPurpose === "OPERATOR" && operatorApplication?.status === "SUSPENDED") {
      showToast(
        L("Your operator account is suspended: {0}", operatorApplication.rejectionReason || L("Please contact support.")),
        "error",
      );
    }
    if (authPurpose === "PASSENGER" && role !== "PASSENGER" && role !== "ADMIN") {
      await signOut(auth);
      setAuthError(
        role === "OPERATOR_PENDING"
          ? L("Your account is awaiting operator approval. Choose Operator Login to check access status.")
          : role === "OPERATOR"
            ? L("This is an operator account. Choose Operator Login to sign in.")
            : L("Passenger Login is only for passenger accounts."),
      );
      return;
    }
    // Firestore is the source of truth for the signed-in profile.
    let cloudProfile = null;
    try {
      cloudProfile = await loadUserProfile(firebaseUser.uid);
    } catch (profileError) {
      console.warn(
        "Could not load the Firestore profile:",
        profileError,
      );
    }
    const session = {
      id: firebaseUser.uid,
      fullName:
        cloudProfile?.fullName ||
        firebaseUser.displayName ||
        email.split("@")[0],
      email,
      // Phase 4: a phone user may have no profile phone yet — fall back to
      // the verified phone number from the OTP sign-in.
      phone: cloudProfile?.phone || firebaseUser.phoneNumber || "",
      profilePhoto:
        cloudProfile?.photoURL ||
        cloudProfile?.profilePhoto ||
        firebaseUser.photoURL ||
        "",
      businessName: operatorApplication?.operatorProfile?.businessName || "",
      operatorStatus: operatorApplication?.status || "",
      operatorRejectionReason: operatorApplication?.rejectionReason || "",
      role,
    };
    setCurrentUser(session);
    setProfilePhoto(session.profilePhoto || "");
    setProfileForm({
      fullName: session.fullName || "",
      phone: session.phone || "",
    });
    setCurrentRole(session.role);
    setPassengerDetails((prev) => ({
      ...prev,
      fullName: session.fullName,
      email: session.email,
      phone: normalizeIndianMobile(session.phone),
    }));
    setAuthForm({
      fullName: "",
      email: "",
      phone: "",
      password: "",
      confirmPassword: "",
    });
    setCurrentView(
      role === "OPERATOR"
        ? "OPERATOR_DASH"
        : role === "ADMIN"
          ? "ADMIN_DASH"
          : "HOME",
    );
    showToast(
      role === "OPERATOR"
        ? L("Welcome to the Operator Portal, {0}.", session.fullName || L("there"))
        : L("Welcome back, {0}.", session.fullName || L("there")),
      "success",
    );
  };

  // Phone OTP login success (Phase 4): the OTP itself is the verification,
  // so the shared post-login setup runs without the emailVerified check.
  const handlePhoneLoginSuccess = async (credential) => {
    setPhoneLoginOpen(false);
    setAuthError("");
    // Phone OTP sign-in silently CREATES an account when the number is not
    // registered. That must not happen: a new number goes to Sign up
    // instead, and the just-created empty account is removed (14 Dec 2026).
    const fbUser = credential.user;
    const createdMs = Date.parse(fbUser.metadata?.creationTime || "");
    const lastSignInMs = Date.parse(fbUser.metadata?.lastSignInTime || "");
    const isNewPhoneAccount =
      credential.additionalUserInfo?.isNewUser === true ||
      (Number.isFinite(createdMs) &&
        Number.isFinite(lastSignInMs) &&
        Math.abs(lastSignInMs - createdMs) < 5000 &&
        !fbUser.email);
    if (isNewPhoneAccount) {
      const phoneDigits = (fbUser.phoneNumber || "").replace(/\D/g, "").slice(-10);
      try { await fbUser.delete(); } catch { try { await signOut(auth); } catch { /* ignore */ } }
      setCurrentUser(null);
      setAuthMode("signup");
      setAuthForm((prev) => ({ ...prev, phone: phoneDigits || prev.phone }));
      setCurrentView("AUTH");
      setAuthError(
        "No account found with this phone number. Please sign up first, then log in.",
      );
      return;
    }
    try {
      await completeSignIn(credential.user, credential.user.email || "");
    } catch (err) {
      console.error("Phone login session setup failed:", err);
      setAuthError(L(err.message) || L("Could not finish signing you in."));
    }
  };

  // Google sign-in (passenger): Firebase popup shows the verified
  // ConfirmSeats branding on Google's consent screen. Google accounts are
  // email-verified, so the shared post-login setup runs directly.
  //
  // Popups are blocked in in-app browsers (WhatsApp / Instagram) and can
  // get stuck in an installed iOS app, so phones and in-app browsers use
  // a full-page redirect instead — the page reloads and the auth-state
  // listener signs the user in on return. Desktop keeps the popup.
  const shouldUseGoogleRedirect = () => {
    if (typeof window === "undefined") return false;
    const ua = window.navigator.userAgent || "";
    const standalone =
      window.matchMedia?.("(display-mode: standalone)")?.matches ||
      window.navigator.standalone === true;
    const inAppBrowser = /FBAN|FBAV|Instagram|WhatsApp|Line|; wv\)/i.test(ua);
    const mobile = /Mobi|Android|iPhone|iPad|iPod/i.test(ua);
    return standalone || inAppBrowser || mobile;
  };

  // One error mapping for both Google paths (popup + redirect): redirect
  // errors surface through getRedirectResult, not the auth listener.
  const googleSignInErrorMessage = (err) => {
    if (
      err.code === "auth/popup-closed-by-user" ||
      err.code === "auth/cancelled-popup-request"
    ) {
      return L("Google sign-in was cancelled. Please try again.");
    }
    if (err.code === "auth/popup-blocked") {
      return L("Your browser blocked the Google sign-in popup. Allow popups for this site and try again.");
    }
    if (err.code === "auth/operation-not-allowed") {
      return L("Google sign-in is not enabled yet. Please use email or phone OTP login.");
    }
    if (err.code === "auth/unauthorized-domain") {
      return L("This domain is not authorized for Google sign-in yet. Please use email or phone OTP login.");
    }
    if (err.code === "auth/account-exists-with-different-credential") {
      return L("An account with this email already exists with a different sign-in method. Please log in with email and password.");
    }
    return L(err.message) || L("Could not sign in with Google.");
  };

  // Surface Google redirect sign-in errors after a redirect return.
  // Success needs no handling here: the auth-state listener signs the
  // user in when the session is restored on page load.
  useEffect(() => {
    let active = true;
    getRedirectResult(auth).catch((err) => {
      if (!active) return;
      console.error("Google redirect sign-in failed:", err);
      setAuthError(googleSignInErrorMessage(err));
    });
    return () => {
      active = false;
    };
  }, []);

  const handleGoogleSignIn = async () => {
    setAuthError("");
    setAuthBusy(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      if (shouldUseGoogleRedirect()) {
        await signInWithRedirect(auth, provider);
        return;
      }
      const credential = await signInWithPopup(auth, provider);
      await completeSignIn(
        credential.user,
        (credential.user.email || "").toLowerCase(),
      );
    } catch (err) {
      console.error("Google sign-in failed:", err);
      setAuthError(googleSignInErrorMessage(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError("");
    const email = authForm.email.trim().toLowerCase();
    const password = authForm.password;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setAuthError(L("Enter a valid email address."));
      return;
    }
    if (authMode === "forgot") {
      setAuthBusy(true);
      try {
        // Firebase emails a secure, time-limited reset link. The password is
        // changed on Firebase's verified action page, never by matching local data.
        await sendPasswordResetEmail(auth, email);
        setAuthMode("login");
        setAuthForm((prev) => ({
          ...prev,
          email,
          phone: "",
          password: "",
          confirmPassword: "",
        }));
        showToast(
          L("If an account exists for that email, a password-reset link has been sent. Check your inbox and spam folder."),
          "success",
        );
      } catch (err) {
        // Avoid exposing whether an email is registered.
        if (err.code === "auth/invalid-email")
          setAuthError(L("Enter a valid email address."));
        else if (err.code === "auth/too-many-requests")
          setAuthError(L("Too many attempts. Please wait a while and try again."));
        else
          setAuthError(
            L("Could not send the reset email. Check your connection and Firebase Authentication settings, then try again."),
          );
      } finally {
        setAuthBusy(false);
      }
      return;
    }
    if (authMode === "signup" && authPurpose === "OPERATOR") {
      const operatorError = validateOperatorSignup();
      if (operatorError) {
        setAuthError(operatorError);
        return;
      }
    }
    if (authMode === "signup" && !isStrongPassword(password)) {
      setAuthError(
        L("Password must be at least 8 characters, with a letter and a number."),
      );
      return;
    }

    setAuthBusy(true);
    try {
      if (authMode === "signup") {
        if (!authForm.fullName.trim()) {
          setAuthError(L("Enter your full name."));
          return;
        }
        if (!/^\+?[0-9\s-]{10,15}$/.test(authForm.phone.trim())) {
          setAuthError(L("Enter a valid phone number."));
          return;
        }
        if (password !== authForm.confirmPassword) {
          setAuthError(L("Passwords do not match."));
          return;
        }
        const credential = await createUserWithEmailAndPassword(
          auth,
          email,
          password,
        );
        await updateProfile(credential.user, {
          displayName: authForm.fullName.trim(),
        });
        setPendingVerificationEmail(email);
        setSignupPhoneLinkPending(true);
        return;
      } else {
        // Mobile networks can leave Firebase sign-in pending for a long time.
        // Stop the spinner after 15 seconds and show a useful retry message.
        // If the original request completes after timing out, sign out that late session.
        let loginTimedOut = false;
        let loginTimer;
        const loginRequest = signInWithEmailAndPassword(
          auth,
          email,
          password,
        ).then((result) => {
          if (loginTimedOut) {
            signOut(auth).catch(() => {});
            throw new Error("LOGIN_REQUEST_TIMED_OUT");
          }
          return result;
        });
        const timeoutRequest = new Promise((_, reject) => {
          loginTimer = setTimeout(() => {
            loginTimedOut = true;
            reject(new Error("LOGIN_REQUEST_TIMED_OUT"));
          }, 15000);
        });
        let credential;
        try {
          credential = await Promise.race([loginRequest, timeoutRequest]);
        } finally {
          clearTimeout(loginTimer);
        }
        await credential.user.reload();
        if (!credential.user.emailVerified) {
          await signOut(auth);
          setAuthError(
            L("Please verify your email address using the link sent to your inbox before logging in."),
          );
          return;
        }

        // Shared post-login setup (also used by phone OTP login, Phase 4).
        await completeSignIn(credential.user, email);
      }
    } catch (err) {
      if (err.code === "auth/email-already-in-use") {
        setAuthError(
          L("An account with this email already exists. Please log in."),
        );
      } else if (err.code === "auth/weak-password")
        setAuthError(L("Choose a stronger password: at least 8 characters, with a letter and a number."));
      else if (
        err.code === "auth/invalid-credential" ||
        err.code === "auth/wrong-password" ||
        err.code === "auth/user-not-found"
      )
        setAuthError(L("Incorrect email or password."));
      else if (err.code === "auth/operation-not-allowed")
        setAuthError(
          L("Email/Password sign-in is not enabled in Firebase Authentication."),
        );
      else if (err.message === "LOGIN_REQUEST_TIMED_OUT")
        setAuthError(
          L("Login is taking too long. Check your phone internet connection and try again. If this keeps happening, check Firebase Authentication status and your website domain configuration."),
        );
      else if (!navigator.onLine)
        setAuthError(
          L("You appear to be offline. Connect to the internet and try again."),
        );
      else setAuthError(L(err.message) || L("Unable to complete authentication."));
    } finally {
      setAuthBusy(false);
    }
  };

  const finishSignupPhoneLink = async () => {
    setSignupPhoneLinkPending(false);
    setEmailVerificationPending(true);
    try {
      if (auth.currentUser) await sendEmailVerification(auth.currentUser);
      showToast(L("Verification email sent. Open the link in your inbox, then return here and select Check verification."), "success");
    } catch {
      setAuthError(L("Your account was created, but the verification email could not be sent. Use Resend verification below."));
    }
  };

  const handleDeleteAccount = async () => {
    if (!auth.currentUser || deleteAccountBusy) return;
    setDeleteAccountBusy(true);
    try {
      await deleteUser(auth.currentUser);
      setCurrentUser(null);
      setProfilePhoto("");
      setCurrentRole("PASSENGER");
      setDeleteAccountConfirm(false);
      setCurrentView("HOME");
      showToast(L("Your account has been deleted."), "success");
    } catch (err) {
      showToast(err.code === "auth/requires-recent-login" ? L("For security, sign in again and then delete your account.") : L("Could not delete your account. Please try again."), "error");
    } finally {
      setDeleteAccountBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Firebase sign-out failed:", error);
      // Clear the local session as well, so the UI does not remain on the account.
    }
    setCurrentUser(null);
    setProfilePhoto("");
    setProfileForm({ fullName: "", phone: "" });
    setCurrentRole("PASSENGER");
    setCurrentView("HOME");
    setAuthMode("login");
    setAuthPurpose("PASSENGER");
    showToast(L("You have been logged out."), "success");
  };

  const saveProfile = async () => {
    if (!currentUser) {
      openAuth("login");
      return;
    }

    const fullName = profileForm.fullName.trim();
    const phone = normalizeIndianMobile(profileForm.phone);

    if (!fullName) {
      showToast(L("Please enter your full name."), "error");
      return;
    }

    if (phone && !/^\+?[0-9\s-]{10,15}$/.test(phone)) {
      showToast(L("Please enter a valid phone number."), "error");
      return;
    }

    try {
      // Save to Firestore using the authenticated user's UID.
      const savedProfile = await saveUserProfile(currentUser.id, {
        fullName,
        phone,
        photoURL: profilePhoto || "",
      });

      const updatedUser = {
        ...currentUser,
        fullName: savedProfile.fullName,
        phone: savedProfile.phone,
        profilePhoto: savedProfile.profilePhoto,
      };

      // Update the session only after Firestore succeeds.
      setCurrentUser(updatedUser);
      setPassengerDetails((prev) => ({
        ...prev,
        fullName,
        phone,
      }));

      showToast(L("Profile saved successfully."), "success");
    } catch (error) {
      console.error("Profile save failed:", error);
      showToast(
        L(error?.message) || L("Could not save your profile. Please try again."),
        "error",
      );
    }
  };

  // Flash Toast Helper
  const showToast = (msg, type = "info") => {
    setToastMsg({ text: msg, type });
    setTimeout(() => setToastMsg(null), 4000);
  };

// Download the full ticket as a PDF (11 Dec 2026 fix: the ticket had no
// real download — only Print, which printed the whole page, and a QR-only
// PNG). Renders the #print-ticket card with html2pdf.js (lazy-loaded so
// the main bundle stays small); falls back to window.print() if the
// library fails to load or render.
//
// 13 Dec 2026: the PDF is built as a blob first. On iOS the blob is
// opened in a new tab instead of downloaded — iOS Safari and installed
// PWAs cannot reliably download blobs, and window.print() can fail
// silently there, so the browser's own PDF viewer (with its Share/Save
// options) is the way the passenger actually keeps the ticket.
const downloadTicketPdf = async () => {
  if (!latestBooking || downloadingTicket) return;
  const el = document.getElementById("print-ticket");
  if (!el) {
    window.print();
    return;
  }
  setDownloadingTicket(true);
  showToast(t("success.downloadingTicket"), "info");
  let blobUrl = null;
  try {
    const html2pdf = (await import("html2pdf.js")).default;
    const filename = `${latestBooking.id}-ticket.pdf`;
    const blob = await html2pdf()
      .set({
        margin: 8,
        filename,
        image: { type: "jpeg", quality: 0.95 },
        html2canvas: { scale: 2, useCORS: true },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
      })
      .from(el)
      .output("blob");
    blobUrl = URL.createObjectURL(blob);
    const isIOS = /iPhone|iPad|iPod/i.test(
      window.navigator.userAgent || "",
    );
    if (isIOS) {
      const opened = window.open(blobUrl, "_blank");
      if (opened) {
        showToast(t("success.ticketOpened"), "success");
      } else {
        // Popup blocked: fall back to the in-page print path.
        window.print();
      }
    } else {
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast(t("success.ticketDownloaded"), "success");
    }
  } catch {
    showToast(t("success.ticketDownloadFailed"), "warning");
    window.print();
  } finally {
    if (blobUrl) setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    setDownloadingTicket(false);
  }
};

  // Periodic Seat Lock Expiry Checker (toast is fired outside the state updater)
  const seatLocksRef = useRef([]);
  useEffect(() => {
    seatLocksRef.current = seatLocks;
  }, [seatLocks]);
  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      if (seatLocksRef.current.some((l) => l.expiresAt <= now)) {
        setSeatLocks((prev) => prev.filter((l) => l.expiresAt > now));
        showToast(
          L("Temporary seat reservation timeout expired. Seats released back to inventory."),
          "warning",
        );
      }
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Release this user's seat locks when they leave checkout without paying
  useEffect(() => {
    if (
      currentView !== "CHECKOUT" &&
      currentView !== "SUCCESS" &&
      selectedTrip &&
      selectedSeats.length
    ) {
      setSeatLocks((prev) =>
        prev.filter(
          (l) =>
            !(
              l.tripId === selectedTrip.id &&
              l.seats.some((x) => selectedSeats.includes(x))
            ),
        ),
      );
      releaseRemoteSeatLock(ownRemoteLockRef.current);
      ownRemoteLockRef.current = null;
      setActiveLockTimer(0);
    }
  }, [currentView]);

  // Operator-cancel reconciliation (13 Dec 2026): when the operator
  // cancels a trip, a CONFIRMED booking must not stay "Confirmed" with
  // no refund. The Cloud Function (onTripChanged) does this server-side
  // when functions deploy; until then the passenger's own session does
  // it once per booking through the existing cancel path
  // (cancelBookingWithSeats — allowed by the rules for the booking
  // owner), refunding the FULL advance (0 for CASH, which paid nothing)
  // and releasing the seat claims. Failures are silent on purpose: the
  // function may already have cancelled it, or the trip may have been
  // cancelled before this session loaded.
  useEffect(() => {
    if (!currentUser?.id || !trips?.length || !bookings?.length) return;
    bookings.forEach((bkg) => {
      if (bkg.status !== "CONFIRMED") return;
      if (bkg.passengerId !== currentUser.id) return;
      if (operatorCancelReconciledRef.current.has(bkg.id)) return;
      const trip = trips.find((t) => t.id === bkg.tripId);
      if (!trip || trip.status !== "CANCELLED") return;
      operatorCancelReconciledRef.current.add(bkg.id);
      const refundAmt =
        bkg.paymentMode === "CASH" ? 0 : Math.max(0, bkg.advancePaid || 0);
      cancelBookingWithSeats(bkg, refundAmt, currentUser).catch(() => {});
    });
  }, [trips, bookings, currentUser]);

  // Family live-trip share link (?track=TRIP-…&share=1, 13 Dec 2026):
  // open the Track Bus view for that trip without signing in. Applied
  // once, as soon as the public trip list has loaded.
  useEffect(() => {
    if (sharedLinkHandledRef.current) return;
    if (typeof window === "undefined" || !trips?.length) return;
    let trackId = null;
    try {
      trackId = new URLSearchParams(window.location.search).get("track");
    } catch {
      trackId = null;
    }
    if (!trackId) {
      sharedLinkHandledRef.current = true;
      return;
    }
    const trip = trips.find((t) => t.id === trackId);
    if (!trip) return; // trips still loading — retry on the next update
    sharedLinkHandledRef.current = true;
    setTrackTrip(trip);
    setCurrentView("TRACK");
  }, [trips]);

  // Foreground push alerts (13 Dec 2026): while the app is open, an
  // incoming FCM message shows as a toast. Background delivery is
  // handled by the same single service worker, public/sw.js.
  useEffect(() => {
    if (!currentUser?.id) return undefined;
    return listenForegroundAlerts((payload) => {
      const title = payload?.notification?.title || L("Trip update");
      const body = payload?.notification?.body || "";
      showToast(body ? `${title}: ${body}` : title, "info");
    });
  }, [currentUser?.id]);

  // Active Lock Countdown Timer
  useEffect(() => {
    if (!activeLockTimer || activeLockTimer <= 0) return;
    const timer = setInterval(() => {
      setActiveLockTimer((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setSelectedSeats([]);
          releaseRemoteSeatLock(ownRemoteLockRef.current);
          ownRemoteLockRef.current = null;
          showToast(
            L("Your 10-minute seat lock has expired. Please select seats again."),
            "error",
          );
          if (currentView === "CHECKOUT") setCurrentView("SEATS");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [activeLockTimer, currentView]);

  // Operators never use passenger features: keep them locked in the
  // operator portal even if a passenger view is requested (brand click,
  // role switcher, deep link).
  useEffect(() => {
    if (currentUser?.role !== "OPERATOR") return;
    if (currentRole !== "OPERATOR") setCurrentRole("OPERATOR");
    if (
      currentView === "HOME" ||
      currentView === "SEARCH" ||
      currentView === "SEATS" ||
      currentView === "CHECKOUT" ||
      currentView === "SUCCESS" ||
      currentView === "MY_BOOKINGS" ||
      currentView === "TRACK"
    ) {
      setCurrentView("OPERATOR_DASH");
    }
  }, [currentUser?.role, currentRole, currentView]);

  // Computed stops sequence
  const fromStop =
    AUTHORIZED_STOPS.find((s) => s.id === searchQuery.fromStopId) ||
    AUTHORIZED_STOPS[0];
  const toStop =
    AUTHORIZED_STOPS.find((s) => s.id === searchQuery.toStopId) ||
    AUTHORIZED_STOPS[8];
  const isReverseTrip = fromStop.id === toStop.id;

  // Filter Available Trips with Segment-Based Availability & Group Size Criteria
  // Per-trip fee (16 Dec 2026): a published trip stays visible — there is
  // published trips stay visible to passengers.
  const searchResults = useMemo(() => {
    if (isReverseTrip) return [];

    // Collapse duplicate schedules (same vehicle, route, date and departure).
    // This prevents duplicate cards if older writes created duplicate trip docs.
    const seenSchedules = new Set();

    return trips
      // Active (running) trips stay bookable for stops the vehicle has
      // not crossed yet (14 Dec 2026): e.g. car at Faizabad, passenger
      // can still book Azamgarh -> Mau. The operator marks the current
      // stop on the trip; unmarked running trips remain bookable.
      .filter((t) => t.status === "SCHEDULED" || t.status === "IN_PROGRESS")
      // Route + direction filter (14 Dec 2026): the car must actually
      // serve the searched From -> To on its own route, in that
      // direction. Boarding at an intermediate stop is allowed; the
      // reverse direction and other branches (Gorakhpur/Varanasi) are
      // not. Before this, scheduled trips were not route-filtered at
      // all, so any car showed for any search.
      .filter((t) => tripServesSegment(t, fromStop.id, toStop.id))
      .filter((t) => {
        if (t.status !== "IN_PROGRESS") return true;
        // Running car: bookable only for stops it has not crossed yet.
        return !tripHasCrossedStop(t, fromStop.id);
      })
      .filter((t) => t.status === "IN_PROGRESS" || !t.date || t.date >= new Date().toISOString().slice(0, 10)) // hide past trips
      // Journey date: only trips running on the date the passenger picked.
      // Trips without a date (legacy/seed) still show; a cleared date
      // input also falls back to showing all upcoming trips.
      .filter(
        (t) =>
          t.status === "IN_PROGRESS" ||
          !searchQuery.date || !t.date || t.date === searchQuery.date,
      )
      .filter((t) => {
        const scheduleKey = [
          t.vehicleId,
          t.originId,
          t.destinationId,
          t.date || "",
          t.departureTime || "",
        ].join("|");
        if (seenSchedules.has(scheduleKey)) return false;
        seenSchedules.add(scheduleKey);
        return true;
      })
      .filter((t) => {
        const vehicle = vehicles.find((v) => v.id === t.vehicleId);
        return vehicle && vehicle.status === "APPROVED";
      })
      .map((t) => {
        const vehicle = vehicles.find((v) => v.id === t.vehicleId);
        const capacity = vehicle ? vehicle.approvedCapacity : 12;
        const occupied = getOccupiedSeatsForSegment(
          t.id,
          fromStop.sequence,
          toStop.sequence,
          bookings,
          effectiveSeatLocks,
          t.blockedSeats || [],
        );
        const availableSeatsCount = Math.max(0, capacity - occupied.length);
        const totalTripFare = calculateFare(t, fromStop.id, toStop.id);
        const totalGroupFare = totalTripFare * searchQuery.passengersCount;
        const groupAdvance = 20 * searchQuery.passengersCount;
        const groupBalance = totalGroupFare - groupAdvance;

        return {
          ...t,
          vehicle,
          totalCapacity: capacity,
          occupiedSeatNumbers: occupied,
          availableCount: availableSeatsCount,
          farePerPassenger: totalTripFare,
          totalGroupFare,
          groupAdvance,
          groupBalance,
          canFitGroup: availableSeatsCount >= searchQuery.passengersCount,
        };
      })
      .filter((t) => t.canFitGroup); // Group Booking Rule: ONLY vehicles accommodating entire group
  }, [
    trips,
    vehicles,
    bookings,
    effectiveSeatLocks,
    searchQuery,
    fromStop,
    toStop,
    isReverseTrip,
  ]);

  // MMT-style result filters: sort + AC-only + time of day.
  const filteredSearchResults = useMemo(() => {
    let list = [...searchResults];
    if (resultAcOnly) {
      list = list.filter((tr) =>
        (tr.vehicle?.category || "").toUpperCase().includes("AC"),
      );
    }
    if (resultWomenOnly) {
      list = list.filter((tr) => tr.womenOnly === true);
    }
    if (resultTimeOfDay !== "ALL") {
      list = list.filter((tr) => {
        const h = parseInt(
          String(tr.departureTime || "00:00").split(":")[0],
          10,
        );
        if (resultTimeOfDay === "MORNING") return h < 12;
        if (resultTimeOfDay === "AFTERNOON") return h >= 12 && h < 17;
        return h >= 17;
      });
    }
    if (resultSort === "FARE_ASC")
      list.sort((a, b) => a.totalGroupFare - b.totalGroupFare);
    else if (resultSort === "FARE_DESC")
      list.sort((a, b) => b.totalGroupFare - a.totalGroupFare);
    else if (resultSort === "TIME_ASC")
      list.sort((a, b) =>
        String(a.departureTime).localeCompare(String(b.departureTime)),
      );
    else if (resultSort === "TIME_DESC")
      list.sort((a, b) =>
        String(b.departureTime).localeCompare(String(a.departureTime)),
      );
    return list;
  }, [searchResults, resultSort, resultAcOnly, resultWomenOnly, resultTimeOfDay]);

  // Handle Initiating Seat Selection. Guests may VIEW the seat map (preview
  // mode, 11 Dec 2026): the map shows live occupied seats from the public
  // seatMaps claims, but seat buttons are disabled and reserving still
  // needs sign-in (toggleSeatSelection + proceedToCheckout both guard it).
  const startSeatSelection = (tripResult) => {
    setSelectedTrip(tripResult);
    setSelectedSeats([]);
    setWholeCar(false);
    prevGroupSizeRef.current = null;
    setActiveLockTimer(null);
    // Phase 4: a fresh search selection is a new booking, not a reschedule.
    setRescheduleMeta(null);
    setCurrentView("SEATS");
  };

  // Seat Click Handler. Guests browse the map read-only (preview mode):
  // tapping a seat asks them to sign in instead of selecting it.
  const toggleSeatSelection = (seatNum) => {
    if (!currentUser?.id) {
      showToast(L("Please log in to reserve seats."), "info");
      openAuth("login");
      return;
    }
    if (isOperatorAccount) {
      showToast(
        L("Operator accounts cannot book tickets. Please use a passenger account."),
        "warning",
      );
      return;
    }
    // Whole-car mode on: tapping any single seat drops back to
    // choosing seats first (the tap itself does not select).
    if (wholeCar) {
      exitWholeCar();
      return;
    }
    const occupied = getOccupiedSeatsForSegment(
      selectedTrip.id,
      fromStop.sequence,
      toStop.sequence,
      bookings,
      effectiveSeatLocks,
      selectedTrip.blockedSeats || [],
    );
    if (occupied.includes(seatNum)) {
      showToast(
        L("Seat #{0} is already reserved for this segment of the expressway.", seatNum),
        "error",
      );
      return;
    }

    // Multi-seat booking (14 Dec 2026): a passenger can select more
    // seats than they searched for — the passenger count follows the
    // seats actually selected, so fare/advance/checkout stay in sync.
    // Cap is the vehicle capacity (and the 12-seat booking-rule limit).
    const seatCap = Math.min(selectedTrip.totalCapacity || 12, 12);
    if (selectedSeats.includes(seatNum)) {
      const next = selectedSeats.filter((s) => s !== seatNum);
      setSelectedSeats(next);
      setSearchQuery((prev) => ({
        ...prev,
        passengersCount: Math.max(1, next.length),
      }));
    } else {
      if (selectedSeats.length >= seatCap) {
        showToast(
          L("You can book up to {0} seat(s) on this vehicle.", seatCap),
          "info",
        );
        return;
      }
      const next = [...selectedSeats, seatNum].sort((a, b) => a - b);
      setSelectedSeats(next);
      setSearchQuery((prev) => ({ ...prev, passengersCount: next.length }));
    }
  };

  // Whole-car booking (13 Dec 2026): leave whole-car mode and restore
  // the group size the passenger searched with.
  const exitWholeCar = () => {
    setWholeCar(false);
    setSelectedSeats([]);
    if (prevGroupSizeRef.current) {
      setSearchQuery((prev) => ({
        ...prev,
        passengersCount: prevGroupSizeRef.current,
      }));
      prevGroupSizeRef.current = null;
    }
  };

  // Whole-car booking (13 Dec 2026): select every seat of the vehicle
  // at once. Only offered when every seat on this segment is free and
  // the vehicle has at most 12 seats (the booking rules cap a booking
  // at 12 seats). The fare is the normal per-seat fare times the seat
  // count — no special whole-car price exists in the code yet.
  const toggleWholeCar = () => {
    if (!selectedTrip || lockingSeats) return;
    if (wholeCar) {
      exitWholeCar();
      return;
    }
    const capacity = selectedTrip.totalCapacity || 0;
    if (capacity <= 0 || capacity > 12) return;
    prevGroupSizeRef.current = searchQuery.passengersCount;
    setWholeCar(true);
    setSelectedSeats(Array.from({ length: capacity }, (_, i) => i + 1));
    setSearchQuery((prev) => ({ ...prev, passengersCount: capacity }));
  };

  // Lock Seats and Proceed to Checkout
  const proceedToCheckout = async () => {
    // Women-only trip guard (14 Dec 2026): nobody should book it by
    // mistake — the passenger must confirm Female in Passenger details.
    if (selectedTrip?.womenOnly && passengerDetails.gender !== "Female") {
      showToast(
        L("This is a women-only ride. Please select Female in Passenger details to book, or choose another trip."),
        "warning",
      );
      return;
    }
    if (isOperatorAccount) {
      showToast(
        L("Operator accounts cannot book tickets. Please use a passenger account."),
        "warning",
      );
      return;
    }
    if (selectedSeats.length !== searchQuery.passengersCount) {
      showToast(
        L("Please select exactly {0} seat(s) for your group.", searchQuery.passengersCount),
        "warning",
      );
      return;
    }

    // Booking needs a signed-in user (the remote lock and the booking
    // itself are both owner-scoped).
    if (!currentUser?.id) {
      showToast(L("Please sign in to continue with your booking."), "warning");
      openAuth("login");
      return;
    }

    // Concurrency Check: re-verify no seat was snatched in the background
    const occupied = getOccupiedSeatsForSegment(
      selectedTrip.id,
      fromStop.sequence,
      toStop.sequence,
      bookings,
      effectiveSeatLocks,
      selectedTrip.blockedSeats || [],
    );
    const collision = selectedSeats.some((s) => occupied.includes(s));
    if (collision) {
      showToast(
        L("One or more selected seats were just locked by another passenger. Please pick again."),
        "error",
      );
      return;
    }

    // Create 10-minute lock
    const lockObj = {
      lockId: "LOCK-" + Date.now(),
      tripId: selectedTrip.id,
      seats: selectedSeats,
      originSeq: Math.min(fromStop.sequence, toStop.sequence),
      destSeq: Math.max(fromStop.sequence, toStop.sequence),
      expiresAt: Date.now() + 10 * 60 * 1000, // 10 minutes
    };

    setLockingSeats(true);
    setSeatLocks((prev) => [...prev, lockObj]);
    // Mirror the lock to Firestore so other users see the seats live.
    // The remote lock is the real guard: if it fails, STOP here and do
    // NOT go to payment. A collision means another passenger just took
    // the seat; any other failure means the lock could not be verified.
    // (Without Firestore no booking can be created anyway, so there is
    // no working offline checkout to preserve.)
    let remoteLockId = null;
    try {
      remoteLockId = await createRemoteSeatLock({
        tripId: lockObj.tripId,
        seats: lockObj.seats,
        originSeq: lockObj.originSeq,
        destSeq: lockObj.destSeq,
        userId: currentUser?.id,
      });
    } catch (err) {
      // Roll the local lock back so the seats show as free again.
      setSeatLocks((prev) => prev.filter((l) => l.lockId !== lockObj.lockId));
      console.warn("Remote seat lock failed, checkout stopped:", err);
      showToast(
        err?.message === "SEAT_LOCK_COLLISION"
          ? L("One or more selected seats were just locked by another passenger. Please pick again.")
          : L("Could not lock the selected seats. Please check your connection and try again."),
        "error",
      );
      setLockingSeats(false);
      return;
    }
    ownRemoteLockRef.current = remoteLockId;
    setLockingSeats(false);
    setActiveLockTimer(600); // 600 seconds
    setCurrentView("CHECKOUT");
    // Default payment mode: online when Razorpay is configured, else cash.
    setPayMode(isRazorpayConfigured() ? "RAZORPAY" : "CASH");
    setUtrInput("");
    showToast(
      L("Seats temporarily locked for 10:00 minutes. Please complete advance payment."),
      "info",
    );
  };

  // This trip's operator UPI ID (public operatorStatus doc) and the
  // upi://pay link shown at checkout for direct-UPI bookings.
  const operatorUpiId =
    operatorStatusMap[selectedTrip?.operatorId || ""]?.upiId || "";
  const upiPayString =
    operatorUpiId && selectedTrip
      ? `upi://pay?pa=${encodeURIComponent(operatorUpiId)}&pn=${encodeURIComponent(
          selectedTrip.operatorName || "ConfirmSeats",
        )}&am=${20 * selectedSeats.length}&cu=INR`
      : "";

  // Pre-fill the operator's UPI ID field when the profile settings open.
  useEffect(() => {
    if (showProfileSettings && currentUser?.role === "OPERATOR") {
      setUpiIdInput(operatorStatusMap[currentUser.id]?.upiId || "");
    }
    // Only sync on open — operatorStatusMap is intentionally not a dep so
    // typing in the field is never overwritten by the live subscription.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showProfileSettings, currentUser?.id, currentUser?.role]);

  // Razorpay Checkout for the ₹20/passenger advance. Fails closed: with no
  // Razorpay key (or if checkout cannot open) NO booking is confirmed.
  const handleRazorpayPayment = async () => {
    if (!isRazorpayConfigured()) {
      showToast(
        L("Online payment is not available right now, so the booking was not confirmed. Please try again later."),
        "error",
      );
      return;
    }
    setPaymentSimState("PROCESSING");
    try {
      await openRazorpayCheckout({
        amountRupees: 20 * selectedSeats.length,
        description: L("ConfirmSeats advance — {0} to {1}, seats {2}", fromStop.id, toStop.id, selectedSeats.join(", ")),
        prefill: {
          name: passengerDetails.fullName,
          email: passengerDetails.email,
          phone: passengerDetails.phone,
        },
        onSuccess: (response) => {
          razorpayPaymentIdRef.current =
            response?.razorpay_payment_id || null;
          executeAdvancePayment();
        },
        onDismiss: () => {
          setPaymentSimState("IDLE");
          showToast(
            L("Razorpay payment was not completed. Your seats stay locked until the timer ends."),
            "warning",
          );
        },
      });
    } catch (err) {
      console.warn("Razorpay checkout failed; booking not confirmed:", err);
      setPaymentSimState("IDLE");
      showToast(
        L("Razorpay could not be opened, so no payment was taken and the booking was not confirmed. Your seats stay locked until the timer ends."),
        "error",
      );
    }
  };

  // Admin Action: toggle free publishing for an operator (per-trip fee
  // exemption). Stored on operatorStatus/{uid}.freePublish; rules allow
  // only admins to change it, operators can never grant it to themselves.
  const handleToggleFreePublish = async (operatorId, nextValue) => {
    if (!currentUser || !operatorId) return;
    try {
      await setDoc(
        doc(db, "operatorStatus", operatorId),
        {
          operatorId,
          freePublish: nextValue,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      recordAdminAudit(
        nextValue ? "FREE_PUBLISHING_ON" : "FREE_PUBLISHING_OFF",
        "operator",
        operatorId,
        "Free publishing " + (nextValue ? "turned ON" : "turned OFF") + " for operator " + operatorId + ".",
      );
      showToast(
        nextValue ? t("tripFee.freeOn") : t("tripFee.freeOff"),
        "success",
      );
    } catch (error) {
      console.error("Free publishing toggle could not be saved:", error);
      showToast(
        L("Could not save this right now. Please try again."),
        "error",
      );
    }
  };

  // Admin Action: reset/extend an operator's one 14-day free trial.
  // Rules allow only admins to change trial fields once set; operators
  // can set them exactly once (first publish) and never extend them.
  const handleResetTrial = async (operatorId) => {
    if (!currentUser || !operatorId) return;
    try {
      await setDoc(
        doc(db, "operatorStatus", operatorId),
        {
          operatorId,
          trialStartedAt: serverTimestamp(),
          trialEndsAt: Timestamp.fromMillis(
            Date.now() + FREE_TRIAL_DURATION_MS,
          ),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      recordAdminAudit(
        "TRIAL_RESET",
        "operator",
        operatorId,
        "14-day free trial reset for operator " + operatorId + ".",
      );
      showToast(t("tripFee.trialResetDone"), "success");
    } catch (error) {
      console.error("Trial reset could not be saved:", error);
      showToast(
        L("Could not save this right now. Please try again."),
        "error",
      );
    }
  };

  // Which publish-fee note an operator should see right now.
  const publishFeeNote = (operatorId) => {
    const status = operatorStatusMap[operatorId];
    if (isFreePublishOperator(status)) return t("tripFee.freeNote");
    if (isTrialActive(status)) {
      return t("tripFee.trialNote").replace(
        "{days}",
        String(trialDaysLeft(status)),
      );
    }
    if (!hasTrialStarted(status)) return t("tripFee.trialNotStarted");
    return t("tripFee.trialEnded");
  };

  // Fields every booking carries, whatever the payment mode.
  const buildBookingBase = () => {
    const totalFare = selectedTrip.farePerPassenger * selectedSeats.length;
    const advancePaid = 20 * selectedSeats.length;
    return {
      id: "CS-" + Math.floor(100000 + Math.random() * 900000),
      passengerId: currentUser.id,
      operatorId: selectedTrip.operatorId || "",
      tripId: selectedTrip.id,
      vehicleId: selectedTrip.vehicleId,
      // Phone-OTP passengers have no email (undefined) — booking fields
      // must never be undefined or the save is rejected before Firestore.
      passengerName: passengerDetails.fullName || currentUser.fullName || "",
      passengerPhone: passengerDetails.phone || currentUser.phone || "",
      passengerEmail: passengerDetails.email || currentUser.email || "",
      seats: selectedSeats,
      originId: fromStop.id,
      destinationId: toStop.id,
      originSeq: Math.min(fromStop.sequence, toStop.sequence),
      destSeq: Math.max(fromStop.sequence, toStop.sequence),
      totalFare,
      advancePaid, // Strict rule: ₹20 belongs strictly to operator
      balanceDue: totalFare - advancePaid,
      balanceStatus: "PENDING",
      balanceMethod:
        selectedTrip.acceptedPaymentMethods === "APP" ? "APP" : "ON_BOARD",
      operatorReportedCollected: false,
      bookingTime: new Date()
        .toISOString()
        .replace("T", " ")
        .substring(0, 16),
      groupSize: selectedSeats.length,
      // Payment-fallback fields: empty / false unless the mode sets them.
      utr: "",
      cashCollected: false,
      // Phase 4: reschedule link — "" for a normal booking, the old booking
      // id when this booking replaces a cancelled one. Always present:
      // the rules require this field on EVERY new booking.
      rescheduledFrom: rescheduleMeta?.rescheduledFrom || "",
      passengerGender: passengerDetails.gender || "",
      luggage: luggageOption,
      pickupLat: pickupPin ? pickupPin.lat : null,
      pickupLng: pickupPin ? pickupPin.lng : null,
      // Boarding/drop points copied from the trip so the ticket shows
      // them even if the trip doc later changes. Only set when the trip
      // has them (older trips do not) — rules allow them as optional.
      ...(selectedTrip.boardingPoint
        ? { boardingPoint: selectedTrip.boardingPoint }
        : {}),
      ...(selectedTrip.dropPoint ? { dropPoint: selectedTrip.dropPoint } : {}),
    };
  };

  // Save a booking to Firestore first (booking + seat claims in one
  // transaction), then show the ticket. Shared by all three payment modes.
  // Returns false (and shows an error toast) when the booking could not be
  // saved — no ticket is shown in that case.
  const finalizeBooking = async (
    newBooking,
    seatTakenToast,
    saveFailedToast,
    successToast,
  ) => {
    if (myBlock?.blocked === true) {
      setPaymentSimState("FAILED");
      showToast(
        L("Your account is blocked from booking. Please contact support."),
        "error",
      );
      return false;
    }
    // A stale ID token can still say email_verified=false after the user
    // verified their email, and Firestore rules then reject the booking
    // with permission-denied. Refresh the token first; if the email is
    // genuinely unverified, say so clearly and resend the link.
    try {
      const fbUser = auth.currentUser;
      if (fbUser) {
        await fbUser.reload();
        await fbUser.getIdToken(true);
        const isPhoneUser =
          (fbUser.providerData || []).some((pr) => pr.providerId === "phone") ||
          !!fbUser.phoneNumber;
        if (!fbUser.emailVerified && !isPhoneUser) {
          try { await sendEmailVerification(fbUser); } catch { /* already sent recently */ }
          setPaymentSimState("FAILED");
          showToast(
            "Your email is not verified yet, so the booking cannot be saved. We have sent a verification link to your inbox — open it, then try booking again.",
            "error",
          );
          return false;
        }
      }
    } catch { /* token refresh is best-effort; booking attempt continues */ }
    try {
      await createBookingWithSeats(newBooking, currentUser);
    } catch (error) {
      console.error("Booking could not be saved:", error);
      setPaymentSimState("FAILED");
      const seatGone =
        error?.message === "SEAT_ALREADY_BOOKED" ||
        error?.message === "SEAT_LOCK_COLLISION";
      const utrProblem =
        error?.message === "UTR_ALREADY_USED" ||
        error?.message === "UTR_INVALID";
      showToast(
        seatGone
          ? seatTakenToast
          : utrProblem
            ? error.message === "UTR_ALREADY_USED"
              ? L("This UTR was already used for another booking. Please check the UTR and try again.")
              : L("Please enter a valid UTR (6-64 letters or digits, as shown in your UPI app).")
            : `${saveFailedToast} (${error?.code || error?.message || L("unknown error")})`,
        "error",
      );
      return false;
    }

    // Commit booking and purge locks
    setBookings((prev) => [newBooking, ...prev]);
    setSeatLocks((prev) =>
      prev.filter(
        (l) =>
          !(
            l.tripId === selectedTrip.id &&
            l.seats.some((s) => selectedSeats.includes(s))
          ),
      ),
    );
    // Release the remote lock — seats are now a confirmed booking.
    releaseRemoteSeatLock(ownRemoteLockRef.current);
    ownRemoteLockRef.current = null;


    setLatestBooking(newBooking);
    razorpayPaymentIdRef.current = null;
    // Phase 4: the reschedule link is consumed by this booking; a later
    // unrelated booking must not carry it.
    setRescheduleMeta(null);
    setPaymentSimState("SUCCESS");
    setActiveLockTimer(null);
    // Back-button fix (11 Dec 2026): clear the seats and replace the
    // CHECKOUT history entry with SUCCESS, so Back never reopens Checkout
    // with the pay button enabled for an already-booked seat.
    setSelectedSeats([]);
    try {
      window.history.replaceState({ view: "SUCCESS" }, "");
    } catch { /* history API unavailable; non-fatal */ }
    setCurrentView("SUCCESS");
    showToast(successToast, "success");
    return true;
  };

  // Cash at boarding: no money moves now. The booking is CONFIRMED with
  // paymentMode CASH; the operator collects the advance at boarding and
  // marks it collected from their manifest.
  const handleCashBooking = async () => {
    if (paymentSimState === "PROCESSING") return;
    setPaymentSimState("PROCESSING");
    const base = buildBookingBase();
    const newBooking = {
      ...base,
      paymentStatus: "PENDING",
      razorpayPaymentId: null,
      paymentMode: "CASH",
      status: "CONFIRMED",
    };
    await finalizeBooking(
      newBooking,
      L("Those seats were just taken by another passenger. No payment was taken."),
      L("The booking could not be saved. No payment was taken — please try again."),
      L("Seat confirmed! Pay ₹{0} cash to the operator when you board.", base.advancePaid),
      L("Booking {0} confirmed (cash at boarding): ₹{1} advance due at boarding for seats [{2}] on route {3}->{4}.", base.id, base.advancePaid, selectedSeats.join(", "), fromStop.id, toStop.id),
    );
  };

  // Direct UPI: the passenger has already paid the operator's UPI ID and
  // enters the UTR. The booking is PENDING_VERIFICATION with its seats held
  // until the operator confirms (or rejects) the payment.
  const handleUpiBooking = async () => {
    if (paymentSimState === "PROCESSING") return;
    const utr = utrInput.trim();
    if (!utr || utr.length > 64) {
      showToast(t("checkout.utrRequired"), "error");
      return;
    }
    if (await isUtrAlreadyUsed(selectedTrip?.operatorId || "", utr)) {
      showToast(
        L("This UTR was already used for another booking. Please check the UTR and try again."),
        "error",
      );
      return;
    }
    setPaymentSimState("PROCESSING");
    const base = buildBookingBase();
    const newBooking = {
      ...base,
      paymentStatus: "PENDING",
      razorpayPaymentId: null,
      paymentMode: "UPI_MANUAL",
      utr,
      status: "PENDING_VERIFICATION",
    };
    await finalizeBooking(
      newBooking,
      L("Those seats were just taken by another passenger. Please contact the operator with your UTR for a refund."),
      L("The booking could not be saved. Please contact the operator with your UTR — your UPI payment went directly to them."),
      L("Payment sent! Your seats are held while the operator confirms UTR {0}.", utr),
      L("Booking {0} created (UPI manual, UTR {1}): ₹{2} advance paid directly to operator, awaiting verification, seats [{3}] on route {4}->{5}.", base.id, utr, base.advancePaid, selectedSeats.join(", "), fromStop.id, toStop.id),
    );
  };

  // Execute ₹20 Advance Payment
  const executeAdvancePayment = () => {
    setPaymentSimState("PROCESSING");

    setTimeout(async () => {
      // Fail closed: a booking is only confirmed against a real payment id.
      if (!razorpayPaymentIdRef.current) {
        setPaymentSimState("FAILED");
        showToast(
          L("Payment could not be confirmed, so the booking was not created. Seats remain locked until timer ends."),
          "error",
        );
        return;
      }

      // Atomic Booking Creation
      const base = buildBookingBase();
      const newBooking = {
        ...base,
        paymentStatus: "ADVANCE_PAID",
        razorpayPaymentId: razorpayPaymentIdRef.current || null,
        paymentMode: "RAZORPAY",
        status: "CONFIRMED",
      };

      // Save to Firestore FIRST (booking + seat claims in one transaction).
      // The ticket is only shown as confirmed once it really exists in the cloud.
      await finalizeBooking(
        newBooking,
        L("Those seats were just taken by another passenger. Payment {0} will need a refund — please contact support.", razorpayPaymentIdRef.current),
        L("Your payment {0} went through but the booking could not be saved. Please contact support with this payment ID.", razorpayPaymentIdRef.current),
        L("Seat confirmed! ₹{0} operator advance authorized.", base.advancePaid),
        L("Booking {0} confirmed: ₹{1} advance paid for seats [{2}] on route {3}->{4}.", base.id, base.advancePaid, selectedSeats.join(", "), fromStop.id, toStop.id),
      );
    }, 1200);
  };

  // Cancel confirm step (Phase 4): show the refund amount + a link to the
  // refund policy first. Nothing is cancelled until Confirm is pressed.
  // The refund formula itself is unchanged (see handleCancelBooking).
  const requestCancelBooking = (bookingId) => {
    const bkg = bookings.find((b) => b.id === bookingId);
    if (!bkg) return;
    const refundAmt =
      bkg.paymentMode === "CASH"
        ? 0
        : Math.max(0, bkg.advancePaid - 10 * bkg.groupSize);
    setRescheduleBooking(null);
    setRescheduleDone(false);
    setCancelConfirm({ bookingId, refundAmount: refundAmt });
  };

  const executeCancelBooking = async (bookingId) => {
    setCancelConfirm(null);
    await handleCancelBooking(bookingId);
  };

  // Reschedule checkout (Phase 4): the old booking is already cancelled by
  // RescheduleFlow; run the EXISTING checkout for the new trip (seat map ->
  // checkout -> payment). The search query is re-pointed at the new trip's
  // route/date and group size so fromStop/toStop, the fare and the seat
  // count check all follow the new trip. rescheduleMeta carries
  // rescheduledFrom into the booking buildBookingBase() creates.
  const handleRescheduleCheckout = (newTrip, seats, meta) => {
    const oldBooking = rescheduleBooking;
    setRescheduleBooking(null);
    setRescheduleDone(false);
    setRescheduleMeta(meta || null);
    const originId = oldBooking?.originId || newTrip.originId;
    const destinationId = oldBooking?.destinationId || newTrip.destinationId;
    setSelectedTrip({
      ...newTrip,
      farePerPassenger: calculateFare(newTrip, originId, destinationId),
    });
    setSelectedSeats([...seats].sort((a, b) => a - b));
    setSearchQuery((prev) => ({
      ...prev,
      fromStopId: originId,
      toStopId: destinationId,
      passengersCount: seats.length,
      date: newTrip.date,
    }));
    setCurrentView("SEATS");
    showToast(
      L("Old booking cancelled. Pick the seats on the new trip to continue to checkout."),
      "info",
    );
  };

  // Cancel a Booking with Refund Policy Rules
  const handleCancelBooking = async (bookingId) => {
    const bkg = bookings.find((b) => b.id === bookingId);
    if (!bkg) return;

    // Refund policy: Advance of ₹20 has operator processing terms.
    // CASH bookings paid nothing yet, so their refund is 0.
    const refundAmt =
      bkg.paymentMode === "CASH"
        ? 0
        : Math.max(0, bkg.advancePaid - 10 * bkg.groupSize); // ₹10 convenience retention per policy demo

    // Cancel in Firestore first (frees the seat claims in the same transaction).
    try {
      await cancelBookingWithSeats(bkg, refundAmt, currentUser);
    } catch (error) {
      console.error("Booking cancellation could not be saved:", error);
      showToast(L("Could not cancel this booking right now. Please try again."), "error");
      return;
    }

    setBookings((prev) =>
      prev.map((b) =>
        b.id === bookingId
          ? { ...b, status: "CANCELLED", refundAmount: refundAmt }
          : b,
      ),
    );

    showToast(
      bkg.paymentMode === "CASH"
        ? L("Booking cancelled. No payment had been taken.")
        : L("Booking cancelled. ₹{0} operator advance refund processed under pilot policy.", refundAmt),
      "info",
    );
  };

  // Support Center: tickets live in Firestore (see the cloud write-through effect).
  const handleSupportSubmit = async (event) => {
    event.preventDefault();
    // Spam guard (guests): honeypot filled or submitted faster than a
    // human can type = bot. Signed-in users are already accountable.
    if (!currentUser && supportHoneypot) {
      showToast(L("Could not submit. Please try again."), "error");
      return;
    }
    if (!currentUser && Date.now() - supportFormOpenedAtRef.current < 3000) {
      showToast(L("Please wait a few seconds and try again."), "error");
      return;
    }
    if (!currentUser) {
      // Device-side limit: at most 3 guest tickets per hour from here.
      try {
        const key = "confirmseat_guest_tickets";
        const recent = JSON.parse(localStorage.getItem(key) || "[]")
          .filter((at) => Date.now() - at < 3600000);
        if (recent.length >= 3) {
          showToast(
            L("Too many requests from this device. Please wait and try again later, or log in."),
            "error",
          );
          return;
        }
      } catch { /* storage unavailable: server rate limit still applies */ }
    }
    // Anyone can get help without login (15 Dec 2026): guests give
    // only name + phone; Firestore rules allow size-limited guest
    // ticket creation (userId "guest").
    if (!currentUser && (!supportForm.guestName.trim() || supportForm.guestPhone.replace(/\D/g, "").length < 10)) {
      showToast(L("Please enter your name and a valid phone number."), "error");
      return;
    }
    const subject = supportForm.subject.trim();
    const description = supportForm.description.trim();
    if (!subject || !description) {
      showToast(L("Enter a subject and describe the problem."), "error");
      return;
    }
    const ticket = {
      id: "CS-HELP-" + Date.now().toString().slice(-8),
      userId: currentUser?.id || "guest",
      userName:
        currentUser?.fullName || currentUser?.businessName || supportForm.guestName.trim() || L("ConfirmSeats user"),
      userEmail: currentUser?.email || "",
      userPhone:
        currentUser?.phone ||
        supportForm.guestPhone.replace(/\D/g, "").slice(-10),
      userRole:
        currentUser?.role === "OPERATOR"
          ? "OPERATOR"
          : currentUser?.email?.toLowerCase() === ADMIN_EMAIL
            ? "ADMIN"
            : "PASSENGER",
      category: supportForm.category,
      priority: supportForm.priority,
      subject,
      description,
      bookingId: supportForm.bookingId.trim(),
      status: "OPEN",
      adminReply: "",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    if (!currentUser) {
      // Guest: ticket + per-phone rate-limit stamp in one batch. The
      // rules refuse a second guest ticket from the same phone within
      // 60 seconds — say so honestly instead of a false success.
      try {
        await submitGuestSupportTicket(ticket);
      } catch (error) {
        console.error("Guest support ticket failed:", error);
        showToast(
          error?.code === "permission-denied"
            ? L("Please wait a minute before sending another request from this phone number.")
            : L("Could not submit. Please check your connection and try again."),
          "error",
        );
        return;
      }
      try {
        const key = "confirmseat_guest_tickets";
        const recent = JSON.parse(localStorage.getItem(key) || "[]")
          .filter((at) => Date.now() - at < 3600000);
        localStorage.setItem(key, JSON.stringify([...recent, Date.now()]));
      } catch { /* ignore */ }
    }
    const next = [ticket, ...supportTickets];
    setSupportTickets(next);
    supportFormOpenedAtRef.current = Date.now();
    setSupportForm({
      guestName: "",
      guestPhone: "",
      category: "Booking problem",
      priority: "Normal",
      subject: "",
      description: "",
      bookingId: "",
    });
    showToast(L("Support request submitted: {0}", ticket.id), "success");
  };

  // Admin batch 4 handlers. Each awaits the Firestore write and only
  // then audits + toasts success; failure keeps the old state visible.
  const handleAdminTripHide = async (trip, hidden, reason) => {
    try {
      await adminSetTripHidden(trip, hidden, reason, currentUser.id);
      recordAdminAudit(
        hidden ? "TRIP_HIDDEN" : "TRIP_RESTORED",
        "trip",
        trip.id,
        (hidden ? "Hid trip " : "Restored trip ") + trip.id +
          (reason ? ": " + reason : "."),
      );
      showToast(hidden ? L("Trip hidden from passengers.") : L("Trip is visible again."), "success");
    } catch (error) {
      console.error("Admin trip hide/restore failed:", error);
      showToast(L("Could not save this right now. Please try again."), "error");
    }
  };
  const handleAdminTripCancel = async (trip, reason) => {
    try {
      const count = await adminCancelTrip(
        trip,
        bookings.filter((b) => b.tripId === trip.id),
        reason,
        currentUser.id,
      );
      recordAdminAudit(
        "TRIP_CANCELLED_BY_ADMIN",
        "trip",
        trip.id,
        "Cancelled trip " + trip.id + " (" + count + " booking(s) cancelled): " + reason,
      );
      showToast(L("Trip cancelled. {0} booking(s) were cancelled and seats released.", count), "success");
    } catch (error) {
      console.error("Admin trip cancel failed:", error);
      showToast(L("Could not save this right now. Please try again."), "error");
    }
  };
  const handleAdminBookingCancel = async (booking, reason) => {
    try {
      await adminCancelBooking(booking, reason, currentUser.id);
      recordAdminAudit(
        "BOOKING_CANCELLED_BY_ADMIN",
        "booking",
        booking.id,
        "Cancelled booking " + booking.id + ": " + reason,
      );
      showToast(L("Booking cancelled and seats released."), "success");
    } catch (error) {
      console.error("Admin booking cancel failed:", error);
      showToast(L("Could not save this right now. Please try again."), "error");
    }
  };
  const handlePassengerBlock = async (passenger, blocked, reason) => {
    try {
      await setPassengerBlocked(passenger, blocked, reason, currentUser.id);
      recordAdminAudit(
        blocked ? "PASSENGER_BLOCKED" : "PASSENGER_UNBLOCKED",
        "passenger",
        passenger.id,
        (blocked ? "Blocked passenger " : "Unblocked passenger ") +
          (passenger.name || passenger.id) + (reason ? ": " + reason : "."),
      );
      showToast(blocked ? L("Passenger blocked from booking.") : L("Passenger unblocked."), "success");
    } catch (error) {
      console.error("Passenger block change failed:", error);
      showToast(L("Could not save this right now. Please try again."), "error");
    }
  };

  const handleSupportTicketUpdate = (ticketId, status) => {
    const existing = supportTickets.find((t) => t.id === ticketId);
    if (!existing) return;
    // Draft (if the admin typed one) wins; otherwise the saved reply is
    // kept exactly as it was. No draft + no typing = reply untouched.
    const reply = (
      ticketId in supportReplyDrafts
        ? supportReplyDrafts[ticketId]
        : existing.adminReply || ""
    ).trim();
    const next = supportTickets.map((t) =>
      t.id === ticketId
        ? {
            ...t,
            status,
            adminReply: reply,
            updatedAt: new Date().toISOString(),
          }
        : t,
    );
    setSupportTickets(next);
    setSupportReplyDrafts((prev) => {
      const copy = { ...prev };
      delete copy[ticketId];
      return copy;
    });
    recordAdminAudit("SUPPORT_TICKET_UPDATED", "supportTicket", ticketId, "Updated support ticket " + ticketId + " to " + status + ".");
    showToast(L("Support ticket updated."), "success");
  };

  // SOS / emergency incident reporting. Incidents live in Firestore (see the cloud write-through effect).
  const handleSosSubmit = (event) => {
    event.preventDefault();
    if (!currentUser) {
      openAuth("login");
      showToast(L("Please log in to report an incident."), "info");
      return;
    }
    const description = sosForm.description.trim();
    if (description.length < 8) {
      showToast(L("Please describe the emergency briefly."), "error");
      return;
    }
    const incident = {
      id: "CS-SOS-" + Date.now().toString().slice(-8),
      userId: currentUser.id,
      userName:
        currentUser.fullName || currentUser.businessName || L("ConfirmSeats user"),
      userPhone: currentUser.phone || "",
      userEmail: currentUser.email || "",
      userRole: currentUser.role === "OPERATOR" ? "OPERATOR" : "PASSENGER",
      type: sosForm.type,
      description,
      tripId: sosForm.tripId.trim(),
      location: sosForm.location.trim(),
      status: "OPEN",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const next = [incident, ...sosIncidents];
    setSosIncidents(next);
    setSosForm({
      type: "Safety concern",
      description: "",
      tripId: "",
      location: "",
    });
    showToast(
      L("SOS report saved: {0}. If anyone is in immediate danger, call 112 now.", incident.id),
      "success",
    );
    // Persistent in-view confirmation (11 Dec 2026): the toast above
    // disappears after 4 seconds and fires before the cloud write finishes.
    // This banner stays in the SOS view until the next submit; the
    // write-through effect below replaces it with an error if the cloud
    // save actually fails.
    setSosStatus({
      type: "success",
      text: L(
        "Report submitted — reference {0}. An admin will review it. If anyone is in immediate danger, call 112 now.",
        incident.id,
      ),
    });
  };

  const handleSosStatusUpdate = async (incidentId, status) => {
    try {
      await updateDoc(doc(db, "sosIncidents", incidentId), {
        status,
        updatedAt: new Date().toISOString(),
      });
    } catch (error) {
      console.error("SOS status update failed:", error);
      showToast(L("Could not update the SOS incident. Please try again."), "error");
      return;
    }
    setAdminSosIncidents((prev) =>
      prev.map((item) => (item.id === incidentId ? { ...item, status } : item)),
    );
    recordAdminAudit("SOS_STATUS_UPDATED", "sosIncident", incidentId, "Updated SOS incident " + incidentId + " to " + status + ".");
    showToast(L("SOS incident status updated."), "success");
  };

  const getTripStartEligibility = (trip) => {
    if (!trip?.date || !trip?.departureTime) {
      return { eligible: false, departureAt: null, message: L("Departure date/time is missing.") };
    }
    // Trip date/time are interpreted in the operator's device local timezone.
    const departureAt = new Date(`${trip.date}T${trip.departureTime}`);
    if (Number.isNaN(departureAt.getTime())) {
      return { eligible: false, departureAt: null, message: L("Departure date/time is invalid.") };
    }
    const startAt = departureAt.getTime() - 60 * 60 * 1000;
    return {
      eligible: clockNow >= startAt,
      departureAt,
      startAt,
      message: clockNow < startAt
        ? L("Available from {0}", new Date(startAt).toLocaleString(language === "HI" ? "hi-IN" : "en-IN"))
        : L("You can start this trip now."),
    };
  };

  const handleStartTrip = (tripId) => {
    const target = trips.find(
      (t) => t.id === tripId && t.operatorId === currentUser?.id,
    );
    if (!currentUser || currentUser.role !== "OPERATOR" || !target) {
      showToast(L("Only the assigned operator can start this trip."), "error");
      return;
    }
    const eligibility = getTripStartEligibility(target);
    if (!eligibility.eligible) {
      showToast(
        eligibility.message || L("You can start this trip only one hour before departure."),
        "info",
      );
      return;
    }
    setTripStartCandidate(target);
  };

  // Past-trip placement and completion eligibility come from Firestore status,
  // which is written by trusted Cloud Functions using server time.
  const handleConfirmTripCompleted = async (tripId) => {
    if (!currentUser || currentUser.role !== "OPERATOR") {
      showToast(L("Only the assigned operator can complete this trip."), "error");
      return;
    }

    const target = trips.find(
      (trip) => trip.id === tripId && trip.operatorId === currentUser.id,
    );
    if (!target || target.status !== "AWAITING_COMPLETION") {
      showToast(L("This trip is not yet awaiting completion confirmation."), "error");
      return;
    }

    if (!window.confirm(L("Confirm that this trip has reached its destination and is completed?"))) {
      return;
    }

    try {
      await authReady;
      if (
        !auth.currentUser ||
        auth.currentUser.uid !== currentUser.id ||
        !auth.currentUser.emailVerified
      ) {
        throw new Error("Your verified Firebase session does not match this operator account.");
      }

      const { getFunctions, httpsCallable } = await import("firebase/functions");
      const functions = getFunctions(auth.app, "asia-south1");
      const confirmCompletion = httpsCallable(functions, "confirmTripCompletion");
      await confirmCompletion({ tripId });

      setTrips((previous) =>
        previous.map((trip) =>
          trip.id === tripId
            ? { ...trip, status: "COMPLETED", completedAt: new Date().toISOString() }
            : trip,
        ),
      );

      showToast(L("Trip marked as completed. It is now in Past Trips."), "success");
    } catch (error) {
      console.error("Could not complete trip:", error);
      showToast(L(error?.message) || L("Could not confirm trip completion."), "error");
    }
  };

  // ---- v2.5: Rate your trip ------------------------------------------------
  const ratingByBooking = useMemo(() => {
    const map = {};
    tripRatings.forEach((rating) => {
      map[rating.bookingId || rating.id] = rating;
    });
    return map;
  }, [tripRatings]);

  // Operator view: average + count per trip.
  const ratingStatsByTrip = useMemo(() => {
    const stats = {};
    tripRatings.forEach((rating) => {
      if (!rating.tripId || !Number.isInteger(rating.stars)) return;
      const entry = stats[rating.tripId] || { sum: 0, count: 0 };
      entry.sum += rating.stars;
      entry.count += 1;
      stats[rating.tripId] = entry;
    });
    return stats;
  }, [tripRatings]);

  // Unrated, rateable bookings of THIS passenger, oldest completed trip first.
  // Passengers only: never for operators/admins; only CONFIRMED bookings on
  // trips the cloud already reports as COMPLETED.
  const pendingRatingTargets = useMemo(() => {
    if (!currentUser?.id || currentUser.role !== "PASSENGER" || !ratingsLoaded) {
      return [];
    }
    return bookings
      .filter((booking) => booking.passengerId === currentUser.id && booking.status === "CONFIRMED" && !ratingByBooking[booking.id])
      .map((booking) => ({ booking, trip: trips.find((trip) => trip.id === booking.tripId) }))
      .filter((entry) => entry.trip && entry.trip.status === "COMPLETED")
      .sort((a, b) => tripCompletedMillis(a.trip) - tripCompletedMillis(b.trip));
  }, [bookings, trips, ratingByBooking, ratingsLoaded, currentUser?.id, currentUser?.role]);

  // A new "visit" starts when the passenger opens search or seat selection:
  // the next unrated trip may then be offered once (re-remind).
  useEffect(() => {
    if (currentView === "SEARCH" || currentView === "SEATS") {
      ratingAutoShownRef.current = false;
    }
  }, [currentView]);

  // Auto popup: one at a time, oldest unrated first, at most once per booking
  // per session, never during checkout/payment. Always dismissible — it never
  // blocks booking.
  useEffect(() => {
    if (ratingModal || ratingAutoShownRef.current) return;
    if (!RATING_POPUP_VIEWS.includes(currentView)) return;
    const next = pendingRatingTargets.find(
      (entry) => !ratingShownIds.includes(entry.booking.id),
    );
    if (!next) return;
    ratingAutoShownRef.current = true;
    setRatingShownIds((previous) => [...previous, next.booking.id]);
    setRatingModal(next);
  }, [pendingRatingTargets, ratingShownIds, ratingModal, currentView]);

  const openRatingModal = (booking, trip) => {
    setRatingShownIds((previous) =>
      previous.includes(booking.id) ? previous : [...previous, booking.id],
    );
    setRatingModal({ booking, trip });
  };
  const closeRatingModal = () => setRatingModal(null);
  const handleSubmitTripRating = async (stars, feltSafe) => {
    const saved = await submitTripRating(ratingModal.booking, stars, feltSafe, currentUser);
    setTripRatings((previous) =>
      previous.some((rating) => rating.id === saved.id) ? previous : [...previous, saved],
    );
  };

  // Operator Action: End an in-progress trip. After the operator starts a
  // trip, the card shows "End trip" in place of "Start trip" so the
  // operator can finish it himself. The trip moves to Past Trips as
  // Completed. Firestore is written first; if it is denied the trip stays
  // In Progress.
  const handleEndTrip = async (tripId) => {
    if (!currentUser || currentUser.role !== "OPERATOR") {
      showToast(L("Only the assigned operator can end this trip."), "error");
      return;
    }
    const target = trips.find(
      (trip) => trip.id === tripId && trip.operatorId === currentUser.id,
    );
    if (!target || target.status !== "IN_PROGRESS") {
      showToast(L("Only a trip that is in progress can be ended."), "error");
      return;
    }
    if (!window.confirm(L("End this trip? It will move to Past Trips as completed."))) {
      return;
    }

    // The cloud write decides: the trip is only marked completed locally
    // after Firestore accepted it. A denied write leaves the trip In Progress.
    try {
      await authReady;
      if (!auth.currentUser || auth.currentUser.uid !== currentUser.id) {
        throw new Error("Not signed in as this operator.");
      }
      await updateDoc(doc(db, "trips", tripId), {
        status: "COMPLETED",
        completedAt: serverTimestamp(),
      });
    } catch (error) {
      console.warn("Could not end trip in Firestore:", error);
      showToast(L("Could not end this trip right now. It is still in progress."), "error");
      return;
    }

    // Ending the trip also stops live sharing — passengers fall back to
    // the demo map instead of a frozen "live" pin.
    if (liveSharingTripId === tripId) {
      stopLiveSharing().catch(() => {});
      setLiveSharingTripId(null);
    }

    setTrips((previous) =>
      previous.map((trip) =>
        trip.id === tripId
          ? { ...trip, status: "COMPLETED", completedAt: new Date().toISOString() }
          : trip,
      ),
    );
    showToast(L("Trip ended. It is now in Past Trips."), "success");
  };

  // Live GPS sharing (Phase 5): the operator taps to start/stop sharing
  // their phone location with passengers on this trip. Never auto-starts.
  const handleToggleLiveSharing = async (trip) => {
    if (!currentUser || currentUser.role !== "OPERATOR") return;
    if (liveSharingTripId === trip.id) {
      await stopLiveSharing().catch(() => {});
      setLiveSharingTripId(null);
      setLiveSharingError("");
      showToast(L("Live sharing stopped."), "info");
      return;
    }
    const passengerIds = bookings
      .filter((b) => b.tripId === trip.id && b.status === "CONFIRMED")
      .map((b) => b.passengerId);
    try {
      await startLiveSharing(trip.id, currentUser.id, passengerIds, (lat, lng) => {
        // Automatic current stop (14 Dec 2026): when live GPS comes
        // within 8 km of a stop ahead on this trip, mark it reached.
        // Manual "Vehicle reached" select remains the fallback.
        const seqOf = (id) => AUTHORIZED_STOPS.find((x) => x.id === id)?.sequence;
        const originSeq = seqOf(trip.originId);
        const destSeq = seqOf(trip.destinationId);
        if (originSeq === undefined || destSeq === undefined) return;
        const forward = destSeq > originSeq;
        const distKm = (st) => {
          const dLat = (st.lat - lat) * 111;
          const dLng = (st.lng - lng) * 100;
          return Math.sqrt(dLat * dLat + dLng * dLng);
        };
        const reached = AUTHORIZED_STOPS
          .filter((st) => st.lat && distKm(st) <= 8)
          .filter((st) => forward
            ? st.sequence > originSeq && st.sequence <= destSeq
            : st.sequence < originSeq && st.sequence >= destSeq)
          .sort((x, y) => distKm(x) - distKm(y))[0];
        if (!reached) return;
        setTrips((previous) => {
          const current = previous.find((x) => x.id === trip.id);
          const currentSeq = seqOf(current?.currentStopId);
          const progressed = currentSeq === undefined ||
            (forward ? reached.sequence > currentSeq : reached.sequence < currentSeq);
          if (!progressed) return previous;
          updateDoc(doc(db, "trips", trip.id), { currentStopId: reached.id }).catch(() => {});
          return previous.map((x) => x.id === trip.id ? { ...x, currentStopId: reached.id } : x);
        });
      });
      setLiveSharingTripId(trip.id);
      setLiveSharingError("");
      showToast(
        L("Sharing your live location with passengers on this trip."),
        "success",
      );
    } catch (error) {
      const message = L(error?.message) || L("Live sharing could not start.");
      setLiveSharingError(message);
      showToast(message, "error");
    }
  };

  // QR boarding: a scanned ticket checked in — refresh the manifest row.
  const handleCheckedIn = (booking) => {
    setBookings((prev) =>
      prev.map((b) =>
        b.id === booking.id
          ? { ...b, checkedIn: true, checkedInAt: new Date().toISOString() }
          : b,
      ),
    );
    showToast(
      L("{0} checked in (seats {1}).", booking.passengerName, (booking.seats || []).join(", ")),
      "success",
    );
  };

  const confirmStartTrip = async () => {
    const tripId = tripStartCandidate?.id;
    if (!tripId) return;

    if (!currentUser || currentUser.role !== "OPERATOR") {
      showToast(L("Only the assigned operator can start this trip."), "error");
      return;
    }
    const target = trips.find(
      (t) => t.id === tripId && t.operatorId === currentUser.id,
    );
    if (!target) {
      showToast(L("Trip not found for this operator."), "error");
      return;
    }

    // Recheck eligibility at confirmation time; never trust the button state.
    const eligibility = getTripStartEligibility(target);
    if (!eligibility.eligible) {
      showToast(
        eligibility.message || L("You can start this trip only one hour before departure."),
        "error",
      );
      setTripStartCandidate(null);
      return;
    }

    try {
      await authReady;
      if (
        !auth.currentUser ||
        auth.currentUser.uid !== currentUser.id ||
        !auth.currentUser.emailVerified
      ) {
        throw new Error("Your verified Firebase session does not match this operator account.");
      }

      const tripRef = doc(db, "trips", tripId);
      const latestTrip = await getDoc(tripRef);
      if (!latestTrip.exists()) throw new Error("This trip no longer exists.");
      const latestData = latestTrip.data();
      if (latestData.operatorId !== auth.currentUser.uid) {
        throw new Error("You are not the assigned operator for this trip.");
      }
      if (latestData.status !== "SCHEDULED") {
        throw new Error("This trip is no longer scheduled.");
      }

      // Recheck against the latest cloud departure values as well.
      const latestEligibility = getTripStartEligibility(latestData);
      if (!latestEligibility.eligible) {
        throw new Error(latestEligibility.message || L("Trip start is not yet available."));
      }

      await updateDoc(tripRef, {
        status: "IN_PROGRESS",
        startedAt: serverTimestamp(),
      });

      setTrips((prev) => prev.map((t) =>
        t.id === tripId
          ? { ...t, status: "IN_PROGRESS", startedAt: new Date().toISOString() }
          : t,
      ));
      showToast(
        L("Trip started. SOS quick access is now available in the lower corner."),
        "success",
      );
      setTripStartCandidate(null);
    } catch (error) {
      console.error("Could not start trip:", error);
      showToast(L(error?.message) || L("Could not start trip. Check your connection and Firestore rules."), "error");
    }
  };

  const openTripSOS = (tripId) => {
    setSosForm((prev) => ({
      ...prev,
      tripId: tripId || prev.tripId,
      description: prev.description || "",
    }));
    setCurrentView("SOS");
  };

  const captureSosLocation = () => {
    if (!navigator.geolocation) {
      showToast(
        L("Location is not supported by this browser. Enter a landmark manually."),
        "info",
      );
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        setSosForm((prev) => ({
          ...prev,
          location: `${position.coords.latitude.toFixed(5)}, ${position.coords.longitude.toFixed(5)}`,
        })),
      () =>
        showToast(
          L("Could not access location. Allow location permission or enter a landmark."),
          "error",
        ),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  };

  // Operator Action: Report Balance Payment Collected On-Board
  const handleOperatorCollectBalance = (bookingId) => {
    const bkg0 = bookings.find((b) => b.id === bookingId);
    const trip0 = trips.find((tr) => tr.id === bkg0?.tripId);
    if (!bkg0?.checkedIn && !["IN_PROGRESS", "AWAITING_COMPLETION", "COMPLETED"].includes(trip0?.status)) {
      showToast(L("Cash can be marked collected only after the trip starts."), "warning");
      return;
    }
    setBookings((prev) =>
      prev.map((b) => {
        if (b.id === bookingId) {
          return {
            ...b,
            balanceStatus: "COLLECTED",
            operatorReportedCollected: true,
            balanceCollectedAt: new Date().toLocaleTimeString(),
          };
        }
        return b;
      }),
    );

    showToast(
      L("Balance marked as collected. Stamped as \"Operator Reported\"."),
      "success",
    );
  };

  // Operator Action: confirm or reject a direct-UPI payment
  // (PENDING_VERIFICATION booking). Confirm makes the ticket CONFIRMED;
  // reject cancels it and releases the seats; the operator returns the
  // advance to the passenger directly via UPI.
  const handleDecideUpiPayment = async (bookingId, decision) => {
    const bkg = bookings.find((b) => b.id === bookingId);
    if (!bkg || bkg.operatorId !== currentUser?.id) return;
    try {
      await decideUpiPayment(bkg, decision, currentUser);
    } catch (error) {
      console.error("UPI payment decision could not be saved:", error);
      showToast(
        L("Could not save this decision right now. Please try again."),
        "error",
      );
      return;
    }
    setBookings((prev) =>
      prev.map((b) =>
        b.id === bookingId
          ? {
              ...b,
              status: decision === "CONFIRM" ? "CONFIRMED" : "CANCELLED",
              paymentStatus:
                decision === "CONFIRM" ? "ADVANCE_PAID" : b.paymentStatus,
              ...(decision === "REJECT"
                ? { refundAmount: b.advancePaid }
                : {}),
            }
          : b,
      ),
    );
    showToast(
      decision === "CONFIRM"
        ? L("UPI payment confirmed for {0}. The ticket is now confirmed.", bookingId)
        : L("UPI payment rejected for {0}. The booking is cancelled and the seats are released — please return the advance to the passenger via UPI.", bookingId),
      decision === "CONFIRM" ? "success" : "info",
    );
  };

  // Operator Action: mark the cash advance collected for a CASH booking.
  const handleMarkCashCollected = async (bookingId) => {
    const bkg = bookings.find((b) => b.id === bookingId);
    if (!bkg || bkg.operatorId !== currentUser?.id) return;
    const trip0 = trips.find((tr) => tr.id === bkg.tripId);
    if (!bkg.checkedIn && !["IN_PROGRESS", "AWAITING_COMPLETION", "COMPLETED"].includes(trip0?.status)) {
      showToast(L("Cash can be marked collected only after the trip starts."), "warning");
      return;
    }
    try {
      await markCashCollected(bkg, currentUser);
    } catch (error) {
      console.error("Cash collection could not be saved:", error);
      showToast(
        L("Could not save this right now. Please try again."),
        "error",
      );
      return;
    }
    setBookings((prev) =>
      prev.map((b) =>
        b.id === bookingId ? { ...b, cashCollected: true } : b,
      ),
    );
    showToast(L("Cash advance marked as collected for {0}.", bookingId), "success");
  };

  // Operator Action: save their UPI ID (VPA) for direct passenger payments.
  // The UPI ID lives on the public operatorStatus doc; it can be saved at
  // any time (the rules allow creating the doc with only a UPI ID) — no
  // Razorpay payment needed for this step.
  const handleSaveUpiId = async () => {
    if (!currentUser || upiIdSaving) return;
    const clean = upiIdInput.trim();
    if (clean !== "" && !/^[^@\s]+@[^@\s]+$/.test(clean)) {
      showToast(t("operator.upiIdInvalid"), "error");
      return;
    }
    setUpiIdSaving(true);
    try {
      await saveOperatorUpiId(currentUser.id, clean);
      showToast(t("operator.upiIdSaved"), "success");
    } catch (error) {
      console.error("UPI ID could not be saved:", error);
      showToast(
        L("Could not save the UPI ID. Please check the format (name@bank) and try again."),
        "error",
      );
    } finally {
      setUpiIdSaving(false);
    }
  };

  // Admin Action: approve or reject a driver application. The write is
  // awaited and failures are shown — never a false success toast.
  const handleDriverDecision = async (driver, approved, reason = "") => {
    try {
      await updateDoc(doc(db, "driverApplications", driver.id), {
        status: approved ? "APPROVED" : "REJECTED",
        identityApproved: approved,
      });
    } catch (error) {
      console.error("Driver decision could not be saved:", error);
      showToast(
        L("Could not save the driver decision. Please try again."),
        "error",
      );
      return;
    }
    recordAdminAudit(
      approved ? "DRIVER_APPROVED" : "DRIVER_REJECTED",
      "driver",
      driver.id,
      "Driver " + (driver.name || driver.id) + " " + (approved ? "APPROVED" : "REJECTED") + (reason ? ": " + reason : "."),
    );
    showToast(
      approved ? L("Driver identity approved.") : L("Driver identity rejected."),
      approved ? "success" : "error",
    );
  };

  // Admin Action: approve or reject an operator request. Older applications
  // also carry identity/licence/vehicle; new ones are account-only.
  const handleOperatorDecision = async (u, approved, reason = "") => {
    // Rejecting goes through the confirmation modal first (reason
    // required there), so no decision happens on a single click.
    if (!approved && !reason.trim()) return;
    reason = reason.trim();
    const isFirestoreRequest = firestoreOperatorRequests.some(
      (application) => application.id === u.id,
    );
    if (isFirestoreRequest) {
      try {
        await reviewOperatorApplication(u.id, approved, reason);
      } catch (error) {
        console.error(
          "Could not review Firestore operator application:",
          error,
        );
        showToast(
          L("Could not save the decision to Firestore. Check admin authorization and rules."),
          "error",
        );
        return;
      }
    }
    // Operator approval is stored in operatorApplications/{uid}; do not mutate a browser user list.

    // 14-day free trial starts at approval for new operators. If this
    // write fails (e.g. rules not deployed yet), the trial instead
    // starts at the operator's first publish attempt — same one trial.
    if (approved && isFirestoreRequest) {
      try {
        const statusSnap = await getDoc(doc(db, "operatorStatus", u.id));
        if (!statusSnap.exists() || !hasTrialStarted(statusSnap.data())) {
          await setDoc(
            doc(db, "operatorStatus", u.id),
            {
              operatorId: u.id,
              trialStartedAt: serverTimestamp(),
              trialEndsAt: Timestamp.fromMillis(
                Date.now() + FREE_TRIAL_DURATION_MS,
              ),
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          );
        }
      } catch (error) {
        console.warn("Trial start at approval could not be saved:", error);
      }
    }

    const hasSignupVehicle = Boolean(u.operatorProfile?.vehicle?.regNo);
    if (approved && hasSignupVehicle) {
      const v = u.operatorProfile.vehicle;
      const type = OP_VEHICLE_TYPES.find((t) => t.label === v.category);
      const newVeh = {
        id: "VEH-" + u.id.slice(0, 6).toUpperCase(),
        operatorId: u.id,
        operatorName: u.operatorProfile.businessName,
        regNo: v.regNo,
        category: v.category,
        model: v.model,
        approvedCapacity: v.capacity,
        layoutType: type ? type.layout : "car4",
        // No documents were collected at signup, so nothing is verified;
        // the operator uploads them with the vehicle for admin review.
        documents: {
          rc: "NOT_UPLOADED",
          fitness: "NOT_UPLOADED",
          permit: "NOT_UPLOADED",
          insurance: "NOT_UPLOADED",
        },
        status: "APPROVED",
        rating: 0,
      };
      setVehicles((prev) => [
        ...prev.filter((x) => x.id !== newVeh.id),
        newVeh,
      ]);
    }

    recordAdminAudit(
      approved ? "OPERATOR_APPROVED" : "OPERATOR_REJECTED",
      "operator",
      u.id,
      (approved ? "Approved" : "Rejected") + " operator request for " + (u.email || u.id) + (approved ? "." : ": " + reason),
    );
    setToastMsg({
      text: approved
        ? hasSignupVehicle
          ? u.fullName +
            " approved as operator. Their registered vehicle is also approved; they can publish trips now."
          : u.fullName +
            " approved as operator. They can now add their vehicle from the operator portal."
        : L("Request rejected. The applicant will see your reason when they log in."),
      type: approved ? "success" : "info",
    });
    setCurrentView("ADMIN_DASH");
  };

  // Admin suspend / unsuspend an approved operator. Suspending hides
  // their scheduled trips (status SUSPENDED) and blocks publishing
  // (rules require APPROVED); unsuspending restores both.
  const handleOperatorSuspension = async (operator, suspended, reason = "") => {
    const operatorId = operator.uid || operator.id;
    // Suspending goes through the confirmation modal first (reason
    // required there), so no suspension happens on a single click.
    if (suspended && !reason.trim()) return;
    reason = reason.trim();
    try {
      await setOperatorSuspension(operatorId, suspended, reason);
      const tripsSnap = await getDocs(
        query(collection(db, "trips"), where("operatorId", "==", operatorId)),
      );
      const batch = writeBatch(db);
      let changed = 0;
      tripsSnap.docs.forEach((tripDoc) => {
        const status = tripDoc.data().status;
        if (suspended && status === "SCHEDULED") {
          batch.update(tripDoc.ref, { status: "SUSPENDED", suspendedAt: serverTimestamp() });
          changed += 1;
        } else if (!suspended && status === "SUSPENDED") {
          batch.update(tripDoc.ref, { status: "SCHEDULED", suspendedAt: null });
          changed += 1;
        }
      });
      if (changed > 0) await batch.commit();
      recordAdminAudit(
        suspended ? "OPERATOR_SUSPENDED" : "OPERATOR_UNSUSPENDED",
        "operator",
        operatorId,
        "Operator " + operatorId + (suspended ? " suspended: " + reason : " unsuspended."),
      );
      showToast(
        suspended
          ? L("Operator suspended. Their scheduled trips are hidden and they cannot publish new trips.")
          : L("Operator unsuspended. Their trips are visible again."),
        "success",
      );
    } catch (error) {
      console.error("Operator suspension failed:", error);
      showToast(L("Could not save the suspension change. Please try again."), "error");
    }
  };

  // Rejected operator re-applies from the banner.
  const handleOperatorReapply = async () => {
    if (!currentUser?.id) return;
    try {
      await submitOperatorApplication(currentUser.id, {
        fullName: currentUser.fullName,
        email: currentUser.email,
        phone: currentUser.phone,
        operatorProfile: currentUser.businessName
          ? { businessName: currentUser.businessName }
          : {},
      });
      setCurrentUser((prev) => (prev ? { ...prev, operatorStatus: "PENDING", operatorRejectionReason: "" } : prev));
      showToast(L("Operator application submitted again. It is pending admin approval."), "success");
    } catch (error) {
      console.error("Operator re-apply failed:", error);
      showToast(L(error?.message || "Could not submit the application again. Please try again."), "error");
    }
  };

  // RC verification for the vehicle form: runs the verifyVehicleRc
  // Cloudflare Worker (API Sathi primary, Way2API fallback). Optional — a
  // failed or unavailable check never blocks vehicle submission.
  // Licence OCR auto-fill (14 Dec 2026): reads the licence front photo in
  // the browser with Tesseract.js (loaded on demand) and fills driver
  // fields. Operator can correct anything it misreads.
  const openCameraScan = async (key) => {
    setScanTarget(key);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      scanStreamRef.current = stream;
      setTimeout(() => { if (scanVideoRef.current) scanVideoRef.current.srcObject = stream; }, 50);
    } catch {
      setScanTarget(null);
      showToast(L("Camera could not open. Please allow camera permission or use Upload."), "error");
    }
  };
  const closeCameraScan = () => {
    scanStreamRef.current?.getTracks().forEach((t) => t.stop());
    scanStreamRef.current = null;
    setScanTarget(null);
  };
  const captureCameraScan = () => {
    const video = scanVideoRef.current;
    if (!video || !scanTarget) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], scanTarget + "-scan.jpg", { type: "image/jpeg" });
      if (["vehiclePhoto", "rc", "permit", "fitness", "insurance"].includes(scanTarget)) {
        setVehicleFiles((prev) => ({ ...prev, [scanTarget]: file }));
        if (scanTarget === "rc") handleRcOcr(file);
      } else {
        setDriverFiles((prev) => ({ ...prev, [scanTarget]: file }));
      }
      if (scanTarget === "dlFront" || scanTarget === "dlBack") handleLicenceOcr(file);
      closeCameraScan();
    }, "image/jpeg", 0.9);
  };


  const handleRcOcr = async (file) => {
    if (!file || file.type === "application/pdf") return;
    try {
      const { httpsCallable } = await import("firebase/functions");
      const { functions } = await import("./lib/firebase.js");
      const buf = await file.arrayBuffer();
      let binary = "";
      new Uint8Array(buf).forEach((b) => { binary += String.fromCharCode(b); });
      const res = await httpsCallable(functions, "readLicenceOcr")({ imageBase64: btoa(binary), kind: "rc" });
      const f = res.data?.fields || {};
      const text = res.data?.text || "";
      const toInput = (v) => { const m = String(v || "").match(/(\d{2})[-/.](\d{2})[-/.](\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ""; };
      const reg = String(f.reg_number || text.match(/[A-Z]{2}\s?\d{1,2}\s?[A-Z]{1,3}\s?\d{4}/i)?.[0] || "").replace(/\s/g, "").toUpperCase();
      setVehicleForm((prev) => ({
        ...prev,
        regNo: reg || prev.regNo,
        model: f.model || prev.model,
        colour: f.colour || prev.colour,
        year: String(f.year || prev.year),
        capacity: String(f.capacity || prev.capacity),
        rcOwner: f.owner_name || prev.rcOwner,
        permitNo: f.permit_number || prev.permitNo,
        fitnessValidUpto: toInput(f.fitness_valid_until) || prev.fitnessValidUpto,
        insuranceValidUpto: toInput(f.insurance_valid_until) || prev.insuranceValidUpto,
      }));
      showToast(L("Vehicle details auto-filled from RC photo. Please check once."), "success");
    } catch { /* RC OCR is best-effort */ }
  };
  const handleLicenceOcr = async (file) => {
    if (!file) return;
    setDriverOcrStatus("reading");
    try {
      if (!window.Tesseract) {
        await new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
          script.onload = resolve;
          script.onerror = reject;
          document.head.appendChild(script);
        });
      }
      // BookBridge OCR chain via Cloud Function (OCR.space -> Gemini ->
      // Google Vision); browser Tesseract below is the fallback.
      try {
        const { httpsCallable } = await import("firebase/functions");
        const { functions } = await import("./lib/firebase.js");
        const buf = await file.arrayBuffer();
        let binary = "";
        new Uint8Array(buf).forEach((b) => { binary += String.fromCharCode(b); });
        const res = await httpsCallable(functions, "readLicenceOcr")({ imageBase64: btoa(binary) });
        const f = res.data?.fields;
        setDriverOcrDetail("Extracted by: " + (res.data?.engine || "cloud OCR") + (res.data?.attempts?.length ? " | Failed: " + res.data.attempts.join(", ") : ""));
        if (f && (f.licence_number || f.name)) {
          const toInput = (v) => { const m = String(v || "").match(/(\d{2})[-/.](\d{2})[-/.](\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ""; };
          setDriverForm((prev) => ({
            ...prev,
            licenceNo: String(f.licence_number || prev.licenceNo).replace(/\s/g, "").toUpperCase(),
            dlName: (f.name || prev.dlName).toUpperCase(),
            name: prev.name || f.name || prev.name,
            dob: toInput(f.date_of_birth) || prev.dob,
            dlValidUpto: toInput(f.valid_until) || prev.dlValidUpto,
            dlRto: f.rto || prev.dlRto,
            phone: prev.phone || String(f.emergency_contact || "").replace(/\D/g, "").slice(-10),
          }));
          setDriverOcrStatus("done");
          showToast(L("Driver details auto-filled from licence photo. Please check once."), "success");
          return;
        }
        if (res.data?.text) {
          const text = res.data.text;
          const compact = text.toUpperCase().replace(/[^A-Z0-9]/g, "");
          const dl = compact.match(/[A-Z]{2}\d{2}(19|20)\d{2}\d{7}/)?.[0] || "";
          const dates = [...text.matchAll(/(\d{2})[-/.](\d{2})[-/.](\d{4})/g)]
            .map((m) => `${m[3]}-${m[2]}-${m[1]}`);
          const today = new Date().toISOString().slice(0, 10);
          const name = text.match(/Name[:\s]+([A-Za-z][A-Za-z .]{2,40})/i)?.[1]?.trim() || "";
          setDriverForm((prev) => ({
            ...prev,
            licenceNo: dl || prev.licenceNo,
            dlName: name ? name.toUpperCase() : prev.dlName,
            name: prev.name || name,
            dob: dates.filter((d) => Number(d.slice(0, 4)) < new Date().getFullYear() - 16).sort()[0] || prev.dob,
            dlValidUpto: dates.filter((d) => d > today).sort().pop() || prev.dlValidUpto,
            dlRto: dl ? dl.slice(0, 4) : prev.dlRto,
            phone: prev.phone || (text.match(/(?:\+91[\s-]?)?([6-9]\d{9})/)?.[1] || ""),
          }));
          setDriverOcrStatus("done");
          showToast(L("Driver details auto-filled from licence photo. Please check once."), "success");
          return;
        }
      } catch (e) { setDriverOcrDetail("Cloud OCR failed: " + (e?.message || "unknown") + " | Trying browser OCR"); }
      // Preprocess: upscale + grayscale + contrast so OCR reads small
      // licence print better (15 Dec 2026).
      const bitmap = await createImageBitmap(file).catch(() => null);
      let ocrInput = file;
      if (bitmap) {
        const scale = Math.min(3, Math.max(1, 2000 / bitmap.width));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.filter = "grayscale(1) contrast(1.4) brightness(1.05)";
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        ocrInput = canvas;
      }
      const worker = await window.Tesseract.createWorker("eng");
      await worker.setParameters({ tessedit_pageseg_mode: "6" });
      const { data } = await worker.recognize(ocrInput);
      await worker.terminate();
      const text = String(data?.text || "");
      const upper = text.toUpperCase().replace(/[^A-Z0-9/\-\s]/g, " ");
      const compact = upper.replace(/\s/g, "").replace(/O/g, "0");
      const dlMatch = compact.match(/[A-Z]{2}\d{2}(19|20)\d{2}\d{7}/)
        || upper.replace(/\s/g, "").match(/[A-Z]{2}\d{2}(19|20)\d{2}\d{7}/)
        || compact.match(/[A-Z]{2}\d{13}/);
      const cleanDate = (raw) => {
        const m = String(raw || "").match(/(\d{2})[-/.](\d{2})[-/.](\d{4})/);
        if (!m) return "";
        const [, dd, mm, yyyy] = m;
        if (Number(dd) > 31 || Number(mm) > 12) return "";
        return `${yyyy}-${mm}-${dd}`;
      };
      const labelled = (labels) => {
        for (const label of labels) {
          const m = text.match(new RegExp(label + "[^0-9]{0,20}(\\d{2}[-\\/.]\\d{2}[-\\/.]\\d{4})", "i"));
          const d = cleanDate(m?.[1]);
          if (d) return d;
        }
        return "";
      };
      const dates = [...text.matchAll(/(\d{2})[-/.](\d{2})[-/.](\d{4})/g)]
        .map((m) => cleanDate(m[0])).filter(Boolean);
      const today = new Date().toISOString().slice(0, 10);
      const dob = labelled(["DOB", "Date of Birth", "Birth"])
        || dates.filter((d) => Number(d.slice(0, 4)) < new Date().getFullYear() - 16).sort()[0] || "";
      const validUpto = labelled(["Valid Till", "Valid Until", "Validity", "Valid upto", "NT", "TR"])
        || dates.filter((d) => d > today).sort().pop() || "";
      const nameMatch = text.match(/Name[:\s]+([A-Za-z][A-Za-z .]{2,40})/i)
        || text.match(/([A-Z][A-Z ]{5,40})\n[^\n]*(?:S\/O|D\/O|W\/O)/);
      setDriverForm((prev) => ({
        ...prev,
        licenceNo: dlMatch ? dlMatch[0] : prev.licenceNo,
        dlName: nameMatch ? nameMatch[1].trim().toUpperCase() : prev.dlName,
        name: prev.name || (nameMatch ? nameMatch[1].trim() : prev.name),
        dob: dob || prev.dob,
        dlValidUpto: validUpto || prev.dlValidUpto,
        dlRto: dlMatch ? dlMatch[0].slice(0, 4) : prev.dlRto,
      }));
      setDriverOcrStatus("done");
      showToast(L("Driver details auto-filled from licence photo. Please check once."), "success");
    } catch {
      setDriverOcrStatus("error");
      showToast(L("Could not read the licence photo. Please fill the fields manually."), "error");
    }
  };

  const handleVerifyRc = async () => {
    if (!isValidReg(vehicleForm.regNo)) {
      setRcVerify({ status: "error", result: null, error: "invalid" });
      return;
    }
    setRcVerify({ status: "checking", result: null, error: null });
    try {
      const result = await verifyVehicleRc(
        pendingVehId,
        vehicleForm.regNo,
      );
      setRcVerify({ status: "done", result, error: null });
      // Auto-fill the vehicle form from the RC record (14 Dec 2026).
      const af = result.autofill || {};
      const toDateInput = (v) => {
        const m = String(v || "").match(/(\d{4})-(\d{2})-(\d{2})/) || String(v || "").match(/(\d{2})[-/](\d{2})[-/](\d{4})/);
        if (!m) return "";
        return m[1].length === 4 ? `${m[1]}-${m[2]}-${m[3]}` : `${m[3]}-${m[2]}-${m[1]}`;
      };
      setVehicleForm((prev) => ({
        ...prev,
        model: af.model || prev.model,
        rcOwner: af.rcOwner || prev.rcOwner,
        permitNo: af.permitNo || prev.permitNo,
        fitnessValidUpto: toDateInput(af.fitnessValidUpto) || prev.fitnessValidUpto,
        insuranceValidUpto: toDateInput(af.insuranceValidUpto) || prev.insuranceValidUpto,
        year: (String(af.registrationDate || "").match(/(19|20)\d{2}/) || [])[0] || prev.year,
      }));
      if (Object.values(af).some(Boolean)) showToast(L("Vehicle details auto-filled from RC. Please check once."), "success");
    } catch (error) {
      setRcVerify({
        status: "error",
        result: null,
        error: error?.code || "unavailable",
      });
    }
  };

  // Badge for a vehicle's stored RC verification (operator + admin lists).
  const rcVerificationBadge = (vehicle) => {
    const rv = vehicle?.rcVerification;
    if (!rv) {
      return {
        label: t("rcVerify.notVerified"),
        cls: "bg-slate-100 text-slate-600",
      };
    }
    return rv.isCommercial
      ? {
          label: t("rcVerify.verifiedCommercial"),
          cls: "bg-emerald-100 text-emerald-800",
        }
      : {
          label: t("rcVerify.verifiedPersonal"),
          cls: "bg-amber-100 text-amber-800",
        };
  };

  // Admin Action: Verify Vehicle Document & Approve Vehicle.
  // The decision is written first (vehicles status/statuses + the private
  // vehicleDocuments record with URLs preserved and the reviewer stamp, in
  // one batch); local state and the success toast happen ONLY after the
  // write confirms. A failed write keeps the vehicle pending and shows an
  // error — never a false success. A document that was never uploaded
  // stays NOT_UPLOADED; it can never become VERIFIED.
  const handleAdminVehicleDecision = async (vehId, approved, reason = "") => {
    if (vehicleDecisionBusyId) return;
    const veh = vehicles.find((v) => v.id === vehId);
    if (!veh) return;
    const record = vehicleDocumentRecords[vehId] || {};
    const legacy = splitVehicleDocuments(veh.documents);
    const documentUrls = { ...legacy.urls, ...(record.documentUrls || {}) };
    if (approved && !documentUrls.rc) {
      showToast(
        L("RC document is not uploaded, so this vehicle cannot be approved yet."),
        "error",
      );
      return;
    }
    const statuses = reviewedDocumentStatuses(
      veh.documents,
      Object.keys(documentUrls),
      approved,
    );
    setVehicleDecisionBusyId(vehId);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, "vehicles", vehId), {
        status: approved ? "APPROVED" : "REJECTED",
        documents: statuses,
        reviewedBy: currentUser.id,
        reviewedAt: serverTimestamp(),
      });
      batch.set(
        doc(db, "vehicleDocuments", vehId),
        {
          operatorId: veh.operatorId || record.operatorId || "",
          ...(Object.keys(documentUrls).length ? { documentUrls } : {}),
          documentStatus: statuses,
          reviewedBy: currentUser.id,
          reviewedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      await batch.commit();
    } catch (error) {
      console.error("Could not save vehicle decision to Firestore:", error);
      showToast(
        L("Could not save the decision. The vehicle is still pending — please try again."),
        "error",
      );
      return;
    } finally {
      setVehicleDecisionBusyId(null);
    }
    setVehicles((prev) =>
      prev.map((v) =>
        v.id === vehId
          ? { ...v, status: approved ? "APPROVED" : "REJECTED", documents: statuses }
          : v,
      ),
    );
    recordAdminAudit(
      approved ? "VEHICLE_APPROVED" : veh.status === "APPROVED" ? "VEHICLE_REVOKED" : "VEHICLE_REJECTED",
      "vehicle",
      vehId,
      "Vehicle " + (veh.regNo || vehId) + " " + (approved ? "APPROVED" : veh.status === "APPROVED" ? "approval REVOKED" : "REJECTED") + (reason ? ": " + reason : "."),
    );
    showToast(
      L("Vehicle {0} marked as {1}.", vehId, approved ? "APPROVED" : "REJECTED"),
      approved ? "success" : "error",
    );
  };

  // One-off admin migration: move legacy document URLs out of the publicly
  // listable vehicles docs into private vehicleDocuments records.
  const handleMoveLegacyVehicleSecrets = async () => {
    try {
      const { moved } = await moveLegacyVehicleSecrets({ role: "ADMIN" });
      showToast(
        moved
          ? L("Moved document links of {0} vehicle(s) to private storage.", moved)
          : L("No public document links found. Everything is already private."),
        "success",
      );
    } catch (error) {
      console.error("Legacy vehicle document migration failed:", error);
      showToast(L("Could not move the document links. Please try again."), "error");
    }
  };

  // Operator signup: a single Account form. Identity, licence, vehicle and
  // documents are collected later — the operator adds their vehicle from
  // the operator portal after admin approval.
  const renderOperatorSignupForm = () => {
    const f = opForm;
    const OP_INPUT =
      "w-full border border-slate-300 rounded-full px-4 py-2 text-sm focus:outline-none focus:border-[#008CFF] focus:ring-2 focus:ring-[#008CFF]/30 transition-shadow";
    const OP_LABEL = "block text-xs font-bold text-slate-600 mb-1";
    const passwordField = (label, key, show, setShow, placeholder) => (
      <div>
        <label className={OP_LABEL}>{label}</label>
        <div className="relative">
          <input
            type={show ? "text" : "password"}
            autoComplete="new-password"
            value={authForm[key]}
            onChange={(e) =>
              setAuthForm((p) => ({ ...p, [key]: e.target.value }))
            }
            className={`${OP_INPUT} pr-10`}
            placeholder={placeholder}
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            aria-label={show ? L("Hide password") : L("Show password")}
            title={show ? L("Hide password") : L("Show password")}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
          >
            <i className={`fa-solid ${show ? "fa-eye-slash" : "fa-eye"}`}></i>
          </button>
        </div>
      </div>
    );

    return (
      <form onSubmit={handleAuthSubmit} className="space-y-3" noValidate>
        <div>
          <h2 className="text-lg font-extrabold text-brand-navy">
            {L("Your account")}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {L("Create the login you will use for the operator portal. An admin reviews your account; after approval you can add your vehicle and documents from the operator portal.")}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="sm:col-span-2">
            <label className={OP_LABEL}>{L("Operator or business name")}</label>
            <input
              autoComplete="organization"
              value={f.businessName}
              onChange={(e) => setOp("businessName", e.target.value)}
              className={OP_INPUT}
              placeholder={L("For example, Awadh Royal Express")}
            />
          </div>
          <div>
            <label className={OP_LABEL}>{L("Full name")}</label>
            <input
              autoComplete="name"
              value={authForm.fullName}
              onChange={(e) =>
                setAuthForm((p) => ({ ...p, fullName: e.target.value }))
              }
              className={OP_INPUT}
              placeholder={L("Your full name")}
            />
          </div>
          <div>
            <label className={OP_LABEL}>{L("Phone number")}</label>
            <input
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              value={authForm.phone}
              onChange={(e) =>
                setAuthForm((p) => ({ ...p, phone: e.target.value }))
              }
              className={OP_INPUT}
              placeholder="+91 98765 43210"
            />
          </div>
          <div className="sm:col-span-2">
            <label className={OP_LABEL}>{L("Email address")}</label>
            <input
              type="email"
              autoComplete="email"
              value={authForm.email}
              onChange={(e) =>
                setAuthForm((p) => ({ ...p, email: e.target.value }))
              }
              className={OP_INPUT}
              placeholder={L("you@example.com")}
            />
          </div>
          {passwordField(
            L("Password"),
            "password",
            showPassword,
            setShowPassword,
            L("At least 8 characters, with a letter and a number"),
          )}
          {passwordField(
            L("Confirm password"),
            "confirmPassword",
            showConfirmPassword,
            setShowConfirmPassword,
            L("Re-enter password"),
          )}
        </div>
        {renderPasswordChecklist(authForm.password)}

        <label className="flex items-start gap-3 text-xs text-slate-600 leading-relaxed cursor-pointer">
          <input
            type="checkbox"
            checked={f.consent}
            onChange={(e) => setOp("consent", e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-teal-600"
          />
          <span>
            {L("I confirm these details are mine and accurate. I understand an admin will review my account, and that I will add my vehicle and documents after approval.")}
          </span>
        </label>

        {authError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs p-3"
          >
            <i className="fa-solid fa-circle-exclamation mr-1.5"></i>
            {authError}
          </div>
        )}

        <button
          disabled={authBusy}
          type="submit"
          className="w-full rounded-full bg-brand-teal hover:bg-brand-tealDark disabled:opacity-60 text-white font-extrabold py-2.5 text-sm shadow-md"
        >
          {authBusy ? L("Please wait…") : L("Submit for admin review")}
        </button>
        {renderConsentLine()}
      </form>
    );
  };
  // While Firebase restores the session, the animated splash (rendered
  // below) covers the screen first, so the logo transition always plays
  // on open. Only if auth is still pending after the splash finishes do
  // we show this neutral Loading screen instead of flashing the passenger
  // home/sign-in view at a signed-in operator. The auth effect has an 8s
  // fallback so this cannot hang.
  if (authInitializing && splashDone) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[radial-gradient(640px_340px_at_50%_32%,#123A6B,#050B1F_68%)] text-white px-6 text-center">
        <img src="/confirmseats-logo.svg" alt={L("ConfirmSeats logo")} className="w-20 h-20 rounded-[1.4rem] bg-white shadow-2xl" />
        <div className="text-2xl font-black tracking-tight">
          Confirm<span className="text-[#38BDF8]">Seats</span>
        </div>
        <p className="text-sm font-semibold text-slate-300" role="status">
          {L("Loading...")}
        </p>
      </div>
    );
  }
  return (
    <Suspense fallback={null}>
    <div className="min-h-screen flex flex-col bg-[linear-gradient(180deg,#050B1F_0%,#0A1F44_340px,#DCEBFF_720px,#EAF4FF_100%)] text-brand-navy pb-20 md:pb-0">
      {!splashDone && (
        <div
          className="cs-splash fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[radial-gradient(640px_340px_at_50%_32%,#123A6B,#050B1F_68%)]"
          onClick={() => {
            sessionStorage.setItem("cs-splash-seen", "1");
            setSplashDone(true);
          }}
        >
          <div className="relative">
            <span className="cs-splash-ring absolute inset-0 rounded-[34px] border-2 border-[#38BDF8]" />
            <span className="cs-splash-ring absolute inset-0 rounded-[34px] border border-[#F59E0B]" style={{ animationDelay: "0.7s" }} />
            <div className="cs-splash-logo relative w-32 h-32 rounded-[34px] overflow-hidden bg-white shadow-[0_28px_70px_rgba(0,140,255,0.5)]">
              <img src="/confirmseats-logo.svg" alt={L("ConfirmSeats logo")} className="w-full h-full object-cover" />
              <span className="cs-splash-shine absolute inset-y-0 w-1/3 bg-white/35" />
            </div>
          </div>
          <div className="cs-splash-name mt-7 text-4xl font-black tracking-tight text-white">
            Confirm<span className="text-[#38BDF8]">Seats</span>
          </div>
          <div className="cs-splash-tag mt-2 text-sm font-semibold text-slate-300">
            {L("Your Journey. Your Seat. Confirmed.")}
          </div>
        </div>
      )}
      {/* TOP ANNOUNCEMENT & PILOT BANNER */}
      <div className="bg-white text-slate-600 text-xs py-1.5 px-4 sm:px-6 2xl:px-8 border-b border-slate-200">
        <div className="w-full max-w-[1440px] mx-auto flex flex-wrap items-center gap-2">
          <span className="bg-[#EAF4FF] text-[#0066CC] font-bold px-2 py-0.5 rounded text-xs tracking-wide border border-[#BFE0FF]">
            {L("PURVANCHAL EXPRESSWAY PILOT")}
          </span>
          <span className="hidden sm:inline">
            {L("Approved Interchanges & Toll Plazas Only • Zero Unlawful Ramp Boarding")}
          </span>
        </div>
      </div>

      {/* MAIN APP HEADER */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-xl border-b border-slate-200 shadow-sm before:block before:h-[3px] before:bg-gradient-to-r before:from-[#008CFF] before:via-[#38BDF8] before:to-[#F59E0B]">
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 xl:px-6 2xl:px-8 min-h-16 py-2 xl:py-0 flex flex-wrap items-center gap-x-3 gap-y-2 xl:gap-x-4">
          {/* Brand Logo & Tagline */}
          <motion.div
            className="flex items-center space-x-3 cursor-pointer group shrink-0 min-w-0"
            onClick={() => setCurrentView(isOperatorAccount ? "OPERATOR_DASH" : "HOME")}
            whileTap={{ scale: 0.97 }}
          >
            <img src="/confirmseats-logo.svg" alt={L("ConfirmSeats logo")} className="w-11 h-11 shrink-0 rounded-xl shadow-lg shadow-slate-900/20 group-hover:scale-105 transition-transform" />
            <div>
              <div className="font-extrabold text-lg sm:text-xl tracking-tight text-[#0F172A] flex items-center">
                Confirm<span className="text-brand-teal ml-0.5">Seats</span>
              </div>
              <div className="text-xs text-slate-500 font-medium -mt-0.5 tracking-wide hidden min-[1800px]:block whitespace-nowrap">
                {isOperatorAccount
                  ? currentUser?.businessName || L("Operator Portal")
                  : L("Your Journey. Your Seat. Confirmed.")}
              </div>
            </div>
          </motion.div>

          {/* Navigation Links for Desktop */}
          <nav className="hidden xl:flex flex-1 min-w-0 justify-evenly items-center gap-1 px-1 2xl:gap-2 2xl:px-3 text-[13px] 2xl:text-sm font-semibold text-slate-700">
{!isOperatorAccount && (
            <button
              onClick={() => setCurrentView("HOME")}
              className={`nav-link inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-2.5 2xl:px-3.5 rounded-full hover:bg-[#EAF4FF] hover:text-[#008CFF] transition-colors ${currentView === "HOME" || currentView === "SEARCH" ? "bg-[#EAF4FF] text-[#008CFF]" : ""}`}
            >
              <i className="fa-solid fa-compass w-4 shrink-0 text-center"></i> {t("nav.findTrips")}
            </button>
            )}
{!isOperatorAccount && (
            <button
              onClick={() => {
                if (!currentUser) openAuth("login");
                else setCurrentView("MY_BOOKINGS");
              }}
              className={`nav-link inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-2.5 2xl:px-3.5 rounded-full hover:bg-[#EAF4FF] hover:text-[#008CFF] transition-colors ${currentView === "MY_BOOKINGS" ? "bg-[#EAF4FF] text-[#008CFF]" : ""}`}
            >
              <i className="fa-solid fa-ticket w-4 shrink-0 text-center"></i> {t("nav.myBookings")}
              <span className="tabular-nums">({currentUser ? bookings.filter(isMyBooking).length : 0})</span>
            </button>
            )}
            {isOperatorAccount && (
              <button
                onClick={() => {
                  setCurrentRole("OPERATOR");
                  setCurrentView("OPERATOR_DASH");
                }}
                className={`nav-link inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-2.5 2xl:px-3.5 rounded-full hover:bg-[#EAF4FF] hover:text-[#008CFF] transition-colors ${currentView === "OPERATOR_DASH" ? "bg-[#EAF4FF] text-[#008CFF]" : ""}`}
              >
                <i className="fa-solid fa-gauge w-4 shrink-0 text-center"></i> {L("Dashboard")}
              </button>
            )}
            {isOperatorAccount && (
              <button
                onClick={() => { setCurrentRole("OPERATOR"); setCurrentView("COLLECTION"); }}
                className={`nav-link inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-2.5 2xl:px-3.5 rounded-full hover:bg-[#EAF4FF] hover:text-[#008CFF] transition-colors ${currentView === "COLLECTION" ? "bg-[#EAF4FF] text-[#008CFF]" : ""}`}
              >
                <i className="fa-solid fa-indian-rupee-sign w-4 shrink-0 text-center"></i> {L("Collection")}
              </button>
            )}
            {isOperatorAccount && (
              <button
                onClick={() => { setCurrentRole("OPERATOR"); setCurrentView("VEHICLES"); }}
                className={`nav-link inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-2.5 2xl:px-3.5 rounded-full hover:bg-[#EAF4FF] hover:text-[#008CFF] transition-colors ${currentView === "VEHICLES" ? "bg-[#EAF4FF] text-[#008CFF]" : ""}`}
              >
                <i className="fa-solid fa-van-shuttle w-4 shrink-0 text-center"></i> {L("Add Vehicle")}
              </button>
            )}
            <button
              onClick={() => setCurrentView("SOS")}
              className={`inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-2.5 2xl:px-3.5 rounded-full font-bold transition-colors ${currentView === "SOS" ? "bg-rose-50 text-rose-600" : "text-rose-500 hover:bg-rose-50 hover:text-rose-700"}`}
            >
              <i className="fa-solid fa-triangle-exclamation w-4 shrink-0 text-center"></i> {t("nav.sos")}
            </button>
            {/* Help & Support lives in the floating pill (bottom-right),
                not the header nav — saves header space (15 Dec 2026). */}
{!isOperatorAccount && (
            <button
              onClick={() => setCurrentView("TRACK")}
              className={`nav-link inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-2.5 2xl:px-3.5 rounded-full hover:bg-[#EAF4FF] hover:text-[#008CFF] transition-colors ${currentView === "TRACK" ? "bg-[#EAF4FF] text-[#008CFF]" : ""}`}
            >
              <i className="fa-solid fa-location-dot w-4 shrink-0 text-center"></i> {t("nav.trackBus")}
            </button>
            )}
          </nav>

          {/* Role Switcher Sandbox Toolbar */}
          {(currentUser?.role === "OPERATOR" || isAdminVerified) && (
          <div className="cs-switch hidden xl:inline-flex shrink-0" role="group" aria-label={L("Switch role")}>

{!isOperatorAccount && (
            <button
              onClick={() => {
                if (!currentUser && window.innerWidth < 768) {
                  openAuth("login");
                  return;
                }
                if (currentUser && window.innerWidth < 768) {
                  setProfileForm({
                    fullName: currentUser.fullName || "",
                    phone: normalizeIndianMobile(currentUser.phone || ""),
                  });
                  setCurrentView("PROFILE");
                  return;
                }
                setCurrentRole("PASSENGER");
                if (
                  currentView === "OPERATOR_DASH" ||
                  currentView === "ADMIN_DASH"
                )
                  setCurrentView("HOME");
              }}
              className={`cs-switch-btn ${currentRole === "PASSENGER" ? "is-active" : ""}`}
              aria-pressed={currentRole === "PASSENGER"}
              title={L("Switch to Passenger View")}
            >
              <i className="fa-solid fa-user text-xs"></i>
              <span className="hidden md:inline">{L("Passenger")}</span>
              <span className="md:hidden">
                {currentUser ? L("Profile") : L("Sign in / Sign up")}
              </span>
            </button>
            )}

            {currentUser?.role === "OPERATOR" && currentRole !== "OPERATOR" && (
              <button
                onClick={() => {
                  setCurrentRole("OPERATOR");
                  setCurrentView("OPERATOR_DASH");
                }}
                className={`cs-switch-btn ${currentRole === "OPERATOR" ? "is-active-operator" : ""}`}
                aria-pressed={currentRole === "OPERATOR"}
                title={L("Switch to Operator Portal")}
              >
                <i className="fa-solid fa-car text-xs"></i>
                <span>{L("Operator")}</span>
              </button>
            )}

            {isAdminVerified && !adminCheckLoading && (
              <button
                onClick={() => {
                  setCurrentRole("ADMIN");
                  setCurrentView("ADMIN_DASH");
                }}
                className={`cs-switch-btn ${currentRole === "ADMIN" ? "is-active-admin" : ""}`}
                aria-pressed={currentRole === "ADMIN"}
                title={L("Switch to Transport Admin Console")}
              >
                <i className="fa-solid fa-shield-check text-xs"></i>
                <span>{L("Admin")}</span>
              </button>
            )}
          </div>
          )}

          {/* Theme toggle (light / dark) */}
          <button
            type="button"
            aria-label={L("Toggle dark mode")}
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            className="hidden 2xl:flex items-center gap-2 bg-slate-700 rounded-full p-1.5 shrink-0 text-white"
          >
            <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs ${theme === "light" ? "bg-white text-slate-800" : "text-slate-300"}`}><i className="fa-solid fa-sun"></i></span>
            <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs ${theme === "dark" ? "bg-white text-slate-800" : "text-slate-300"}`}><i className="fa-solid fa-moon"></i></span>
          </button>

          {/* Language toggle (EN / हिंदी) — passenger screens */}
          <div className="cs-switch hidden 2xl:inline-flex shrink-0" role="group" aria-label={L("Language")}>
            <button
              onClick={() => setLanguage("EN")}
              className={`cs-switch-btn cs-switch-btn-lang ${language === "EN" ? "is-active" : ""}`}
              aria-pressed={language === "EN"}
            >
              EN
            </button>
            <button
              onClick={() => setLanguage("HI")}
              className={`cs-switch-btn cs-switch-btn-lang ${language === "HI" ? "is-active" : ""}`}
              aria-pressed={language === "HI"}
            >
              हिंदी
            </button>
          </div>

          <div className="hidden lg:flex items-center gap-2 2xl:gap-3 shrink-0 ml-auto xl:ml-0">
            {currentUser ? (
              <>
                <button
                  onClick={() => {
                    setProfileForm({
                      fullName: currentUser.fullName || "",
                      phone: normalizeIndianMobile(currentUser.phone || ""),
                    });
                    setCurrentView("PROFILE");
                  }}
                  className="text-xs font-bold text-[#008CFF] border border-[#008CFF]/40 rounded-full px-3 py-2 hover:bg-[#EAF4FF]"
                >
                  <span className="w-6 h-6 rounded-full bg-[#008CFF] text-white text-[11px] font-extrabold inline-flex items-center justify-center mr-1.5 align-middle">{(currentUser.fullName || "U").charAt(0).toUpperCase()}</span><span className="max-w-16 2xl:max-w-20 truncate inline-block align-middle">{currentUser.fullName || "Profile"}</span>
                </button>
                <button
                  onClick={handleLogout}
                  className="text-xs font-bold border border-slate-300 text-slate-600 rounded-full px-3 py-2 hover:bg-slate-100"
                >
                  {L("Log out")}
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => openAuth("login", "PASSENGER")}
                  className="btn-glow text-xs font-bold text-white rounded-full px-4 py-2"
                >
                  {L("Sign in / Sign up")}
                </button>
              </>
            )}
          </div>

          {/* Mobile hamburger menu button (below md breakpoint only) */}
          <button
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="xl:hidden ml-auto lg:ml-0 flex items-center justify-center w-10 h-10 shrink-0 rounded-lg text-slate-700 hover:bg-slate-100"
            aria-label={L("Menu")}
            aria-expanded={mobileMenuOpen}
          >
            <i
              className={`fa-solid ${mobileMenuOpen ? "fa-xmark" : "fa-bars"} text-lg`}
            ></i>
          </button>
        </div>

        {/* Mobile navigation panel (below md breakpoint only).
            NOTE: the panel body is a <div>, not a <nav> — the app's own
            mobile stylesheet hides every `header nav` below 768px
            (see styles.css `@media (max-width: 767px)`), which would hide
            the panel's links. */}
        {mobileMenuOpen && (
          <div className="xl:hidden border-t border-slate-200 bg-white">
            <div className="px-4 py-2 flex flex-col text-sm font-semibold text-slate-700">
              {isOperatorAccount ? (<>
              <button onClick={() => { setCurrentRole("OPERATOR"); setCurrentView("OPERATOR_DASH"); setMobileMenuOpen(false); }} className={`text-left py-3 border-b border-slate-100 hover:text-[#008CFF] ${currentView === "OPERATOR_DASH" ? "text-[#008CFF]" : ""}`}>
                <i className="fa-solid fa-gauge mr-1.5"></i> {L("Dashboard")}
              </button>
              <button onClick={() => { setCurrentRole("OPERATOR"); setCurrentView("COLLECTION"); setMobileMenuOpen(false); }} className={`text-left py-3 border-b border-slate-100 hover:text-[#008CFF] ${currentView === "COLLECTION" ? "text-[#008CFF]" : ""}`}>
                <i className="fa-solid fa-indian-rupee-sign mr-1.5"></i> {L("Collection")}
              </button>
              <button onClick={() => { setCurrentRole("OPERATOR"); setCurrentView("VEHICLES"); setMobileMenuOpen(false); }} className={`text-left py-3 border-b border-slate-100 hover:text-[#008CFF] ${currentView === "VEHICLES" ? "text-[#008CFF]" : ""}`}>
                <i className="fa-solid fa-van-shuttle mr-1.5"></i> {L("Add Vehicle")}
              </button>
              <button onClick={() => { setCurrentView("SOS"); setMobileMenuOpen(false); }} className={`text-left py-3 border-b border-slate-100 font-bold ${currentView === "SOS" ? "text-rose-600" : "text-rose-500"}`}>
                <i className="fa-solid fa-triangle-exclamation mr-1.5"></i> {t("nav.sos")}
              </button>
              <button onClick={() => { setCurrentView("SUPPORT"); setMobileMenuOpen(false); }} className={`text-left py-3 hover:text-[#008CFF] ${currentView === "SUPPORT" ? "text-[#008CFF]" : ""}`}>
                <i className="fa-solid fa-circle-question mr-1.5"></i> {t("nav.help")}
              </button>
              </>) : (<>
              <button
                onClick={() => {
                  setCurrentView("HOME");
                  setMobileMenuOpen(false);
                }}
                className={`text-left py-3 border-b border-slate-100 hover:text-[#008CFF] transition-colors ${currentView === "HOME" || currentView === "SEARCH" ? "text-[#008CFF]" : ""}`}
              >
                <i className="fa-solid fa-compass mr-1.5"></i>{" "}
                {t("nav.findTrips")}
              </button>
              <button
                onClick={() => {
                  if (!currentUser) openAuth("login");
                  else setCurrentView("MY_BOOKINGS");
                  setMobileMenuOpen(false);
                }}
                className={`text-left py-3 border-b border-slate-100 hover:text-[#008CFF] transition-colors ${currentView === "MY_BOOKINGS" ? "text-[#008CFF]" : ""}`}
              >
                <i className="fa-solid fa-ticket mr-1.5"></i>{" "}
                {t("nav.myBookings")} (
                {currentUser
                  ? bookings.filter(isMyBooking).length
                  : 0}
                )
              </button>
              <button
                onClick={() => {
                  setCurrentView("SOS");
                  setMobileMenuOpen(false);
                }}
                className={`text-left py-3 border-b border-slate-100 font-bold transition-colors ${currentView === "SOS" ? "text-rose-600" : "text-rose-500 hover:text-rose-700"}`}
              >
                <i className="fa-solid fa-triangle-exclamation mr-1.5"></i>{" "}
                {t("nav.sos")}
              </button>
              <button
                onClick={() => {
                  setCurrentView("SUPPORT");
                  setMobileMenuOpen(false);
                }}
                className={`text-left py-3 border-b border-slate-100 hover:text-teal-300 transition-colors ${currentView === "SUPPORT" ? "text-brand-teal" : ""}`}
              >
                <i className="fa-solid fa-circle-question mr-1.5"></i>{" "}
                {t("nav.help")}
              </button>
              <button
                onClick={() => {
                  setCurrentView("TRACK");
                  setMobileMenuOpen(false);
                }}
                className={`text-left py-3 hover:text-[#008CFF] transition-colors ${currentView === "TRACK" ? "text-[#008CFF]" : ""}`}
              >
                <i className="fa-solid fa-location-dot mr-1.5"></i>{" "}
                {t("nav.trackBus")}
              </button>
              </>)}
              {/* Language + role switcher live inside the menu on mobile (11 Dec 2026) —
                  the header row shows logo + hamburger only below md. */}
              <div className="pt-3 mt-1 border-t border-slate-100 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-label={L("Toggle dark mode")}
                  onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                  className="flex items-center gap-2 bg-slate-700 rounded-full p-1.5 text-white"
                >
                  <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs ${theme === "light" ? "bg-white text-slate-800" : "text-slate-300"}`}><i className="fa-solid fa-sun"></i></span>
                        <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs ${theme === "dark" ? "bg-white text-slate-800" : "text-slate-300"}`}><i className="fa-solid fa-moon"></i></span>
                </button>
                <div className="cs-switch" role="group" aria-label={L("Language")}>
                  <button
                    onClick={() => setLanguage("EN")}
                    className={`cs-switch-btn cs-switch-btn-lang ${language === "EN" ? "is-active" : ""}`}
              aria-pressed={language === "EN"}
                  >
                    EN
                  </button>
                  <button
                    onClick={() => setLanguage("HI")}
                    className={`cs-switch-btn cs-switch-btn-lang ${language === "HI" ? "is-active" : ""}`}
              aria-pressed={language === "HI"}
                  >
                    हिंदी
                  </button>
                </div>
                <div className="cs-switch" role="group" aria-label={L("Switch role")}>
                  {!isOperatorAccount && (
                  <button
                    onClick={() => {
                      setCurrentRole("PASSENGER");
                      setMobileMenuOpen(false);
                      if (
                        currentView === "OPERATOR_DASH" ||
                        currentView === "ADMIN_DASH"
                      )
                        setCurrentView("HOME");
                    }}
                    className={`cs-switch-btn ${currentRole === "PASSENGER" ? "is-active" : ""}`}
                    aria-pressed={currentRole === "PASSENGER"}
                  >
                    <i className="fa-solid fa-user text-xs"></i>
                    <span>{L("Passenger")}</span>
                  </button>
                  )}
                  {currentUser?.role === "OPERATOR" && currentRole !== "OPERATOR" && (
                    <button
                      onClick={() => {
                        setCurrentRole("OPERATOR");
                        setCurrentView("OPERATOR_DASH");
                        setMobileMenuOpen(false);
                      }}
                      className={`cs-switch-btn ${currentRole === "OPERATOR" ? "is-active" : ""}`}
                      aria-pressed={currentRole === "OPERATOR"}
                    >
                      <i className="fa-solid fa-car text-xs"></i>
                      <span>{L("Operator")}</span>
                    </button>
                  )}
                  {isAdminVerified && !adminCheckLoading && (
                    <button
                      onClick={() => {
                        setCurrentRole("ADMIN");
                        setCurrentView("ADMIN_DASH");
                        setMobileMenuOpen(false);
                      }}
                      className={`cs-switch-btn ${currentRole === "ADMIN" ? "is-active-admin" : ""}`}
                      aria-pressed={currentRole === "ADMIN"}
                    >
                      <i className="fa-solid fa-shield-check text-xs"></i>
                      <span>{L("Admin")}</span>
                    </button>
                  )}
                </div>
                {currentUser ? (
                  <button
                    onClick={() => {
                      handleLogout();
                      setMobileMenuOpen(false);
                    }}
                    className="text-xs font-bold border border-slate-300 text-slate-600 rounded-lg px-3 py-2 hover:bg-slate-100"
                  >
                    {L("Log out")}
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      openAuth("login", "PASSENGER");
                      setMobileMenuOpen(false);
                    }}
                    className="btn-glow text-xs font-bold text-white rounded-lg px-4 py-2"
                  >
                    {L("Sign in / Sign up")}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Temporary Lock Active Banner if seats locked */}
        {activeLockTimer && activeLockTimer > 0 && (
          <div className="bg-amber-500 text-brand-navy px-4 py-1.5 text-xs font-bold flex items-center justify-between border-t border-amber-600">
            <div className="flex items-center space-x-2">
              <i className="fa-solid fa-stopwatch animate-bounce"></i>
              <span>
                {L("Seat Reservation Lock Active for Seats: [")}
                {selectedSeats.join(", ")}]
              </span>
            </div>
            <div className="flex items-center space-x-2">
              <span>{L("Expires in:")}</span>
              <span className="bg-brand-navy text-white px-2 py-0.5 rounded font-mono text-sm">
                {Math.floor(activeLockTimer / 60)}:
                {(activeLockTimer % 60).toString().padStart(2, "0")}
              </span>
            </div>
          </div>
        )}
      </header>

      {isAdminVerified && adminSosState === "ready" &&
        adminSosIncidents.some((i) => i.status !== "RESOLVED") && (
          <button
            type="button"
            onClick={() => { setCurrentRole("ADMIN"); setCurrentView("ADMIN_DASH"); }}
            className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-rose-700 text-white font-extrabold text-sm px-5 py-3 rounded-full shadow-2xl animate-pulse"
          >
            <i className="fa-solid fa-triangle-exclamation mr-2"></i>
            {L("Open SOS alerts")}: {adminSosIncidents.filter((i) => i.status !== "RESOLVED").length}
          </button>
        )}
      {currentUser?.operatorStatus === "REJECTED" && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-3 text-center text-sm text-amber-900">
          <span className="font-bold">{L("Your operator request was not approved.")}</span>{" "}
          {currentUser.operatorRejectionReason}{" "}
          <button type="button" onClick={handleOperatorReapply} className="ml-2 bg-amber-600 hover:bg-amber-700 text-white font-bold px-4 py-1.5 rounded-full">
            {L("Apply again")}
          </button>
        </div>
      )}
      {currentUser?.operatorStatus === "SUSPENDED" && (
        <div className="bg-rose-50 border-b border-rose-200 px-4 py-3 text-center text-sm font-bold text-rose-800">
          {L("Your operator account is suspended. You cannot publish trips and your scheduled trips are hidden.")}
          {currentUser.operatorRejectionReason ? ` ${currentUser.operatorRejectionReason}` : ""}
        </div>
      )}
      {myBlock?.blocked === true && (
        <div className="bg-rose-50 border-b border-rose-200 px-4 py-3 text-center text-sm font-bold text-rose-800">
          {L("Your account is blocked from booking. Please contact support.")}
          {myBlock.reason ? ` ${myBlock.reason}` : ""}
        </div>
      )}
      {currentUser?.operatorStatus === "PENDING" && currentUser?.role === "PASSENGER" && (
        <div className="bg-sky-50 border-b border-sky-200 px-4 py-3 text-center text-sm font-bold text-sky-800">
          {L("Your operator access request is pending admin approval.")}
        </div>
      )}

      {/* TOAST ALERTS */}
      {toastMsg && (
        <div className="fixed bottom-20 right-4 z-50 max-w-md animate-fade-in">
          <div
            className={`p-4 rounded-xl shadow-2xl text-white text-sm font-medium flex items-start space-x-3 border ${toastMsg.type === "error"
                ? "bg-rose-700 border-rose-500"
                : toastMsg.type === "warning"
                  ? "bg-amber-600 border-amber-400"
                  : toastMsg.type === "success"
                    ? "bg-emerald-700 border-emerald-500"
                    : "bg-brand-navy border-slate-700"}`}
          >
            <i
              className={`text-base mt-0.5 ${toastMsg.type === "error"
                  ? "fa-solid fa-circle-exclamation"
                  : toastMsg.type === "warning"
                    ? "fa-solid fa-triangle-exclamation"
                    : toastMsg.type === "success"
                      ? "fa-solid fa-circle-check"
                      : "fa-solid fa-bell"}`}
            ></i>
            <div className="flex-1">{toastMsg.text}</div>
            <button
              onClick={() => setToastMsg(null)}
              className="text-white/80 hover:text-white"
            >
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
        </div>
      )}

      {/* MAIN BODY ROUTING */}
      <main className={`flex-1 w-full px-4 sm:px-8 lg:px-14 ${currentView === "AUTH" || currentView === "PROFILE" ? "py-3" : "py-6"}`}>
        <AnimatePresence mode="wait">
          <motion.div
            key={currentView}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          >
        {currentView === "AUTH" && (
          <div
            className={`${authMode === "signup" && authPurpose === "OPERATOR" ? "max-w-2xl" : "max-w-4xl md:grid md:grid-cols-[0.85fr_1.15fr] md:overflow-hidden md:rounded-3xl md:shadow-2xl md:border md:border-slate-200"} mx-auto py-0`}
          >
            {!(authMode === "signup" && authPurpose === "OPERATOR") && (
              <div className="hidden md:flex flex-col justify-center gap-6 relative overflow-hidden bg-[#EAF4FF] text-[#0F172A] p-7">
                <div className="relative z-10">
                  <img
                    src="/confirmseats-logo.svg"
                    alt={L("ConfirmSeats logo")}
                    className="w-20 h-20 rounded-[1.4rem] shadow-lg shadow-slate-900/20 mb-4"
                  />
                  <div className="text-3xl font-extrabold tracking-tight leading-tight">
                    Confirm<span className="text-gradient">Seats</span>
                  </div>
                  <p className="font-extrabold text-lg mt-2 leading-snug">
                    {L("Your Journey. Your Seat. Confirmed.")}
                  </p>
                  <p className="text-slate-600 text-sm mt-1.5 leading-relaxed">
                    {L("Book confirmed seats on Purvanchal Expressway buses & cars.")}
                  </p>
                </div>
                <div className="relative z-10 space-y-3 text-sm">
                  <div className="flex items-center gap-2.5 bg-white rounded-2xl border border-slate-200/70 shadow-sm px-3.5 py-3 font-semibold text-slate-800">
                    <span className="w-8 h-8 shrink-0 rounded-lg bg-[#EAF4FF] flex items-center justify-center text-[#008CFF]">
                      <i className="fa-solid fa-circle-check"></i>
                    </span>
                    {L("Verified operators only")}
                  </div>
                  <div className="flex items-center gap-2.5 bg-white rounded-2xl border border-slate-200/70 shadow-sm px-3.5 py-3 font-semibold text-slate-800">
                    <span className="w-8 h-8 shrink-0 rounded-lg bg-[#EAF4FF] flex items-center justify-center text-[#008CFF]">
                      <i className="fa-solid fa-indian-rupee-sign"></i>
                    </span>
                    {L("Just ₹20 flat advance")}
                  </div>
                  <div className="flex items-center gap-2.5 bg-white rounded-2xl border border-slate-200/70 shadow-sm px-3.5 py-3 font-semibold text-slate-800">
                    <span className="w-8 h-8 shrink-0 rounded-lg bg-[#EAF4FF] flex items-center justify-center text-[#008CFF]">
                      <i className="fa-solid fa-route"></i>
                    </span>
                    {L("8 cities • Lucknow ↔ Ghazipur")}
                  </div>
                </div>
              </div>
            )}
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: "spring", stiffness: 260, damping: 24 }}
              className={`bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden ${authMode === "signup" && authPurpose === "OPERATOR" ? "" : "md:rounded-l-none md:border-l-0 md:shadow-none"}`}
            >
              <div className="bg-[#008CFF] text-white px-4 py-3 sm:px-6 flex items-center gap-3.5">
                <img
                  src="/confirmseats-logo.svg"
                  alt={L("ConfirmSeats logo")}
                  className="w-10 h-10 shrink-0 rounded-xl shadow-md"
                />
                <div>
                <h1 className="text-xl sm:text-2xl font-extrabold leading-tight">
                  {authMode === "forgot"
                    ? L("Reset your password")
                    : authMode === "signup"
                      ? authPurpose === "OPERATOR"
                        ? L("Request Operator Access")
                        : L("Create your account")
                      : authPurpose === "OPERATOR"
                        ? L("Operator Login")
                        : L("Passenger Login")}
                </h1>
                <p className="text-xs sm:text-sm text-blue-100 mt-0.5">
                  {authMode === "forgot"
                    ? L("Enter your registered email and we’ll send you a secure password-reset link.")
                    : authMode === "signup"
                      ? authPurpose === "OPERATOR"
                        ? L("Submit an operator access request. Admin approval is required.")
                        : L("Sign up to reserve seats and manage your journeys.")
                      : authPurpose === "OPERATOR"
                        ? L("Sign in with an approved operator account to manage trips and bookings.")
                        : L("Log in to search trips and manage your bookings.")}
                </p>
                </div>
              </div>
              <div className="p-3.5 sm:p-5">
                {signupPhoneLinkPending ? (
                  <section className="space-y-4" aria-live="polite">
                    <h2 className="text-xl font-extrabold text-center text-brand-navy">{L("Link your phone number")}</h2>
                    <p className="text-sm text-slate-600 text-center">{L("Verify")} {authForm.phone} {L("with an OTP so phone sign-in opens this same account.")}</p>
                    <PhoneLogin linkMode initialPhone={authForm.phone} onSuccess={finishSignupPhoneLink} L={L} />
                    <button type="button" onClick={finishSignupPhoneLink} className="w-full text-xs font-bold text-slate-500 hover:text-brand-teal">{L("Skip for now")}</button>
                  </section>
                ) : emailVerificationPending ? (
                  <section className="space-y-4" aria-live="polite">
                    <div className="w-14 h-14 rounded-2xl bg-teal-50 text-brand-teal flex items-center justify-center mx-auto">
                      <i className="fa-solid fa-envelope-circle-check text-3xl"></i>
                    </div>
                    <h2 className="text-xl font-extrabold text-center text-brand-navy">
                      {L("Verify your email address")}
                    </h2>
                    <p className="text-sm text-slate-600 text-center">
                      {L("We sent a verification link to")}{" "}
                      <strong>{pendingVerificationEmail}</strong>{L(". Open that email, click the link, then return to this page.")}
                    </p>
                    {authError && (
                      <div
                        role="alert"
                        className="rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs p-3"
                      >
                        {authError}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={handleCheckEmailVerification}
                      disabled={authBusy}
                      className="w-full rounded-xl bg-brand-teal hover:bg-brand-tealDark disabled:opacity-60 text-white font-extrabold py-3.5 text-sm"
                    >
                      {authBusy ? L("Checking…") : L("I've verified — Check again")}
                    </button>
                    <button
                      type="button"
                      onClick={handleResendVerificationEmail}
                      disabled={authBusy}
                      className="w-full rounded-xl border border-slate-300 text-brand-navy font-bold py-3 text-sm disabled:opacity-60"
                    >
                      {L("Resend verification email")}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await signOut(auth).catch(() => {});
                        setEmailVerificationPending(false);
                        setPendingVerificationEmail("");
                        setAuthMode("login");
                        setAuthError("");
                      }}
                      className="w-full text-xs font-bold text-slate-500 hover:text-brand-teal"
                    >
                      {L("Cancel and return to login")}
                    </button>
                    <p className="text-xs text-slate-400 text-center">
                      {L("Keep this page open until verification is complete. Do not share the verification link with anyone.")}
                    </p>
                  </section>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-full mb-2">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthPurpose("PASSENGER");
                          setAuthError("");
                        }}
                        className={`py-1.5 rounded-full text-sm font-bold ${authPurpose === "PASSENGER" ? "bg-white text-brand-navy shadow-sm" : "text-slate-500"}`}
                      >
                        {L("Passenger")}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthPurpose("OPERATOR");
                          setAuthError("");
                        }}
                        className={`py-1.5 rounded-full text-sm font-bold ${authPurpose === "OPERATOR" ? "bg-white text-brand-teal shadow-sm" : "text-slate-500"}`}
                      >
                        {L("Operator")}
                      </button>
                    </div>
                    {authMode !== "forgot" && (
                      <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-full mb-3">
                        <button
                          type="button"
                          onClick={() => {
                            setAuthMode("login");
                            setPhoneLoginOpen(true);
                            setAuthError("");
                          }}
                          className={`py-1.5 rounded-full text-sm font-bold ${authMode === "login" ? "bg-white text-brand-navy shadow-sm" : "text-slate-500"}`}
                        >
                          {L("Sign in")}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAuthMode("signup");
                            setPhoneLoginOpen(false);
                            setAuthError("");
                          }}
                          className={`py-1.5 rounded-full text-sm font-bold ${authMode === "signup" ? "bg-white text-brand-navy shadow-sm" : "text-slate-500"}`}
                        >
                          {L("Sign up")}
                        </button>
                      </div>
                    )}
                    {authMode === "signup" && authPurpose === "OPERATOR" ? (
                      renderOperatorSignupForm()
                    ) : authMode === "login" && phoneLoginOpen ? null : (
                      <form onSubmit={handleAuthSubmit} className="space-y-2.5">
                        {authMode === "signup" && (
                          <div className="grid grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-xs font-bold text-slate-600 mb-1">
                                {L("Full name")}
                              </label>
                              <input
                                required
                                autoComplete="name"
                                value={authForm.fullName}
                                onChange={(e) =>
                                  setAuthForm((p) => ({
                                    ...p,
                                    fullName: e.target.value,
                                  }))
                                }
                                className="w-full border border-slate-300 rounded-full px-4 py-2 text-sm focus:outline-none focus:border-[#008CFF] focus:ring-2 focus:ring-[#008CFF]/30 transition-shadow"
                                placeholder={L("Your full name")}
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-600 mb-1">
                                {L("Phone number")}
                              </label>
                              <input
                                required
                                type="tel"
                                inputMode="numeric"
                                autoComplete="tel-national"
                                value={authForm.phone}
                                onChange={(e) =>
                                  setAuthForm((p) => ({
                                    ...p,
                                    phone: e.target.value,
                                  }))
                                }
                                className="w-full border border-slate-300 rounded-full px-4 py-2 text-sm focus:outline-none focus:border-[#008CFF] focus:ring-2 focus:ring-[#008CFF]/30 transition-shadow"
                                placeholder="+91 98765 43210"
                              />
                            </div>
                          </div>
                        )}
                        <div>
                          <label className="block text-xs font-bold text-slate-600 mb-1">
                            {L("Email address")}
                          </label>
                          <input
                            required
                            type="email"
                            autoComplete="email"
                            value={authForm.email}
                            onChange={(e) =>
                              setAuthForm((p) => ({
                                ...p,
                                email: e.target.value,
                              }))
                            }
                            className="w-full border border-slate-300 rounded-full px-4 py-2 text-sm focus:outline-none focus:border-[#008CFF] focus:ring-2 focus:ring-[#008CFF]/30 transition-shadow"
                            placeholder={L("you@example.com")}
                          />
                        </div>
                        <div className={authMode === "signup" ? "grid grid-cols-2 gap-2.5" : ""}>
                        {authMode !== "forgot" && (
                          <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">
                              {L("Password")}
                            </label>
                            <div className="relative">
                            <input
                              required
                              type={showPassword ? "text" : "password"}
                              autoComplete={
                                authMode === "signup"
                                  ? "new-password"
                                  : "current-password"
                              }
                              minLength={authMode === "signup" ? 8 : undefined}
                              value={authForm.password}
                              onChange={(e) =>
                                setAuthForm((p) => ({
                                  ...p,
                                  password: e.target.value,
                                }))
                              }
                              className="w-full border border-slate-300 rounded-full px-4 py-2 text-sm focus:outline-none focus:border-[#008CFF] focus:ring-2 focus:ring-[#008CFF]/30 transition-shadow pr-10"
                              placeholder={L("At least 8 characters, with a letter and a number")}
                            />
                              <button
                                type="button"
                                onClick={() => setShowPassword((v) => !v)}
                                aria-label={showPassword ? L("Hide password") : L("Show password")}
                                title={showPassword ? L("Hide password") : L("Show password")}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
                              >
                                <i className={`fa-solid ${showPassword ? "fa-eye-slash" : "fa-eye"}`}></i>
                              </button>
                            </div>
                          </div>
                        )}
                        {authMode === "signup" && (
                          <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">
                              {L("Confirm password")}
                            </label>
                            <div className="relative">
                            <input
                              required
                              type={showConfirmPassword ? "text" : "password"}
                              autoComplete="new-password"
                              minLength={8}
                              value={authForm.confirmPassword}
                              onChange={(e) =>
                                setAuthForm((p) => ({
                                  ...p,
                                  confirmPassword: e.target.value,
                                }))
                              }
                              className="w-full border border-slate-300 rounded-full px-4 py-2 text-sm focus:outline-none focus:border-[#008CFF] focus:ring-2 focus:ring-[#008CFF]/30 transition-shadow pr-10"
                              placeholder={L("Re-enter")}
                            />
                              <button
                                type="button"
                                onClick={() => setShowConfirmPassword((v) => !v)}
                                aria-label={showConfirmPassword ? L("Hide password") : L("Show password")}
                                title={showConfirmPassword ? L("Hide password") : L("Show password")}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
                              >
                                <i className={`fa-solid ${showConfirmPassword ? "fa-eye-slash" : "fa-eye"}`}></i>
                              </button>
                            </div>
                          </div>
                        )}
                        </div>
                        {authMode === "signup" &&
                          renderPasswordChecklist(authForm.password)}
                        {authError && (
                          <div
                            role="alert"
                            className="rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs p-3"
                          >
                            <i className="fa-solid fa-circle-exclamation mr-1.5"></i>
                            {authError}
                          </div>
                        )}
                        <button
                          disabled={authBusy}
                          type="submit"
                          className="w-full rounded-full bg-brand-teal hover:bg-brand-tealDark disabled:opacity-60 text-white font-extrabold py-2.5 text-sm shadow-md"
                        >
                          {authBusy
                            ? L("Please wait…")
                            : authMode === "signup"
                              ? authPurpose === "OPERATOR"
                                ? L("Request operator access")
                                : L("Create account")
                              : authMode === "forgot"
                                ? L("Reset password")
                                : L("Log in")}
                        </button>
                        {authMode === "signup" && renderConsentLine()}
                      </form>
                    )}
                    {/* Phase 4: phone OTP login — passenger login only
                        (operator login stays email-based). */}
                    {authMode === "login" && phoneLoginOpen && (
                      <PhoneLogin onSuccess={handlePhoneLoginSuccess} L={L} onNoAccount={(digits) => { setAuthMode("signup"); setAuthForm((prev) => ({ ...prev, phone: digits })); setAuthError("No account found with this phone number. Please sign up first, then log in."); }} />
                    )}
                    {(authMode === "login" || authMode === "signup") && (
                      <>
                        <div className="flex items-center gap-3 mt-3">
                          <span className="flex-1 h-px bg-slate-200" />
                          <span className="text-xs font-bold text-slate-400">{L("or")}</span>
                          <span className="flex-1 h-px bg-slate-200" />
                        </div>
                        <button
                          type="button"
                          disabled={authBusy}
                          onClick={handleGoogleSignIn}
                          className="w-full mt-4 rounded-xl border border-slate-300 bg-white hover:border-brand-teal disabled:opacity-60 text-slate-700 font-extrabold py-3.5 text-sm flex items-center justify-center gap-2.5"
                        >
                          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg>
                          {L("Continue with Google")}
                        </button>
                        {authMode === "login" && (
                          <button
                            type="button"
                            onClick={() => {
                              setPhoneLoginOpen(!phoneLoginOpen);
                              setAuthError("");
                            }}
                            className="w-full mt-3 rounded-xl border border-slate-300 bg-white hover:border-brand-teal text-slate-700 font-extrabold py-3.5 text-sm"
                          >
                            {phoneLoginOpen ? L("Continue with email") : L("Continue with phone OTP")}
                          </button>
                        )}
                      </>
                    )}
                    <div className="mt-3 flex items-center justify-between gap-3">
                    {authMode === "login" && (
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode("forgot");
                          setAuthError("");
                          setAuthForm((prev) => ({
                            ...prev,
                            phone: "",
                            password: "",
                            confirmPassword: "",
                          }));
                        }}
                        className="text-xs font-bold text-brand-teal hover:underline"
                      >
                        {L("Forgot password?")}
                      </button>
                    )}
                    {authMode === "forgot" && (
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode("login");
                          setAuthError("");
                          setAuthForm((prev) => ({
                            ...prev,
                            phone: "",
                            password: "",
                            confirmPassword: "",
                          }));
                        }}
                        className="text-xs font-bold text-slate-500 hover:text-brand-teal"
                      >
                        {L("Back to login")}
                      </button>
                    )}
                    {authMode === "signup" && <span />}
                    <button
                      onClick={() => setCurrentView("HOME")}
                      className="text-xs font-bold text-slate-500 hover:text-brand-teal"
                    >
                      {L("Continue browsing trips")} <i className="fa-solid fa-arrow-right text-[10px]"></i>
                    </button>
                    </div>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}

        {/* =========================================================================
                VIEW 1: HOME & SEARCH VIEW
            ========================================================================== */}
        {(currentView === "HOME" || currentView === "SEARCH") && (
          <div className="space-y-8">
            {/* Hero Banner — real photo, MMT style */}
            <div className="relative rounded-[2rem] overflow-hidden shadow-xl shadow-slate-900/10">
              <img
                src="https://images.unsplash.com/photo-1465447142348-e9952c393450?auto=format&fit=crop&w=1400&q=70"
                srcSet="https://images.unsplash.com/photo-1465447142348-e9952c393450?auto=format&fit=crop&w=800&q=70 800w, https://images.unsplash.com/photo-1465447142348-e9952c393450?auto=format&fit=crop&w=1400&q=70 1400w"
                sizes="(max-width: 768px) 800px, 1400px"
                fetchPriority="high"
                alt={L("Purvanchal Expressway from above")}
                className="absolute inset-0 w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#062A4D]/85 via-[#062A4D]/45 to-transparent"></div>
              <div className="absolute inset-0 bg-gradient-to-t from-[#062A4D]/55 via-transparent to-transparent"></div>

              <div className="relative z-10 p-6 sm:p-10 lg:p-14 max-w-3xl">
                <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.05, ease: [0.22, 1, 0.36, 1] }} className="inline-flex items-center space-x-2 bg-white/15 backdrop-blur-md px-3.5 py-1.5 rounded-full text-xs font-semibold text-white border border-white/25 shadow-lg shadow-black/20">
                  <i className="fa-solid fa-road"></i>
                  <span>{t("hero.badge")}</span>
                </motion.div>

                <motion.h1 initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.12, ease: [0.22, 1, 0.36, 1] }} className="text-3xl sm:text-6xl font-extrabold tracking-tight leading-[1.05] text-white mt-4">
                  {t("hero.titleA")}{" "}
                  <span className="text-amber-300">{t("hero.titleB")}</span>{" "}
                  {t("hero.titleC")}
                </motion.h1>

                <motion.p initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, delay: 0.2, ease: [0.22, 1, 0.36, 1] }} className="mt-4 max-w-xl text-sm sm:text-base font-medium text-white/85">
                  {t("hero.sub")}
                </motion.p>

                {/* Hero CTAs */}
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, delay: 0.3, ease: [0.22, 1, 0.36, 1] }} className="mt-7 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
                  <motion.button
                    onClick={() => document.getElementById("search-card")?.scrollIntoView({ behavior: "smooth" })}
                    whileHover={{ scale: 1.04 }}
                    whileTap={{ scale: 0.96 }}
                    transition={{ type: "spring", stiffness: 400, damping: 20 }}
                    className="btn-glow btn-sheen text-white font-extrabold px-7 py-3.5 rounded-2xl text-sm sm:text-base flex items-center justify-center gap-2 w-full sm:w-auto order-1"
                  >
                    <i className="fa-solid fa-ticket"></i> {t("hero.cta")}
                  </motion.button>
                  <span className="text-xs font-semibold text-white bg-white/10 border border-white/25 rounded-full px-3.5 py-2.5 flex items-center justify-center gap-1.5 w-full sm:w-auto order-3 sm:order-none">
                    <i className="fa-solid fa-shield-halved text-teal-200"></i> {t("hero.verified")}
                  </span>
                  <motion.button
                    onClick={() => setCurrentView("TRACK")}
                    whileHover={{ scale: 1.04 }}
                    whileTap={{ scale: 0.96 }}
                    transition={{ type: "spring", stiffness: 400, damping: 20 }}
                    className="bg-white/10 backdrop-blur-md border border-white/40 text-white font-extrabold px-7 py-3.5 rounded-2xl text-sm sm:text-base flex items-center justify-center gap-2 w-full sm:w-auto order-2"
                  >
                    <i className="fa-solid fa-location-dot"></i> {t("hero.track")}
                  </motion.button>
                </motion.div>

                {/* Animated route strip: Lucknow -> Ghazipur */}
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6, delay: 0.45 }} className="mt-9">
                  <div className="flex items-center justify-between text-xs font-bold tracking-wide mb-2">
                    <span className="flex items-center gap-1.5 text-white">
                      <span className="w-2 h-2 rounded-full bg-teal-400 shadow-[0_0_10px_2px_rgba(45,212,191,0.9)]"></span> {L("Lucknow")}
                    </span>
                    <span className="text-amber-300">{L("Lucknow ↔ Ghazipur")}</span>
                    <span className="flex items-center gap-1.5 text-white">
                      {L("Ghazipur")} <span className="w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_10px_2px_rgba(251,191,36,0.9)]"></span>
                    </span>
                  </div>
                  <div className="route-track">
                    <motion.span animate={{ left: ["2%", "92%"] }} transition={{ duration: 5, repeat: Infinity, ease: "easeInOut", repeatType: "mirror" }} className="route-dot" />
                  </div>
                </motion.div>

                {/* Floating glass stat chips */}
                <motion.div variants={staggerContainer} initial="hidden" animate="show" className="mt-6 flex flex-wrap gap-2.5">
                  {[
                    { icon: "fa-location-dot", value: t("hero.chipCities") },
                    { icon: "fa-circle-check", value: t("hero.chipVerified") },
                    { icon: "fa-indian-rupee-sign", value: t("hero.chipAdvance") },
                    { icon: "fa-satellite-dish", value: t("hero.chipGps") },
                  ].map((s) => (
                    <motion.div key={s.value} variants={staggerItem} className="stat-chip-dark">
                      <i className={`fa-solid ${s.icon} text-white`}></i>
                      <span className="font-extrabold text-white">{s.value}</span>
                    </motion.div>
                  ))}
                </motion.div>
              </div>
            </div>

            {/* TRIP SEARCH CARD */}
            <motion.div id="search-card" initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-40px" }} transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }} className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 -mt-10 sm:-mt-14 relative z-20 shadow-2xl shadow-slate-900/15 ring-1 ring-slate-900/5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-brand-navy flex items-center">
                  <i className="fa-solid fa-magnifying-glass text-brand-teal mr-2"></i>
                  {t("search.title")}
                </h2>
                <span className="text-xs bg-emerald-50 text-emerald-700 font-bold px-3 py-1.5 rounded-full border border-emerald-200 flex items-center gap-1.5">
                  {t("search.realTime")}
                </span>
              </div>

              {/* MakeMyTrip-style segmented search bar */}
              <div className="relative grid grid-cols-2 lg:grid-cols-[1.2fr_1.2fr_1fr_1fr] border border-slate-200 rounded-2xl bg-slate-50/60 shadow-inner overflow-visible">
                <div className="relative px-4 py-3 border-b lg:border-b-0 border-r border-slate-200 hover:bg-slate-50 rounded-tl-2xl lg:rounded-bl-2xl">
                  <label className="block text-[11px] font-bold uppercase tracking-widest text-slate-400"><i className="fa-solid fa-location-dot text-[#008CFF] mr-1"></i>{t("search.from")}</label>
                  <CitySearchField
                    stopId={searchQuery.fromStopId}
                    onSelect={(cityId) => setSearchQuery((prev) => ({ ...prev, fromStopId: cityId }))}
                    L={L}
                    language={language}
                    ariaLabel={t("search.from")}
                  />
                </div>
                <button
                  type="button"
                  aria-label={L("Swap from and to")}
                  onClick={() => setSearchQuery((prev) => ({ ...prev, fromStopId: prev.toStopId, toStopId: prev.fromStopId }))}
                  className="absolute z-10 left-1/2 lg:left-[27%] top-[52px] lg:top-1/2 -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-[#008CFF] border-4 border-white shadow-lg shadow-blue-500/40 text-white hover:rotate-180 hover:scale-110 transition-all duration-300"
                >
                  <i className="fa-solid fa-arrow-right-arrow-left text-sm"></i>
                </button>
                <div className="relative px-4 py-3 lg:pl-8 border-b lg:border-b-0 lg:border-r border-slate-200 hover:bg-slate-50 rounded-tr-2xl lg:rounded-tr-none">
                  <label className="block text-[11px] font-bold uppercase tracking-widest text-slate-400"><i className="fa-solid fa-flag-checkered text-emerald-500 mr-1"></i>{t("search.to")}</label>
                  <CitySearchField
                    stopId={searchQuery.toStopId}
                    onSelect={(cityId) => setSearchQuery((prev) => ({ ...prev, toStopId: cityId }))}
                    L={L}
                    language={language}
                    ariaLabel={t("search.to")}
                  />
                </div>
                <div className="relative px-4 py-3 border-r border-slate-200 hover:bg-slate-50 rounded-bl-2xl lg:rounded-bl-none">
                  <label className="block text-xs text-slate-500">{t("search.date")} <i className="fa-solid fa-chevron-down text-[10px] text-brand-teal"></i></label>
                  <div className="text-brand-navy leading-tight">
                    <span className="text-2xl sm:text-3xl font-extrabold">{Number((searchQuery.date || "").split("-")[2] || 0)}</span>
                    <span className="text-base font-bold ml-1">{(language === "HI" ? QUICK_DATE_MONTHS_HI : QUICK_DATE_MONTHS)[Number((searchQuery.date || "").split("-")[1]) - 1] || ""}&apos;{String((searchQuery.date || "").slice(2, 4))}</span>
                    <span className="block text-xs text-slate-500">{searchQuery.date ? new Date(searchQuery.date + "T00:00:00").toLocaleDateString(language === "HI" ? "hi-IN" : "en-IN", { weekday: "long" }) : ""}</span>
                  </div>
                  <input
                    type="date"
                    onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* native tap fallback */ } }}
                    min={new Date().toLocaleDateString("en-CA")}
                    value={searchQuery.date}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (!v) return;
                      // Code-side backstop for old iOS (13 Dec 2026): the
                      // native min= above is not enforced there, so a
                      // past date could be picked and the search would
                      // silently show no trips — clamp it to today.
                      const today = new Date().toLocaleDateString("en-CA");
                      setSearchQuery((prev) => ({ ...prev, date: v < today ? today : v }));
                    }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    aria-label={t("search.date")}
                  />
                </div>
                <div className="relative px-4 py-3 hover:bg-slate-50 rounded-br-2xl">
                  <label className="block text-xs text-slate-500">{t("search.passengers")} <i className="fa-solid fa-chevron-down text-[10px] text-brand-teal"></i></label>
                  <div className="flex items-center gap-2 text-brand-navy">
                    <i className="fa-solid fa-user text-lg"></i>
                    <span className="text-2xl sm:text-3xl font-extrabold">{searchQuery.passengersCount}</span>
                    <span className="text-sm font-semibold">{searchQuery.passengersCount === 1 ? t("search.solo") : t("search.group")}</span>
                  </div>
                  <select
                    value={searchQuery.passengersCount}
                    onChange={(e) => setSearchQuery((prev) => ({ ...prev, passengersCount: parseInt(e.target.value) }))}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    aria-label={t("search.passengers")}
                  >
                    {[1, 2, 3, 4, 5, 6, 7].map((num) => (
                      <option key={num} value={num}>{num} {num === 1 ? t("search.solo") : t("search.group")}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-center mt-4">
                <motion.button
                  onClick={() => {
                    setCurrentView("SEARCH");
                    setTimeout(() => document.getElementById("available-vehicles")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
                  }}
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.97 }}
                  transition={{ type: "spring", stiffness: 400, damping: 20 }}
                  className="btn-glow btn-sheen text-white font-extrabold tracking-wide text-base px-16 py-3.5 rounded-full shadow-xl shadow-blue-500/40 bg-gradient-to-r from-[#008CFF] to-[#0066CC]"
                >
                  {t("search.title").split(" ")[0]} <i className="fa-solid fa-arrow-right ml-1"></i>
                </motion.button>
              </div>

              {isReverseTrip && (
                <div className="mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center space-x-2">
                  <i className="fa-solid fa-triangle-exclamation text-rose-600 text-sm"></i>
                  <span>
                    {L("From and To are the same city — choose a different city.")}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSearchQuery((prev) => ({ ...prev, fromStopId: prev.toStopId, toStopId: prev.fromStopId }))}
                    className="ml-auto shrink-0 font-bold underline"
                  >
                    {L("Swap")}
                  </button>
                </div>
              )}

              {/* Safety & Compliance Assurance */}
              <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between text-xs text-slate-500 gap-2">
                <div className="flex items-center space-x-3">
                  <span className="flex items-center text-emerald-700 font-medium">
                    <i className="fa-solid fa-circle-check text-emerald-500 mr-1"></i>{" "}
                    {t("search.assured1")}
                  </span>
                  <span className="flex items-center text-emerald-700 font-medium">
                    <i className="fa-solid fa-circle-check text-emerald-500 mr-1"></i>{" "}
                    {t("search.assured2")}
                  </span>
                  <span className="flex items-center text-emerald-700 font-medium">
                    <i className="fa-solid fa-circle-check text-emerald-500 mr-1"></i>{" "}
                    {t("search.assured3")}
                  </span>
                </div>
                <div className="text-slate-400">
                  {t("search.distance")}{" "}
                  <strong>{Math.abs(toStop.km - fromStop.km)} {L("km")}</strong>{" "}
                  {t("search.kmApprox")}
                </div>
              </div>
            </motion.div>

            {/* TRIP RESULTS LIST */}
            <div id="available-vehicles" className="space-y-4 scroll-mt-24">
              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2">
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-brand-navy">
                    {t("results.title")} {L(shortStopName(fromStop.name))}{" "}
                    <i className="fa-solid fa-arrow-right-long text-brand-teal mx-1 text-sm"></i>{" "}
                    {L(shortStopName(toStop.name))}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {filteredSearchResults.length} {t("results.subA")}{" "}
                    <strong className="text-brand-navy">
                      {searchQuery.passengersCount}{" "}
                      {searchQuery.passengersCount === 1
                        ? t("results.seatWord")
                        : t("results.seats")}
                    </strong>{" "}
                    {t("results.subB")}
                  </p>
                </div>

                {/* Informational Group Badge */}
                {searchQuery.passengersCount > 1 && (
                  <span className="bg-amber-50 text-amber-800 border border-amber-300 px-3 py-1 rounded-full text-xs font-bold inline-flex items-center w-fit">
                    <i className="fa-solid fa-users mr-1.5"></i> {t("results.groupMode")}{" "}
                    {searchQuery.passengersCount} {t("results.seats")}
                  </span>
                )}
              </div>

              {/* MMT-style filters: sort + AC only + time of day */}
              <div className="flex flex-wrap items-center gap-2 bg-white rounded-2xl border border-slate-200 px-4 py-3 shadow-sm">
                <label className="text-xs font-bold text-slate-600 flex items-center gap-2">
                  <i className="fa-solid fa-arrow-down-wide-short text-[#008CFF]"></i> {t("filter.sort")}
                  <select
                    value={resultSort}
                    onChange={(e) => setResultSort(e.target.value)}
                    className="bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-semibold text-brand-navy focus:outline-none focus:border-[#008CFF] focus:ring-2 focus:ring-[#008CFF]/30 transition-shadow"
                  >
                    <option value="RECOMMENDED">{t("filter.recommended")}</option>
                    <option value="FARE_ASC">{t("filter.fareLow")}</option>
                    <option value="FARE_DESC">{t("filter.fareHigh")}</option>
                    <option value="TIME_ASC">{t("filter.earliest")}</option>
                    <option value="TIME_DESC">{t("filter.latest")}</option>
                  </select>
                </label>
                <button
                  onClick={() => setResultAcOnly((v) => !v)}
                  className={`text-xs font-bold px-3 py-1.5 rounded-full border ${resultAcOnly ? "bg-[#008CFF] text-white border-[#008CFF]" : "bg-white text-slate-600 border-slate-300 hover:border-[#008CFF]"}`}
                >
                  <i className="fa-solid fa-snowflake mr-1"></i> {t("filter.acOnly")}
                </button>
                <button
                  onClick={() => setResultWomenOnly((v) => !v)}
                  className={`text-xs font-bold px-3 py-1.5 rounded-full border ${resultWomenOnly ? "bg-[#008CFF] text-white border-[#008CFF]" : "bg-white text-slate-600 border-slate-300 hover:border-[#008CFF]"}`}
                >
                  <i className="fa-solid fa-person-dress mr-1"></i> {L("Women-only rides")}
                </button>
                {["ALL", "MORNING", "AFTERNOON", "EVENING"].map((slot) => (
                  <button
                    key={slot}
                    onClick={() => setResultTimeOfDay(slot)}
                    className={`text-xs font-bold px-3 py-1.5 rounded-full border ${resultTimeOfDay === slot ? "bg-[#008CFF] text-white border-[#008CFF]" : "bg-white text-slate-600 border-slate-300 hover:border-[#008CFF]"}`}
                  >
                    {slot === "ALL"
                      ? t("filter.timeAll")
                      : slot === "MORNING"
                        ? t("filter.morning")
                        : slot === "AFTERNOON"
                          ? t("filter.afternoon")
                          : t("filter.evening")}
                  </button>
                ))}
                {(resultSort !== "RECOMMENDED" ||
                  resultAcOnly ||
                  resultWomenOnly ||
                  resultTimeOfDay !== "ALL") && (
                  <button
                    onClick={() => {
                      setResultSort("RECOMMENDED");
                      setResultAcOnly(false);
                      setResultWomenOnly(false);
                      setResultTimeOfDay("ALL");
                    }}
                    className="text-xs font-bold text-rose-600 hover:underline"
                  >
                    {t("results.clearFilters")}
                  </button>
                )}
              </div>

              {tripsNeedSignIn ? (
                <div className="bg-white rounded-2xl p-10 text-center border border-dashed border-slate-300">
                  <div className="w-16 h-16 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mx-auto mb-3 text-2xl">
                    <i className="fa-solid fa-bus"></i>
                  </div>
                  <h4 className="font-bold text-slate-800 text-base">
                    {t("results.signInTitle")}
                  </h4>
                  <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                    {t("results.signInSub")}
                  </p>
                  <button
                    onClick={() => openAuth("login")}
                    className="mt-4 rounded-xl bg-[#008CFF] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#0070CC]"
                  >
                    {t("results.signInButton")}
                  </button>
                </div>
              ) : firestoreDataError ? (
                <div className="bg-white rounded-2xl p-10 text-center border border-dashed border-slate-300">
                  <div className="w-16 h-16 bg-rose-50 text-rose-400 rounded-full flex items-center justify-center mx-auto mb-3 text-2xl">
                    <i className="fa-solid fa-triangle-exclamation"></i>
                  </div>
                  <h4 className="font-bold text-slate-800 text-base">
                    {t("results.loadErrorTitle")}
                  </h4>
                  <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                    {firestoreDataError}
                  </p>
                </div>
              ) : firestoreDataLoading ? (
                <div className="bg-white rounded-2xl p-10 text-center border border-dashed border-slate-300">
                  <div className="w-16 h-16 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mx-auto mb-3 text-2xl">
                    <i className="fa-solid fa-spinner fa-spin"></i>
                  </div>
                  <h4 className="font-bold text-slate-800 text-base">
                    {L("Loading trips...")}
                  </h4>
                </div>
              ) : searchResults.length === 0 ? (
                <div className="bg-white rounded-2xl p-10 text-center border border-dashed border-slate-300">
                  <div className="w-16 h-16 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mx-auto mb-3 text-2xl">
                    <i className="fa-solid fa-bus"></i>
                  </div>
                  <h4 className="font-bold text-slate-800 text-base">
                    {t("results.emptyTitle")}
                  </h4>
                  <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                    {t("results.emptySub")}
                  </p>
                </div>
              ) : filteredSearchResults.length === 0 ? (
                <div className="bg-white rounded-2xl p-10 text-center border border-dashed border-slate-300">
                  <h4 className="font-bold text-slate-800 text-base">
                    {t("results.filterEmpty")}
                  </h4>
                  <button
                    onClick={() => {
                      setResultSort("RECOMMENDED");
                      setResultAcOnly(false);
                      setResultTimeOfDay("ALL");
                    }}
                    className="mt-3 text-xs font-bold text-[#008CFF] hover:underline"
                  >
                    {t("results.clearFilters")}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4">
                  {filteredSearchResults.map((trip, idx) => (
                    <motion.div
                      key={trip.id}
                      initial={{ opacity: 0, y: 18 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.45, delay: idx * 0.07, ease: [0.22, 1, 0.36, 1] }}
                      className="lift-hover relative overflow-hidden bg-white rounded-2xl border border-slate-200 hover:border-[#008CFF]/50 p-5 sm:p-6 hover:shadow-xl hover:shadow-slate-900/10 flex flex-col md:flex-row md:items-center justify-between gap-6"
                    >
                      {/* Photo thumbnail */}
                      <div className="shrink-0 -mx-5 -mt-5 sm:-mx-6 sm:-mt-6 md:mx-0 md:mt-0 mb-1 md:mb-0 md:self-stretch">
                        {trip.operatorPhoto ? (<img src={trip.operatorPhoto} alt={trip.operatorName} loading="lazy" className="w-full md:w-44 h-52 md:h-full object-cover object-top md:rounded-xl" />) : (<img src="https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=600&q=70" alt={L("Car on the expressway")} loading="lazy" className="w-full md:w-44 h-36 md:h-full object-cover md:rounded-xl" />)}
                      </div>
                      {/* Left Column: Operator & Timing */}
                      <div className="space-y-3 flex-1">
                        <div className="flex items-center space-x-3">
                          <span className="px-2.5 py-0.5 rounded-md text-xs font-bold uppercase tracking-wider bg-teal-50 text-brand-teal border border-teal-200">
                            {L(trip.vehicle.category)}
                          </span>
                          {trip.womenOnly && (
                            <span className="px-2.5 py-0.5 rounded-md text-xs font-bold uppercase tracking-wider bg-pink-50 text-pink-700 border border-pink-200">
                              <i className="fa-solid fa-person-dress mr-1"></i>
                              {L("Women-only")}
                            </span>
                          )}
                          {trip.status === "IN_PROGRESS" && (
                            <span className="px-2.5 py-0.5 rounded-md text-xs font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                              {L("Running — book ahead stops")}
                            </span>
                          )}
                          {(trip.vehicle?.comfortTags || []).map((tag) => (
                            <span
                              key={tag}
                              className="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200"
                            >
                              {L(tag)}
                            </span>
                          ))}
                          <span className="text-xs font-semibold text-slate-500 flex items-center">
                            <i className="fa-solid fa-star text-amber-400 mr-1"></i>{" "}
                            {trip.vehicle?.rating ? trip.vehicle.rating : L("New")}
                          </span>
                          <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded font-mono">
                            {trip.regNo}
                          </span>
                        </div>

                        <div>
                          <h4 className="text-lg font-extrabold text-brand-navy flex items-center">
                            <button type="button" onClick={() => setPublicOperator(trip)} className="hover:text-[#008CFF] hover:underline text-left" title={L("View operator profile")}>
                              {trip.operatorName}
                            </button>
                          </h4>
                          <p className="text-xs text-slate-500">
                            {trip.vehicleModel}
                          </p>
                          {trip.couponCode && (
                            <span className="inline-block mt-1 text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full">
                              {L("Coupon")} {trip.couponCode}: ₹{trip.couponDiscount || 0} {L("off")}
                            </span>
                          )}
                          <button type="button" className="block mt-1 text-xs font-bold text-[#008CFF] hover:underline" onClick={async () => {
                            try { await updateDoc(doc(db, "trips", trip.id), { waitlistCount: (trip.waitlistCount || 0) + 1 }); showToast(L("Added to waitlist. Operator will see demand."), "success"); }
                            catch { showToast(L("Please sign in to join waitlist."), "info"); }
                          }}>
                            {L("Join waitlist")}{trip.waitlistCount ? L(" ({0} waiting)", trip.waitlistCount) : ""}
                          </button>
                        </div>

                        {/* Departure - Arrival Visualizer */}
                        <div className="flex items-center space-x-4 pt-1">
                          <div>
                            <div className="text-base font-extrabold text-slate-900">
                              {trip.departureTime}
                            </div>
                            <div className="text-xs text-slate-500 truncate max-w-[140px]">
                              {fromStop.name.split("(")[0]}
                            </div>
                          </div>
                          <div className="flex-1 max-w-[120px] flex flex-col items-center">
                            <div className="text-xs text-slate-400 font-semibold mb-1">
                              {Math.abs(toStop.km - fromStop.km)} {L("km")}
                            </div>
                            <div className="w-full bg-slate-200 h-1 rounded-full relative">
                              <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-brand-teal -translate-y-1/2"></div>
                              <div className="w-2 h-2 rounded-full bg-brand-teal absolute left-0 top-1/2 -translate-y-1/2"></div>
                              <div className="w-2 h-2 rounded-full bg-brand-navy absolute right-0 top-1/2 -translate-y-1/2"></div>
                            </div>
                            <div className="text-xs text-teal-700 font-bold mt-1">
                              {L("Express Service")}
                            </div>
                          </div>
                          <div>
                            <div className="text-base font-extrabold text-slate-900">
                              {trip.estimatedArrivalTime}
                            </div>
                            <div className="text-xs text-slate-500 truncate max-w-[140px]">
                              {toStop.name.split("(")[0]}
                            </div>
                          </div>
                        </div>
                        {(trip.boardingPoint || trip.dropPoint) && (
                          <div className="text-xs text-slate-600 pt-1">
                            <i className="fa-solid fa-location-dot text-[#008CFF] mr-1"></i>
                            {L("Boarding")}: {trip.boardingPoint ? L(trip.boardingPoint) : L(shortStopName(fromStop.name))}
                            {"  ·  "}
                            <i className="fa-solid fa-flag-checkered text-emerald-500 mr-1"></i>
                            {L("Drop")}: {trip.dropPoint ? L(trip.dropPoint) : L(shortStopName(toStop.name))}
                          </div>
                        )}
                      </div>

                      {/* Middle: Availability Breakdown */}
                      <div className="border-t md:border-t-0 md:border-l border-slate-100 pt-3 md:pt-0 md:pl-6 space-y-2">
                        <div className="text-xs text-slate-500 font-medium">
                          {t("results.segmentAvailability")}
                        </div>
                        <div className="flex items-center space-x-2">
                          <span className="text-2xl font-black text-emerald-600">
                            {trip.availableCount}
                          </span>
                          <span className="text-xs text-slate-500 leading-tight">
                            {t("results.seatsLeft")}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400">
                          {t("results.totalCapacity")} {trip.totalCapacity}
                        </div>
                      </div>

                      {/* Right Column: Transparent Fares & Action */}
                      <div className="border-t md:border-t-0 md:border-l border-slate-100 pt-3 md:pt-0 md:pl-6 flex flex-col justify-between items-start md:items-end min-w-[200px]">
                        <div className="text-left md:text-right space-y-0.5">
                          <div className="text-xs text-slate-500 font-medium">
                            {t("results.totalFare")} ({searchQuery.passengersCount}{" "}
                            {searchQuery.passengersCount === 1
                              ? t("results.seatWord")
                              : t("results.seats")}
                            ):
                          </div>
                          <div className="text-3xl font-black text-[#0F172A]">
                            ₹{trip.totalGroupFare}
                          </div>
                          <div className="text-xs text-amber-700 font-semibold bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                            {t("results.payAdvance")} ₹{trip.groupAdvance} {t("results.advanceNow")}
                          </div>
                          <div className="text-xs text-slate-400">
                            {L("Balance ₹")}{trip.groupBalance} {t("results.balance")}
                          </div>
                        </div>

                        <motion.button
                          onClick={() => startSeatSelection(trip)}
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.97 }}
                          transition={{ type: "spring", stiffness: 400, damping: 22 }}
                          className="btn-sheen w-full mt-4 bg-[#008CFF] hover:bg-[#0072E6] text-white text-sm font-bold py-3 px-4 rounded-xl shadow-lg shadow-blue-600/30 transition-colors flex items-center justify-center space-x-2"
                        >
                          <span>{t("results.selectSeats")}</span>
                          <i className="fa-solid fa-arrow-right text-xs"></i>
                        </motion.button>
                      </div>
                    </motion.div>
                  ))}
                </div>
              )}
            </div>

            {/* WHY CONFIRMSEAT — premium feature strip */}
            <motion.div initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-40px" }} transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }} className="pt-2">
              <h3 className="text-xl sm:text-2xl font-black text-brand-navy text-center">
                {t("why.title")} Confirm<span className="text-[#008CFF]">Seats</span>
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 text-center mt-1 mb-5">
                {t("why.sub")}
              </p>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { icon: "fa-circle-check", tint: "from-teal-500 to-emerald-500", title: L("Verified Operators"), text: L("Only approved operators with valid permits can list trips.") },
                  { icon: "fa-indian-rupee-sign", tint: "from-amber-500 to-orange-500", title: L("₹20 Flat Advance"), text: L("Pay a tiny advance now; the balance goes to the operator on board.") },
                  { icon: "fa-lock", tint: "from-sky-500 to-indigo-500", title: L("Atomic Seat Locking"), text: L("Your selected seats are locked instantly — no double booking.") },
                  { icon: "fa-triangle-exclamation", tint: "from-rose-500 to-red-500", title: L("SOS Emergency Help"), text: L("One-tap emergency support on every journey, day or night.") },
                ].map((f) => (
                  <div key={f.title} className="lift-hover bg-white rounded-2xl border border-slate-200 hover:border-teal-300 p-5 hover:shadow-xl hover:shadow-slate-900/10">
                    <div className="feature-tile bg-[#008CFF]">
                      <i className={`fa-solid ${f.icon}`}></i>
                    </div>
                    <div className="font-extrabold text-brand-navy text-sm mt-3">{f.title}</div>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">{f.text}</p>
                  </div>
                ))}
              </div>
            </motion.div>
          </div>
        )}

        {/* =========================================================================
                VIEW 2: INTERACTIVE BUS / VAN SEAT SELECTION
            ========================================================================== */}
        {currentView === "SEATS" && selectedTrip && (
          <div className="space-y-6">
            {/* Header Navigation */}
            <div className="flex items-center justify-between">
              <button
                onClick={() => setCurrentView("SEARCH")}
                className="text-xs font-bold text-slate-600 hover:text-brand-navy flex items-center"
              >
                <i className="fa-solid fa-chevron-left mr-1"></i> {t("seats.back")}
              </button>
              <div className="text-xs font-bold text-slate-500">
                {t("seats.segment")}{" "}
                <span className="text-brand-navy">
                  {fromStop.name.split("(")[0]} → {toStop.name.split("(")[0]}
                </span>
              </div>
            </div>

            {/* Guest seat-map preview (11 Dec 2026): guests see live occupied
                seats but cannot tap them; reserving needs sign-in. */}
            {!currentUser && (
              <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                <span>
                  <strong>{L("Seat map preview.")}</strong> {L("Occupied seats are shown live — sign in to reserve seats for this trip.")}
                </span>
                <button
                  onClick={() => openAuth("login")}
                  className="shrink-0 rounded-xl bg-brand-teal hover:bg-brand-tealDark text-white font-bold px-4 py-2.5 text-sm"
                >
                  {L("Sign in to reserve seats")}
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Left: Seat Map Layout Visualizer */}
              <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-40px" }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} className="glass-card lg:col-span-2 rounded-2xl p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 gap-3">
                  <div>
                    <h3 className="text-lg font-bold text-brand-navy flex items-center">
                      <i className="fa-solid fa-couch text-brand-teal mr-2"></i>
                      {t("seats.title")}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {selectedTrip.vehicle.model} {L("• Registration:")}{" "}
                      {selectedTrip.regNo}
                    </p>
                    <p className="text-xs font-semibold text-[#008CFF] mt-1">
                      {L("Tap seats to select — you can book more than one seat.")}
                    </p>
                  </div>

                  {/* Legend */}
                  <div className="flex items-center space-x-3 text-xs">
                    <span className="flex items-center">
                      <span className="w-3.5 h-3.5 rounded bg-slate-100 border border-slate-300 mr-1.5 inline-block"></span>{" "}
                      {t("seats.legendAvailable")}
                    </span>
                    <span className="flex items-center">
                      <span className="w-3.5 h-3.5 rounded bg-brand-teal text-white mr-1.5 inline-block"></span>{" "}
                      {t("seats.legendSelected")}
                    </span>
                    <span className="flex items-center">
                      <span className="w-3.5 h-3.5 rounded bg-slate-300 border border-slate-400 mr-1.5 inline-block"></span>{" "}
                      {t("seats.legendReserved")}
                    </span>
                  </div>
                </div>

                {/* Car seat layout: front passenger seat beside the
                    driver, then rear rows. Hatchback/sedan = 4 passenger
                    seats, SUV/MUV = 6 or 7. Older larger vehicles keep the
                    previous grid so their trips still render. */}
                <div className="py-8 max-w-sm mx-auto">
                  <div className="border-4 border-slate-200 rounded-3xl p-4 bg-white relative shadow-xl">
                    <div className="border-b-2 border-dashed border-slate-300 pb-3 mb-6 flex justify-between items-center text-xs text-slate-400 font-bold uppercase">
                      <span>{L("Front / Windshield")}</span>
                      <span className="bg-slate-200 text-slate-700 px-2 py-1 rounded flex items-center">
                        <i className="fa-solid fa-steering-wheel mr-1"></i>{" "}
                        {L("Driver")}
                      </span>
                    </div>
                    {(() => {
                      const capacity = selectedTrip.totalCapacity || 0;
                      const carRows =
                        capacity === 4
                          ? [[1], [2, 3, 4]]
                          : capacity === 6
                            ? [[1], [2, 3], [4, 5, 6]]
                            : capacity === 7
                              ? [[1], [2, 3, 4], [5, 6, 7]]
                              : null;
                      const occupiedSeats = getOccupiedSeatsForSegment(
                        selectedTrip.id,
                        fromStop.sequence,
                        toStop.sequence,
                        bookings,
                        effectiveSeatLocks,
                        selectedTrip.blockedSeats || [],
                      );
                      const seatLabel = (seatNum) =>
                        seatNum === 1
                          ? L("Front")
                          : capacity === 4
                            ? seatNum === 3
                              ? L("Rear middle")
                              : L("Rear window")
                            : seatNum === 3 || seatNum === 6
                              ? L("Middle")
                              : L("Window");
                      const renderSeat = (seatNum) => {
                        const isOccupied = occupiedSeats.includes(seatNum);
                        const isSelected = selectedSeats.includes(seatNum);
                        return (
                          <motion.button
                            key={seatNum}
                            disabled={isOccupied || !currentUser}
                            onClick={() => toggleSeatSelection(seatNum)}
                            whileTap={{ scale: isOccupied ? 1 : 0.9 }}
                            animate={{ scale: isSelected ? 1.07 : 1 }}
                            transition={{ type: "spring", stiffness: 500, damping: 22 }}
                            className={`h-14 rounded-xl font-bold text-sm transition-colors flex flex-col items-center justify-center relative ${
                              isOccupied
                                ? "bg-slate-200 text-slate-400 cursor-not-allowed border border-slate-300 line-through"
                                : isSelected
                                  ? "seat-glow bg-[#008CFF] text-white shadow-lg ring-2 ring-[#66B8FF]"
                                  : "bg-white hover:bg-[#EAF4FF] text-slate-700 border border-slate-300 hover:border-[#008CFF] hover:shadow-md shadow-sm"
                            }`}
                          >
                            <i className="fa-solid fa-chair text-xs mb-0.5"></i>
                            <span>{seatNum}</span>
                            {carRows && (
                              <span className="text-[9px] font-semibold opacity-70 leading-none">
                                {seatLabel(seatNum)}
                              </span>
                            )}
                            {isSelected && (
                              <span className="absolute -top-1 -right-1 w-3 h-3 bg-white text-brand-teal rounded-full text-[8px] flex items-center justify-center">
                                ✓
                              </span>
                            )}
                          </motion.button>
                        );
                      };
                      if (!carRows) {
                        return (
                          <div className="grid gap-3" style={{ gridTemplateColumns: "1fr 1fr 24px 1fr 1fr" }}>
                            {Array.from({ length: capacity }, (_, i) => i + 1).map(
                              (seatNum) => (
                                <React.Fragment key={seatNum}>
                                  {renderSeat(seatNum)}
                                  {seatNum % 4 === 2 && <div aria-hidden="true"></div>}
                                </React.Fragment>
                              ),
                            )}
                          </div>
                        );
                      }
                      return (
                        <div className="space-y-4">
                          {carRows.map((row, rowIdx) => (
                            <div key={rowIdx}>
                              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                                {rowIdx === 0
                                  ? L("Front row")
                                  : rowIdx === carRows.length - 1
                                    ? L("Rear row")
                                    : L("Middle row")}
                              </p>
                              {rowIdx === 0 ? (
                                <div className="grid grid-cols-2 gap-3">
                                  <div className="h-14 rounded-xl bg-slate-100 border border-dashed border-slate-300 text-slate-400 text-xs font-bold flex flex-col items-center justify-center">
                                    <i className="fa-solid fa-steering-wheel mb-0.5"></i>
                                    {L("Driver")}
                                  </div>
                                  {row.map(renderSeat)}
                                </div>
                              ) : (
                                <div
                                  className={`grid gap-3 ${row.length === 2 ? "grid-cols-2 px-8" : "grid-cols-3"}`}
                                >
                                  {row.map(renderSeat)}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                    <div className="mt-8 pt-3 border-t-2 border-dashed border-slate-300 text-center text-xs text-slate-400 font-bold uppercase tracking-wider">
                      {L("Rear")}
                    </div>
                  </div>
                </div>

                <div className="bg-teal-50 border border-teal-200 rounded-xl p-3 text-xs text-teal-800 flex items-start space-x-2">
                  <i className="fa-solid fa-circle-info text-teal-600 mt-0.5"></i>
                  <span>
                    <strong>{L("Dynamic Expressway Allocation:")}</strong> {L("A seat shown as reserved for an overlapping segment might be bookable from subsequent stops. Our algorithm guarantees no duplicate boarding.")}
                  </span>
                </div>
              </motion.div>

              {/* Right: Booking Summary & Passenger Details Panel */}
              <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-40px" }} transition={{ duration: 0.5, delay: 0.08, ease: [0.22, 1, 0.36, 1] }} className="glass-card rounded-2xl p-6 space-y-5">
                <h4 className="font-extrabold text-base text-brand-navy border-b border-slate-100 pb-3">
                  {t("seats.summary")}
                </h4>

                {/* Selected Seats Badge */}
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-500">
                    {t("seats.selectedSeats")}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedSeats.length === 0 ? (
                      <span className="text-xs text-rose-500 italic">
                        {t("seats.noSeats")}
                      </span>
                    ) : (
                      selectedSeats.map((s) => (
                        <motion.span
                          key={s}
                          initial={{ scale: 0.5, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={{ type: "spring", stiffness: 500, damping: 20 }}
                          className="bg-brand-navy text-white text-xs font-bold px-2.5 py-1 rounded-lg"
                        >
                          {L("Seat #")}{s}
                        </motion.span>
                      ))
                    )}
                  </div>
                </div>

                {/* Passenger Contact Input Form — signed-in users only; guests
                    see the preview banner above instead. */}
                {currentUser && (
                  <>
                <div className="space-y-3 pt-2">
                  {selectedTrip?.womenOnly && (
                    <div className="rounded-xl border border-pink-300 bg-pink-50 text-pink-800 text-xs font-bold px-3 py-2.5">
                      {L("Women-only ride — only female passengers can book this trip. Please select Female below.")}
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      {t("seats.name")}
                    </label>
                    <input
                      type="text"
                      value={passengerDetails.fullName}
                      onChange={(e) =>
                        setPassengerDetails((prev) => ({
                          ...prev,
                          fullName: e.target.value,
                        }))
                      }
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-brand-navy focus:outline-none focus:border-[#008CFF] focus:ring-2 focus:ring-[#008CFF]/30 transition-shadow"
                      placeholder={L("e.g. Ramesh Kumar")}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        {t("seats.phone")}
                      </label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel-national"
                        value={passengerDetails.phone}
                        onChange={(e) =>
                          setPassengerDetails((prev) => ({
                            ...prev,
                            phone: e.target.value,
                          }))
                        }
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-brand-navy focus:outline-none focus:border-[#008CFF] focus:ring-2 focus:ring-[#008CFF]/30 transition-shadow"
                        placeholder="+91 98390..."
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        {t("seats.email")}
                      </label>
                      <input
                        type="email"
                        value={passengerDetails.email}
                        onChange={(e) =>
                          setPassengerDetails((prev) => ({
                            ...prev,
                            email: e.target.value,
                          }))
                        }
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-brand-navy focus:outline-none focus:border-[#008CFF] focus:ring-2 focus:ring-[#008CFF]/30 transition-shadow"
                        placeholder={L("user@mail.com")}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      {L("Gender")}
                    </label>
                    <select
                      value={passengerDetails.gender}
                      onChange={(e) =>
                        setPassengerDetails((prev) => ({
                          ...prev,
                          gender: e.target.value,
                        }))
                      }
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-brand-navy focus:outline-none focus:border-[#008CFF]"
                    >
                      <option value="">{L("Select gender")}</option>
                      <option value="Female">{L("Female")}</option>
                      <option value="Male">{L("Male")}</option>
                      <option value="Other">{L("Other")}</option>
                    </select>
                  </div>
                </div>
                  </>
                )}

                {/* Medium car features: luggage, pickup pin, co-passengers */}
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      {L("Luggage")}
                    </label>
                    <select
                      value={luggageOption}
                      onChange={(e) => setLuggageOption(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-brand-navy focus:outline-none focus:border-[#008CFF]"
                    >
                      <option value="NONE">{L("No luggage")}</option>
                      <option value="SMALL_BAG">{L("Small bag")}</option>
                      <option value="LARGE_BAG">{L("Large bag")}</option>
                      <option value="EXTRA">{L("Extra luggage")}</option>
                    </select>
                    <p className="text-[11px] text-slate-400 mt-1">
                      {L("Sedan/CNG cars have limited boot space — the driver will know in advance.")}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-2">
                    <div className="font-bold text-slate-700">
                      <i className="fa-solid fa-location-dot text-[#008CFF] mr-1.5"></i>
                      {L("Pickup location pin (optional)")}
                    </div>
                    {pickupPin ? (
                      <p className="text-slate-600">
                        {L("Pin set:")} {pickupPin.lat.toFixed(5)},{" "}
                        {pickupPin.lng.toFixed(5)}{" "}
                        <a
                          href={`https://www.google.com/maps?q=${pickupPin.lat},${pickupPin.lng}`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-bold text-[#008CFF] hover:underline"
                        >
                          {L("View on map")}
                        </a>{" "}
                        <button
                          type="button"
                          onClick={() => setPickupPin(null)}
                          className="font-bold text-rose-600 hover:underline"
                        >
                          {L("Remove")}
                        </button>
                      </p>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (!navigator.geolocation) {
                            showToast(L("Location is not supported on this device."), "info");
                            return;
                          }
                          navigator.geolocation.getCurrentPosition(
                            (pos) =>
                              setPickupPin({
                                lat: pos.coords.latitude,
                                lng: pos.coords.longitude,
                              }),
                            () =>
                              showToast(
                                L("Could not get your location. Allow location permission, or board from the fixed stop."),
                                "info",
                              ),
                          );
                        }}
                        className="rounded-lg bg-white border border-[#008CFF] text-[#008CFF] font-bold px-3 py-2 hover:bg-[#EAF4FF]"
                      >
                        <i className="fa-solid fa-crosshairs mr-1.5"></i>
                        {L("Use my location")}
                      </button>
                    )}
                  </div>
                  {(() => {
                    const bookedCount = getOccupiedSeatsForSegment(
                      selectedTrip.id,
                      fromStop.sequence,
                      toStop.sequence,
                      bookings,
                      effectiveSeatLocks,
                      selectedTrip.blockedSeats || [],
                    ).length;
                    return (
                      <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600">
                        <span className="font-bold text-slate-700">
                          <i className="fa-solid fa-users text-[#008CFF] mr-1.5"></i>
                          {L("Co-passengers:")}{" "}
                        </span>
                        {bookedCount > 0
                          ? L("{0} seat(s) already booked on this segment. For privacy, co-passenger names are shared only after booking.", bookedCount)
                          : L("No other bookings on this segment yet — you could be the first passenger.")}
                      </div>
                    );
                  })()}
                </div>

                {/* Whole-car booking (13 Dec 2026): one tap takes every
                    seat of the vehicle. Only when all seats on this
                    segment are free and the vehicle has at most 12 seats
                    (the booking rules cap a booking at 12 seats). */}
                {(() => {
                  const capacity = selectedTrip.totalCapacity || 0;
                  const occupiedOnSegment = getOccupiedSeatsForSegment(
                    selectedTrip.id,
                    fromStop.sequence,
                    toStop.sequence,
                    bookings,
                    effectiveSeatLocks,
                    selectedTrip.blockedSeats || [],
                  );
                  const wholeCarAvailable =
                    capacity > 0 &&
                    capacity <= 12 &&
                    occupiedOnSegment.length === 0;
                  if (!wholeCarAvailable && !wholeCar) {
                    return capacity > 12 ? (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
                        {t("wholeCar.tooBig")}
                      </div>
                    ) : null;
                  }
                  return (
                    <div className="rounded-xl border border-[#008CFF]/30 bg-[#EAF4FF] p-4 space-y-2">
                      <div className="font-extrabold text-sm text-brand-navy flex items-center gap-2">
                        <i className="fa-solid fa-car-side text-brand-teal"></i>
                        <span>{t("wholeCar.title")}</span>
                      </div>
                      <p className="text-xs text-slate-600">
                        {t("wholeCar.desc").replace("{seats}", capacity)}
                      </p>
                      <button
                        type="button"
                        onClick={toggleWholeCar}
                        disabled={!currentUser}
                        className={`w-full py-2.5 px-4 rounded-xl font-bold text-xs transition-colors ${
                          wholeCar
                            ? "bg-white border border-[#008CFF] text-[#008CFF]"
                            : "bg-[#008CFF] hover:bg-[#0072E6] text-white"
                        } disabled:opacity-60`}
                      >
                        {wholeCar
                          ? t("wholeCar.back")
                          : t("wholeCar.select").replace(
                              "{fare}",
                              selectedTrip.farePerPassenger * capacity,
                            )}
                      </button>
                      {wholeCar && (
                        <p className="text-xs font-bold text-[#008CFF]">
                          {t("wholeCar.selected").replace(
                            "{seats}",
                            capacity,
                          )}
                        </p>
                      )}
                    </div>
                  );
                })()}

                {/* Accurate Fare Matrix Breakdown */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>
                      {t("seats.fare")} (
                      {selectedSeats.length} × ₹
                      {selectedTrip.farePerPassenger}):
                    </span>
                    <span className="font-bold">
                      ₹
                      {selectedTrip.farePerPassenger *
                        selectedSeats.length}
                    </span>
                  </div>
                  <div className="flex justify-between text-amber-700 font-semibold">
                    <span>{t("seats.advance")}</span>
                    <span>
                      ₹
                      {20 *
                        selectedSeats.length}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <span>{t("seats.balance")}</span>
                    <span>
                      ₹
                      {selectedTrip.farePerPassenger *
                        selectedSeats.length -
                        20 *
                          selectedSeats.length}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-slate-200 flex justify-between font-extrabold text-sm text-brand-navy">
                    <span>{t("seats.total")}</span>
                    <span>
                      ₹
                      {selectedTrip.farePerPassenger *
                        selectedSeats.length}
                    </span>
                  </div>
                </div>

                {/* Action Button — signed-in users lock seats; guests get a
                    sign-in button instead (preview mode). */}
                {!currentUser ? (
                  <button
                    onClick={() => openAuth("login")}
                    className="btn-sheen w-full py-3 px-4 rounded-xl font-bold text-sm shadow-md transition-colors flex items-center justify-center space-x-2 bg-brand-teal hover:bg-brand-tealDark text-white"
                  >
                    <i className="fa-solid fa-lock"></i>
                    <span>{L("Sign in to reserve seats")}</span>
                  </button>
                ) : (
                <motion.button
                  onClick={proceedToCheckout}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  transition={{ type: "spring", stiffness: 400, damping: 22 }}
                  disabled={
                    selectedSeats.length !== searchQuery.passengersCount ||
                    lockingSeats
                  }
                  className={`btn-sheen w-full py-3 px-4 rounded-xl font-bold text-sm shadow-md transition-colors flex items-center justify-center space-x-2 ${selectedSeats.length === searchQuery.passengersCount
                      ? "bg-brand-teal hover:bg-brand-tealDark text-white"
                      : "bg-slate-200 text-slate-400 cursor-not-allowed"}`}
                >
                  <i className="fa-solid fa-lock"></i>
                  <span>
                    {lockingSeats ? (
                      t("seats.locking")
                    ) : (
                      <>
                        {t("seats.lockBtn")} ₹{20 * selectedSeats.length}{" "}
                        {L("Advance")}
                      </>
                    )}
                  </span>
                </motion.button>
                )}

                {currentUser && (
                  <p className="text-xs text-center text-slate-400">
                    {t("seats.lockNote")}
                  </p>
                )}
              </motion.div>
            </div>
          </div>
        )}

        {/* =========================================================================
                VIEW 3: CHECKOUT & ₹20 ADVANCE PAYMENT GATEWAY
            ========================================================================== */}
        {currentView === "CHECKOUT" && selectedTrip && (
          <div className="max-w-2xl mx-auto space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-lg space-y-6">
              <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                <div>
                  <h3 className="text-xl font-extrabold text-brand-navy mt-1">
                    {t("checkout.title")}
                  </h3>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-400">
                    {payMode === "CASH"
                      ? t("checkout.amountBoarding")
                      : payMode === "UPI_MANUAL"
                        ? t("checkout.amountUpi")
                        : t("checkout.amount")}
                  </div>
                  <div className="text-2xl font-black text-brand-teal">
                    ₹{20 * selectedSeats.length}
                  </div>
                </div>
              </div>

              {/* Booking Summary Box */}
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500">{L("Trip & Vehicle:")}</span>
                  <span className="font-bold text-slate-800">
                    {selectedTrip.operatorName} ({selectedTrip.regNo})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{L("Route Segment:")}</span>
                  <span className="font-bold text-slate-800">
                    {fromStop.name.split("(")[0]} → {toStop.name.split("(")[0]}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{L("Selected Seats:")}</span>
                  <span className="font-bold text-brand-navy">
                    [{selectedSeats.join(", ")}] ({selectedSeats.length}{" "}
                    {L("passenger")}{selectedSeats.length > 1 ? "s" : ""})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{L("Lead Passenger:")}</span>
                  <span className="font-bold text-slate-800">
                    {passengerDetails.fullName} ({passengerDetails.phone})
                  </span>
                </div>
              </div>

              {/* Payment Method Selector — real modes, not display-only */}
              <div className="space-y-3">
                <label className="block text-xs font-bold text-slate-600 uppercase">
                  {t("checkout.method")}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    {
                      id: "RAZORPAY",
                      label: t("checkout.modeOnline"),
                      icon: "fa-solid fa-credit-card",
                      disabled: !isRazorpayConfigured(),
                      disabledNote: t("checkout.onlineUnavailable"),
                    },
                    {
                      id: "CASH",
                      label: t("checkout.modeCash"),
                      icon: "fa-solid fa-money-bill-wave",
                      disabled: false,
                      disabledNote: "",
                    },
                    {
                      id: "UPI_MANUAL",
                      label: t("checkout.modeUpi"),
                      icon: "fa-solid fa-mobile-screen",
                      disabled: !operatorUpiId,
                      disabledNote: t("checkout.upiMissing"),
                    },
                  ].map((method) => (
                    <button
                      key={method.id}
                      type="button"
                      disabled={method.disabled}
                      onClick={() => setPayMode(method.id)}
                      title={method.disabled ? method.disabledNote : ""}
                      className={`p-3 rounded-xl border text-xs font-bold flex flex-col items-center justify-center space-y-1 transition-all ${payMode === method.id
                          ? "border-brand-teal bg-teal-50/50 text-brand-teal shadow-sm"
                          : "border-slate-200 text-slate-600 hover:bg-slate-50"} ${method.disabled ? "opacity-50 cursor-not-allowed" : ""}`}
                    >
                      <i className={`${method.icon} text-base mb-1`}></i>
                      <span>{method.label}</span>
                    </button>
                  ))}
                </div>

                {payMode === "CASH" && (
                  <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-xs text-emerald-900">
                    {t("checkout.cashNote")}
                  </div>
                )}
                {payMode === "UPI_MANUAL" && operatorUpiId && (
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-3">
                    <p className="font-medium text-slate-600">
                      {t("checkout.upiNote")}
                    </p>
                    <UpiQr
                      upiString={upiPayString}
                      upiId={operatorUpiId}
                      size={180}
                      L={L}
                    />
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        {t("checkout.utrLabel")}
                      </label>
                      <input
                        value={utrInput}
                        onChange={(e) => setUtrInput(e.target.value)}
                        placeholder={t("checkout.utrPlaceholder")}
                        maxLength={64}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono focus:outline-none focus:border-[#008CFF] focus:ring-2 focus:ring-[#008CFF]/30 transition-shadow"
                      />
                      <button
                        type="button"
                        onClick={handleUpiBooking}
                        disabled={!utrInput.trim() || paymentSimState === "PROCESSING"}
                        className="mt-2 w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold py-3 px-4 rounded-xl shadow-md flex items-center justify-center space-x-2"
                      >
                        <i className="fa-solid fa-circle-check"></i>
                        <span>{L("Submit UTR & confirm booking")}</span>
                      </button>
                    </div>
                  </div>
                )}
                {payMode === "UPI_MANUAL" && !operatorUpiId && (
                  <p className="text-xs text-slate-500">
                    {t("checkout.upiMissing")}
                  </p>
                )}
              </div>

              {/* Payment note: Razorpay (test mode) or offline options */}
              <div
                className={`p-3 rounded-xl border text-xs flex items-start space-x-2 ${isRazorpayConfigured()
                    ? "bg-[#EAF4FF] border-[#BFE0FF] text-[#004A94]"
                    : "bg-slate-50 border-slate-200 text-slate-600"}`}
              >
                <i className="fa-solid fa-shield-halved mt-0.5"></i>
                <span>
                  {isRazorpayConfigured()
                    ? t("checkout.razorpayNote")
                    : t("checkout.offlineNote")}
                </span>
              </div>

              {/* Operational Policy Disclosures */}
              <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
                <p className="font-bold">
                  <i className="fa-solid fa-shield-halved mr-1"></i> {L("Operator Revenue Escrow Notice:")}
                </p>
                <p>
                  {L("The")} <strong>{L("₹20 advance")}</strong> {L("per seat is part of your total journey fare (not an app surcharge) and is credited directly to")} <strong>{selectedTrip.operatorName}</strong> {L("upon boarding validation. The balance of")}
                  <strong>
                    {" "}
                    ₹
                    {selectedTrip.farePerPassenger * selectedSeats.length -
                      20 * selectedSeats.length}
                  </strong>{" "}
                  {L("will be payable on board.")}
                </p>
              </div>

              {/* Simulated Actions: Success vs Failure */}
              <div className="space-y-3 pt-2">
                <button
                  onClick={
                    payMode === "CASH"
                      ? handleCashBooking
                      : payMode === "UPI_MANUAL"
                        ? handleUpiBooking
                        : handleRazorpayPayment
                  }
                  disabled={
                    selectedSeats.length === 0 ||
                    paymentSimState === "PROCESSING" ||
                    (payMode === "RAZORPAY" && !isRazorpayConfigured()) ||
                    (payMode === "UPI_MANUAL" &&
                      (!operatorUpiId || !utrInput.trim()))
                  }
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3.5 px-4 rounded-xl shadow-md transition-all flex items-center justify-center space-x-2"
                >
                  {paymentSimState === "PROCESSING" ? (
                    <>
                      <i className="fa-solid fa-circle-notch fa-spin"></i>
                      <span>
                        {t("checkout.processing")} ₹{20 * selectedSeats.length}...
                      </span>
                    </>
                  ) : (
                    <>
                      <i className="fa-solid fa-circle-check"></i>
                      <span>
                        {payMode === "CASH"
                          ? t("checkout.payCashBtn")
                          : payMode === "UPI_MANUAL"
                            ? t("checkout.payUpiBtn")
                            : t("checkout.payBtn")}
                      </span>
                    </>
                  )}
                </button>

                <div className="flex justify-end items-center text-xs pt-1">
                  <button
                    onClick={() => setCurrentView("SEATS")}
                    className="text-slate-500 hover:text-slate-700"
                  >
                    {t("checkout.cancel")}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

                {/* =========================================================================
                        VIEW 4: BOOKING CONFIRMATION & TICKET RECEIPT
                    ========================================================================== */}
                {currentView === "SUCCESS" && latestBooking && (
                  <div className="max-w-2xl mx-auto space-y-6">
                    <div
                      id="print-ticket"
                      className="bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden"
                    >
                      {/* Website name header */}
                      <div className="bg-brand-navy px-6 py-3 text-center">
                        <span className="text-white font-black text-lg tracking-wide">
                          ConfirmSeats
                        </span>
                      </div>

                      {/* Top Success Banner */}
                      <div
                        className={`${latestBooking.status === "PENDING_VERIFICATION"
                            ? "bg-amber-500"
                            : "bg-emerald-600"} text-white p-6 text-center space-y-2`}
                      >
                        <motion.div initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 18, delay: 0.3 }} className={`w-12 h-12 bg-white ${latestBooking.status === "PENDING_VERIFICATION" ? "text-amber-600" : "text-emerald-600"} rounded-full flex items-center justify-center mx-auto text-xl shadow-md`}>
                          <i className="fa-solid fa-check"></i>
                        </motion.div>
                        <h3 className="text-2xl font-black">
                          {latestBooking.status === "PENDING_VERIFICATION"
                            ? t("success.pendingTitle")
                            : t("success.title")}
                        </h3>
                        <p className="text-xs text-emerald-100">
                          {t("success.ref")}{" "}
                          <strong className="font-mono text-white text-sm">
                            {latestBooking.id}
                          </strong>
                        </p>
                        {latestBooking.status === "PENDING_VERIFICATION" && (
                          <p className="text-xs text-amber-100 break-words">
                            {t("success.pendingNote")} {t("bookings.payUpiUtr")}{" "}
                            {latestBooking.utr}
                          </p>
                        )}
                      </div>

                      <div className="p-6 sm:p-8 space-y-6">
                        {/* QR Code and Manifest Details */}
                        <div className="flex flex-col sm:flex-row items-center justify-between border-b border-slate-200 pb-6 gap-6">
                          <div className="space-y-1 text-center sm:text-left">
                            <span className="text-xs font-bold uppercase tracking-wider bg-teal-50 text-brand-teal px-2 py-0.5 rounded border border-teal-200">
                              {L("Authorized Expressway Manifest Entry")}
                            </span>
                            <h4 className="text-xl font-extrabold text-brand-navy">
                              {selectedTrip?.operatorName || L("Awadh Express")}
                            </h4>
                            <div className="text-xs text-slate-500 font-mono">
                              {L("Vehicle Reg:")} {selectedTrip?.regNo}
                            </div>
                          </div>

                          {/* Real QR ticket — encodes booking id, route, seats */}
                          <TicketQR booking={latestBooking} t={t} L={L} />
                        </div>

                        {/* Route Details Box */}
                        <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
                          <div>
                            <div className="text-slate-400 font-medium">
                              {t("success.boarding")}
                            </div>
                            <div className="font-bold text-slate-800 text-sm mt-0.5">
                              {
                                AUTHORIZED_STOPS.find(
                                  (s) => s.id === latestBooking.originId,
                                )?.name
                              }
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-400 font-medium">
                              {t("success.drop")}
                            </div>
                            <div className="font-bold text-slate-800 text-sm mt-0.5">
                              {
                                AUTHORIZED_STOPS.find(
                                  (s) => s.id === latestBooking.destinationId,
                                )?.name
                              }
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-400 font-medium">
                              {t("success.passenger")}
                            </div>
                            <div className="font-bold text-slate-800">
                              {latestBooking.passengerName}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-400 font-medium">
                              {t("success.seats")}
                            </div>
                            <div className="font-extrabold text-brand-teal text-base">
                              {(latestBooking.seats || []).join(", ")}
                            </div>
                          </div>
                          <div className="col-span-2">
                            <div className="text-slate-400 font-medium">
                              {t("ticket.dateTime")}
                            </div>
                            <div className="font-bold text-slate-800 text-sm mt-0.5">
                              {selectedTrip?.date} • {selectedTrip?.departureTime} →{" "}
                              {selectedTrip?.estimatedArrivalTime}
                            </div>
                          </div>
                        </div>

                        {/* Financial Accounting */}
                        <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-4 text-xs space-y-1.5">
                          <div className="flex justify-between font-medium text-amber-900">
                            <span>
                              {latestBooking.paymentMode === "CASH"
                                ? t("success.advanceDue")
                                : latestBooking.paymentMode === "UPI_MANUAL"
                                  ? t("success.advanceUpi")
                                  : t("success.advancePaid")}
                            </span>
                            <span className="font-bold text-emerald-700">
                              ₹{latestBooking.advancePaid}
                              {latestBooking.paymentMode === "RAZORPAY" &&
                                ` ${t("success.verified")}`}
                            </span>
                          </div>
                          <div className="flex justify-between font-bold text-brand-navy text-sm pt-1 border-t border-amber-200/60">
                            <span>{t("success.balanceDue")}</span>
                            <span className="text-amber-800">
                              ₹{latestBooking.balanceDue}
                            </span>
                          </div>
                          <p className="text-xs text-amber-800 mt-1 break-words">
                            {latestBooking.paymentMode === "CASH"
                              ? t("success.cashNote")
                              : latestBooking.paymentMode === "UPI_MANUAL"
                                ? `${t("bookings.payUpiUtr")} ${latestBooking.utr}`
                                : L("* Please tender exact cash or direct UPI to the driver upon boarding at the authorized toll hub.")}
                          </p>
                        </div>

                        {/* Actions — hidden in print, only the ticket prints */}
                        <div className="no-print flex flex-col sm:flex-row gap-3 pt-2">
                          <button
                            onClick={downloadTicketPdf}
                            disabled={downloadingTicket}
                            className="flex-1 bg-[#008CFF] hover:bg-[#0072E6] disabled:opacity-60 text-white font-bold py-2.5 px-4 rounded-xl text-xs flex items-center justify-center space-x-2"
                          >
                            <i className="fa-solid fa-download"></i>
                            <span>
                              {downloadingTicket
                                ? t("success.downloadingTicket")
                                : t("success.downloadTicket")}
                            </span>
                          </button>
                          <button
                            onClick={() => window.print()}
                            className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold py-2.5 px-4 rounded-xl text-xs flex items-center justify-center space-x-2"
                          >
                            <i className="fa-solid fa-print"></i>
                            <span>{t("success.print")}</span>
                          </button>

                          <button
                            onClick={() => {
                              if (!currentUser) openAuth("login");
                              else setCurrentView("MY_BOOKINGS");
                            }}
                            className="flex-1 bg-brand-navy hover:bg-brand-slate text-white font-bold py-2.5 px-4 rounded-xl text-xs flex items-center justify-center space-x-2"
                          >
                            <i className="fa-solid fa-ticket"></i>
                            <span>{t("success.viewBookings")}</span>
                          </button>

                          <button
                            onClick={() => {
                              setTrackTrip(selectedTrip);
                              setCurrentView("TRACK");
                            }}
                            className="flex-1 bg-[#008CFF] hover:bg-[#0072E6] text-white font-bold py-2.5 px-4 rounded-xl text-xs flex items-center justify-center space-x-2"
                          >
                            <i className="fa-solid fa-location-dot"></i>
                            <span>{t("success.trackBus")}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

        {/* =========================================================================
                VIEW: TRACK BUS (LIVE MAP — Leaflet + OpenStreetMap)
            ========================================================================== */}
        {currentView === "TRACK" && (
          <TrackBus
            trips={trips.filter((tr) => bookings.some((b) => isMyBooking(b) && b.tripId === tr.id && b.status !== "CANCELLED"))}
            preselectTrip={trackTrip || selectedTrip}
            onBack={() => setCurrentView("HOME")}
            t={t}
            L={L}
            boardingStopId={
              (bookings.find(
                (b) =>
                  b.passengerId === currentUser?.id &&
                  b.tripId === (trackTrip || selectedTrip)?.id &&
                  b.status === "CONFIRMED",
              ) || {}).originId || null
            }
          />
        )}

        {/* QR boarding scanner (Phase 5): operator manifest → Scan ticket. */}
        {publicOperator && (() => {
        const opTrips = trips.filter((t) => t.operatorId === publicOperator.operatorId);
        const opVehicles = vehicles.filter((v) => v.operatorId === publicOperator.operatorId);
        const ratings = tripRatings.filter((r) => opTrips.some((t) => t.id === r.tripId) && Number.isInteger(r.stars));
        const avg = ratings.length ? (ratings.reduce((a, r) => a + r.stars, 0) / ratings.length).toFixed(1) : null;
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" onClick={() => setPublicOperator(null)}>
            <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-xl font-extrabold text-brand-navy">{publicOperator.operatorName}</h3>
                  <p className="text-xs text-slate-500">{L("Verified operator on ConfirmSeats")}</p>
                </div>
                <button type="button" onClick={() => setPublicOperator(null)} className="text-slate-400 hover:text-slate-700 text-lg" aria-label={L("Close")}>✕</button>
              </div>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="bg-slate-50 border border-slate-200 rounded-xl py-3">
                  <div className="font-extrabold text-brand-navy">{avg ? `★ ${avg}` : L("New")}</div>
                  <div className="text-[11px] font-bold text-slate-500">{ratings.length} {L("ratings")}</div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl py-3">
                  <div className="font-extrabold text-brand-navy">{opVehicles.length}</div>
                  <div className="text-[11px] font-bold text-slate-500">{L("Vehicles")}</div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl py-3">
                  <div className="font-extrabold text-brand-navy">{opTrips.filter((t) => t.status === "COMPLETED").length}</div>
                  <div className="text-[11px] font-bold text-slate-500">{L("Trips done")}</div>
                </div>
              </div>
              {opVehicles.length > 0 && (
                <div className="text-sm text-slate-700 space-y-1">
                  <div className="font-bold text-slate-800">{L("Vehicles")}</div>
                  {opVehicles.map((v) => (
                    <div key={v.id} className="flex justify-between bg-slate-50 rounded-lg px-3 py-2 text-xs">
                      <span className="font-semibold">{v.model || v.category || "Car"}</span>
                      <span className="font-mono">{v.regNo}</span>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-xs text-slate-500">{L("Only ₹20 advance online, balance paid to the operator at boarding.")}</p>
            </div>
          </div>
        );
      })()}
      {showBoardingScanner && currentUser?.role === "OPERATOR" && (
          <BoardingScanner
            trips={trips.filter((tr) => tr.operatorId === currentUser.id)}
            bookings={bookings.filter((b) => b.operatorId === currentUser.id)}
            operatorId={currentUser.id}
            currentUser={currentUser}
            onCheckedIn={handleCheckedIn}
            onClose={() => setShowBoardingScanner(false)}
            L={L}
          />
        )}

        {/* SOS / EMERGENCY HELP VIEW */}
        {currentView === "SOS" && (
          <section className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
            <div className="rounded-2xl bg-rose-700 text-white p-6 sm:p-8 shadow-lg">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center text-2xl">
                  <i className="fa-solid fa-triangle-exclamation"></i>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-widest text-rose-100 font-bold">
                    {L("ConfirmSeats Emergency Help")}
                  </p>
                  <h1 className="text-2xl sm:text-3xl font-black">
                    {L("Need urgent help?")}
                  </h1>
                </div>
              </div>
              <p className="text-sm text-rose-50 mt-3">
                {L("If you are in immediate danger, do not wait for this website. Call India's emergency number now.")}
              </p>
              <a
                href="tel:112"
                className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl bg-white text-rose-700 px-6 py-3 font-black shadow"
              >
                <i className="fa-solid fa-phone"></i> {L("Call 112 — Emergency")}
              </a>
            </div>
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
              <strong>{L("Important:")}</strong> {L("Sending this form does not call emergency services or guarantee that an admin will see it immediately. For immediate danger, call 112 and move to a safe, public place if possible.")}
            </div>
            <form
              onSubmit={handleSosSubmit}
              className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4"
            >
              <div>
                <h2 className="text-lg font-extrabold text-brand-navy">
                  {L("Report a safety incident")}
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  {L("Your report is saved securely and shown to the ConfirmSeats admin team.")}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="text-sm font-bold text-slate-700">
                  {L("Incident type")}
                  <select
                    value={sosForm.type}
                    onChange={(e) =>
                      setSosForm((p) => ({ ...p, type: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal"
                  >
                    <option value="Safety concern">{L("Safety concern")}</option>
                    <option value="Medical emergency">{L("Medical emergency")}</option>
                    <option value="Vehicle breakdown">{L("Vehicle breakdown")}</option>
                    <option value="Harassment / threat">{L("Harassment / threat")}</option>
                    <option value="Accident">{L("Accident")}</option>
                    <option value="Operator or passenger misconduct">{L("Operator or passenger misconduct")}</option>
                    <option value="Other">{L("Other")}</option>
                  </select>
                </label>
                <label className="text-sm font-bold text-slate-700">
                  {L("Trip / booking ID (optional)")}
                  <input
                    value={sosForm.tripId}
                    onChange={(e) =>
                      setSosForm((p) => ({ ...p, tripId: e.target.value }))
                    }
                    maxLength={80}
                    placeholder={L("e.g. CS-BKG-1234")}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal"
                  />
                </label>
              </div>
              <label className="block text-sm font-bold text-slate-700">
                {L("Location or nearby landmark (optional)")}
                <div className="flex flex-col sm:flex-row gap-2 mt-1">
                  <input
                    value={sosForm.location}
                    onChange={(e) =>
                      setSosForm((p) => ({ ...p, location: e.target.value }))
                    }
                    maxLength={180}
                    placeholder={L("Enter a landmark or coordinates")}
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-3 font-normal"
                  />
                  <button
                    type="button"
                    onClick={captureSosLocation}
                    className="rounded-xl border border-slate-300 px-4 py-3 font-bold hover:bg-slate-50"
                  >
                    <i className="fa-solid fa-location-crosshairs mr-2"></i>{L("Use my location")}
                  </button>
                </div>
              </label>
              <label className="block text-sm font-bold text-slate-700">
                {L("What happened?")}
                <textarea
                  required
                  minLength={8}
                  maxLength={1500}
                  rows={4}
                  value={sosForm.description}
                  onChange={(e) =>
                    setSosForm((p) => ({ ...p, description: e.target.value }))
                  }
                  placeholder={L("Describe the issue and what help is needed. Do not include passwords or OTPs.")}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal resize-y"
                />
              </label>
              <button
                type="submit"
                className="w-full rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold py-3"
              >
                <i className="fa-solid fa-bell mr-2"></i>{L("Send SOS report to admin")}
              </button>
            </form>
            {/* Persistent submit feedback (11 Dec 2026): stays visible in
                the SOS view until the next submit — the toast alone vanishes
                after 4 seconds. */}
            {sosStatus && (
              <div
                className={`rounded-xl border p-4 text-sm ${sosStatus.type === "success"
                    ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                    : "border-rose-300 bg-rose-50 text-rose-900"}`}
              >
                <i
                  className={`mr-2 ${sosStatus.type === "success"
                      ? "fa-solid fa-circle-check text-emerald-700"
                      : "fa-solid fa-circle-exclamation text-rose-700"}`}
                ></i>
                {sosStatus.text}
              </div>
            )}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h2 className="font-extrabold text-brand-navy">{L("My SOS reports")}</h2>
              {!currentUser ? (
                <div>
                  <p className="text-sm text-slate-500">
                    {L("Sign in to view your reports.")}
                  </p>
                  <button
                    onClick={() => openAuth("login")}
                    className="mt-3 rounded-xl bg-brand-teal hover:bg-brand-tealDark text-white font-bold px-4 py-2.5 text-sm"
                  >
                    {L("Sign in to view your reports")}
                  </button>
                </div>
              ) : (
              sosIncidents.filter((item) => item.userId === currentUser.id)
                .length === 0 ? (
                <p className="text-sm text-slate-500">
                  {L("No SOS reports submitted yet.")}
                </p>
              ) : (
                sosIncidents
                  .filter((item) => item.userId === currentUser.id)
                  .map((item) => (
                    <article
                      key={item.id}
                      className="border border-slate-200 rounded-xl p-4"
                    >
                      <div className="flex flex-wrap justify-between gap-2">
                        <strong>
                          {item.id} · {L(item.type)}
                        </strong>
                        <span className="text-xs font-bold">
                          {item.status.replace("_", " ")}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        {new Date(item.createdAt).toLocaleString(language === "HI" ? "hi-IN" : "en-IN")}{" "}
                        {item.tripId ? L("· Trip: {0}", item.tripId) : ""}
                      </p>
                      <p className="text-sm mt-2 whitespace-pre-wrap">
                        {item.description}
                      </p>
                      {item.location && (
                        <p className="text-xs text-slate-600 mt-1">
                          {L("Location:")} {item.location}
                        </p>
                      )}
                    </article>
                  ))
              )
              )}
            </div>
            <p className="text-xs text-slate-500">
              {L("SOS reports are saved to the cloud and the admin is alerted immediately with a banner and sound. In a real emergency, call 112 first.")}
            </p>
          </section>
        )}

        {/* PROFILE VIEW */}
        {currentView === "SUPPORT" && (
          <section className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
            <div className="bg-slate-900 text-white rounded-2xl p-6 sm:p-8">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-teal-400/15 text-teal-300 flex items-center justify-center text-xl">
                  <i className="fa-solid fa-headset"></i>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-widest text-teal-300 font-bold">
                    {L("ConfirmSeats Support Center")}
                  </p>
                  <h1 className="text-2xl sm:text-3xl font-black">
                    {L("How can we help?")}
                  </h1>
                </div>
              </div>
              <p className="text-sm text-slate-300 mt-3">
                {L("Tell us what went wrong. The admin can review your request and reply here.")}
              </p>
            </div>
            <SupportLiveChat currentUser={currentUser} language={language} L={L} showToast={showToast} />
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
              <form
                onSubmit={handleSupportSubmit}
                className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm"
              >
                <h2 className="font-extrabold text-brand-navy text-lg">
                  {L("Create a support request")}
                </h2>
                {!currentUser && (
                  <>
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-1">
                        {L("Your name")}
                      </label>
                      <input
                        value={supportForm.guestName}
                        onChange={(e) => setSupportForm((p) => ({ ...p, guestName: e.target.value }))}
                        maxLength={80}
                        required
                        placeholder={L("Full name")}
                        className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-1">
                        {L("Phone number")}
                      </label>
                      <input
                        value={supportForm.guestPhone}
                        onChange={(e) => setSupportForm((p) => ({ ...p, guestPhone: e.target.value }))}
                        maxLength={15}
                        required
                        inputMode="tel"
                        placeholder={L("10-digit mobile number")}
                        className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"
                      />
                    </div>
                  </>
                )}
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">
                    {L("Problem type")}
                  </label>
                  <select
                    value={supportForm.category}
                    onChange={(e) =>
                      setSupportForm((p) => ({
                        ...p,
                        category: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"
                  >
                    <option value="Booking problem">{L("Booking problem")}</option>
                    <option value="Payment problem">{L("Payment problem")}</option>
                    <option value="Login / account">{L("Login / account")}</option>
                    <option value="Operator verification">{L("Operator verification")}</option>
                    <option value="Vehicle or trip publishing">{L("Vehicle or trip publishing")}</option>
                    <option value="Trip / passenger issue">{L("Trip / passenger issue")}</option>
                    <option value="Refund request">{L("Refund request")}</option>
                    <option value="Other">{L("Other")}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">
                    {L("Priority")}
                  </label>
                  <select
                    value={supportForm.priority}
                    onChange={(e) =>
                      setSupportForm((p) => ({
                        ...p,
                        priority: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"
                  >
                    <option value="Normal">{L("Normal")}</option>
                    <option value="High">{L("High")}</option>
                    <option value="Urgent">{L("Urgent")}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">
                    {L("Subject")}
                  </label>
                  <input
                    value={supportForm.subject}
                    onChange={(e) =>
                      setSupportForm((p) => ({ ...p, subject: e.target.value }))
                    }
                    maxLength={120}
                    required
                    placeholder={L("Briefly describe the issue")}
                    className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">
                    {L("Booking / Trip ID (optional)")}
                  </label>
                  <input
                    value={supportForm.bookingId}
                    onChange={(e) =>
                      setSupportForm((p) => ({
                        ...p,
                        bookingId: e.target.value,
                      }))
                    }
                    maxLength={80}
                    placeholder={L("e.g. CS-BKG-1234")}
                    className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">
                    {L("Describe the problem")}
                  </label>
                  <textarea
                    value={supportForm.description}
                    onChange={(e) =>
                      setSupportForm((p) => ({
                        ...p,
                        description: e.target.value,
                      }))
                    }
                    required
                    minLength={10}
                    maxLength={2000}
                    rows={5}
                    placeholder={L("Include what happened and what you expected.")}
                    className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm resize-y"
                  />
                </div>
                {/* Honeypot: hidden from humans, bots fill every field. */}
                <input
                  type="text"
                  name="website"
                  value={supportHoneypot}
                  onChange={(e) => setSupportHoneypot(e.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  className="hidden"
                />
                <button
                  type="submit"
                  className="w-full rounded-xl bg-brand-teal hover:bg-brand-tealDark text-white font-extrabold py-3"
                >
                  <i className="fa-solid fa-paper-plane mr-2"></i>{L("Submit request")}
                </button>
                <p className="text-xs text-slate-500">
                  {L("Do not include passwords, OTPs, full Aadhaar numbers or payment card details.")}
                </p>
              </form>
              <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-extrabold text-brand-navy text-lg">
                    {L("My support requests")}
                  </h2>
                  <span className="text-xs text-slate-500">
                    {
                      supportTickets.filter((t) => t.userId === (currentUser?.id || "guest"))
                        .length
                    }{" "}
                    {L("total")}
                  </span>
                </div>
                {supportTickets.filter((t) => t.userId === (currentUser?.id || "guest"))
                  .length === 0 ? (
                  <div className="text-center py-10 text-slate-500">
                    <i className="fa-regular fa-message text-3xl mb-3"></i>
                    <p className="font-bold">{L("No support requests yet")}</p>
                    <p className="text-sm mt-1">
                      {L("Your submitted requests and admin replies will appear here.")}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {supportTickets
                      .filter((t) => t.userId === (currentUser?.id || "guest"))
                      .map((t) => (
                        <article
                          key={t.id}
                          className="border border-slate-200 rounded-xl p-4 space-y-2"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <p className="font-extrabold text-slate-800">
                                {t.subject}
                              </p>
                              <p className="text-xs text-slate-500">
                                {t.id} ·{" "}
                                {new Date(t.createdAt).toLocaleString(language === "HI" ? "hi-IN" : "en-IN")}
                              </p>
                            </div>
                            <span
                              className={`text-xs font-extrabold rounded-full px-2.5 py-1 ${t.status === "RESOLVED" ? "bg-emerald-100 text-emerald-800" : t.status === "IN_PROGRESS" ? "bg-blue-100 text-blue-800" : "bg-amber-100 text-amber-800"}`}
                            >
                              {t.status.replace("_", " ")}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">
                            {L(t.category)} · {L("{0} priority", L(t.priority))}
                          </p>
                          <p className="text-sm text-slate-700 whitespace-pre-wrap">
                            {t.description}
                          </p>
                          {t.adminReply && (
                            <div className="bg-teal-50 border border-teal-100 rounded-lg p-3">
                              <p className="text-xs font-extrabold text-teal-800 mb-1">
                                {L("Admin response")}
                              </p>
                              <p className="text-sm text-teal-900 whitespace-pre-wrap">
                                {t.adminReply}
                              </p>
                            </div>
                          )}
                        </article>
                      ))}
                  </div>
                )}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              {L("Support tickets are saved securely in the cloud — the admin team can review them from any device.")}
            </div>
          </section>
        )}

        {currentView === "PROFILE" && currentUser && (
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="rounded-3xl bg-[#008CFF] text-white p-6 sm:p-8 shadow-lg">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="relative w-20 h-20 shrink-0 group">
                    <div className="w-20 h-20 rounded-2xl overflow-hidden bg-white/15 border border-white/25 flex items-center justify-center text-3xl font-black">
                      {profilePhoto || currentUser.profilePhoto ? (
                        <img
                          src={profilePhoto || currentUser.profilePhoto}
                          alt={L("Profile photo")}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <i className="fa-solid fa-user"></i>
                      )}
                    </div>
                    <label
                      htmlFor="confirmseat-profile-photo"
                      title={L("Upload profile photo")}
                      className="absolute -bottom-2 -right-2 w-8 h-8 rounded-full bg-brand-teal hover:bg-brand-tealDark border-2 border-white text-white flex items-center justify-center cursor-pointer shadow"
                    >
                      <i className="fa-solid fa-camera text-xs"></i>
                    </label>
                    <input
                      id="confirmseat-profile-photo"
                      type="file"
                      accept="image/*"
                      onChange={handleProfilePhotoChange}
                      className="hidden"
                      aria-label={L("Upload profile photo")}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs uppercase tracking-widest text-teal-200 font-bold">
                      {L("Your account")}
                    </p>
                    <h1 className="text-2xl sm:text-3xl font-extrabold break-words">
                      {currentUser.fullName || L("ConfirmSeats User")}
                    </h1>
                    <p className="text-sm text-slate-200 break-all">
                      {currentUser.email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowProfileSettings((v) => !v)}
                  aria-label={
                    showProfileSettings ? L("Close settings") : L("Open settings")
                  }
                  title={showProfileSettings ? L("Close settings") : L("Settings")}
                  className="w-11 h-11 shrink-0 rounded-xl border border-white/30 bg-white/10 hover:bg-white/20 flex items-center justify-center text-xl transition"
                >
                  <i
                    className={`fa-solid ${showProfileSettings ? "fa-xmark" : "fa-gear"}`}
                  ></i>
                </button>
              </div>
            </div>
            {showProfileSettings && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-7 shadow-sm space-y-5">
                <div>
                  <h2 className="text-lg font-extrabold flex items-center gap-2">
                    <i className="fa-solid fa-gear text-brand-teal"></i>{" "}
                    {L("Settings")}
                  </h2>
                  <p className="text-sm text-slate-500">
                    {L("Manage your account preferences.")}
                  </p>
                </div>
                <div className="divide-y divide-slate-100">
                  <label className="flex items-center justify-between gap-4 py-4 cursor-pointer">
                    <span>
                      <span className="block font-bold text-slate-800">
                        {L("Booking updates")}
                      </span>
                      <span className="block text-xs text-slate-500 mt-1">
                        {L("Preference for booking-related updates.")}
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={settingsPrefs.bookingUpdates}
                      onChange={(e) =>
                        updateSettingsPref("bookingUpdates", e.target.checked)
                      }
                      className="w-5 h-5 accent-teal-600 shrink-0"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-4 py-4 cursor-pointer">
                    <span>
                      <span className="block font-bold text-slate-800">
                        {L("Product announcements")}
                      </span>
                      <span className="block text-xs text-slate-500 mt-1">
                        {L("Preference for new features and announcements.")}
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={settingsPrefs.productAnnouncements}
                      onChange={(e) =>
                        updateSettingsPref(
                          "productAnnouncements",
                          e.target.checked,
                        )
                      }
                      className="w-5 h-5 accent-teal-600 shrink-0"
                    />
                  </label>
                </div>
                <div className="border-t border-slate-100 pt-4">
                  <h3 className="font-bold text-slate-800">
                    {L("Account & security")}
                  </h3>
                  <p className="text-sm text-slate-500 mt-1">
                    {L("Reset the password for")} {currentUser.email}.
                  </p>
                  <button
                    type="button"
                    disabled={settingsResetBusy}
                    onClick={sendPasswordResetFromProfile}
                    className="mt-3 rounded-xl border border-slate-300 px-4 py-2.5 font-bold hover:bg-slate-50 disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <i
                      className={`fa-solid ${settingsResetBusy ? "fa-spinner fa-spin" : "fa-key"} mr-2`}
                    ></i>
                    {settingsResetBusy
                      ? L("Sending email…")
                      : L("Send password reset email")}
                  </button>
                </div>
                {currentUser?.role === "OPERATOR" && (
                  <div className="border-t border-slate-100 pt-4">
                    <h3 className="font-bold text-slate-800">
                      {t("operator.upiIdTitle")}
                    </h3>
                    <p className="text-sm text-slate-500 mt-1">
                      {t("operator.upiIdHint")}
                    </p>
                    {(
                      <div className="flex flex-col sm:flex-row gap-2 mt-3">
                        <input
                          value={upiIdInput}
                          onChange={(e) => setUpiIdInput(e.target.value)}
                          placeholder={t("operator.upiIdPlaceholder")}
                          inputMode="text"
                          autoComplete="off"
                          className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 font-mono focus:outline-none focus:border-[#008CFF] focus:ring-2 focus:ring-[#008CFF]/30 transition-shadow"
                        />
                        <button
                          type="button"
                          disabled={upiIdSaving}
                          onClick={handleSaveUpiId}
                          className="rounded-xl bg-brand-teal hover:bg-brand-tealDark disabled:opacity-60 text-white font-extrabold px-5 py-2.5"
                        >
                          {t("operator.upiIdSave")}
                        </button>
                      </div>
                    )}
                  </div>
                )}
                <p className="text-xs text-slate-400">
                  {L("Preferences are saved in this browser. These switches do not send notifications yet.")}
                </p>
              </div>
            )}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-7 shadow-sm space-y-5">
              <div>
                <h2 className="text-lg font-extrabold">{L("Personal information")}</h2>
                <p className="text-sm text-slate-500">
                  {L("Update the details used for your bookings.")}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1.5">
                    {L("Full name")}
                  </label>
                  <input
                    value={profileForm.fullName}
                    onChange={(e) =>
                      setProfileForm((p) => ({
                        ...p,
                        fullName: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 focus:outline-none focus:border-[#008CFF] focus:ring-2 focus:ring-[#008CFF]/30 transition-shadow"
                    autoComplete="name"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1.5">
                    {L("Phone number")}
                  </label>
                  <input
                    type="tel"
                    value={normalizeIndianMobile(profileForm.phone)}
                    onChange={(e) =>
                      setProfileForm((p) => ({
                        ...p,
                        phone: normalizeIndianMobile(e.target.value),
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 focus:outline-none focus:border-[#008CFF] focus:ring-2 focus:ring-[#008CFF]/30 transition-shadow"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    placeholder={L("Enter phone number")}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-bold text-slate-700 mb-1.5">
                    {L("Email address")}
                  </label>
                  <input
                    value={currentUser.email || ""}
                    readOnly
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 text-slate-500 px-4 py-3"
                  />
                  <p className="text-xs text-slate-400 mt-1">
                    {L("Email is managed by your sign-in account.")}
                  </p>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  onClick={saveProfile}
                  className="rounded-xl bg-brand-teal hover:bg-brand-tealDark text-white font-extrabold px-5 py-3"
                >
                  <i className="fa-solid fa-floppy-disk mr-2"></i>{L("Save changes")}
                </button>
                {!isOperatorAccount && (
                  <button
                    onClick={() => setCurrentView("MY_BOOKINGS")}
                    className="rounded-xl border border-slate-300 hover:bg-slate-50 font-bold px-5 py-3"
                  >
                    {L("My bookings")}
                  </button>
                )}
                <button
                  onClick={handleLogout}
                  className="rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 font-bold px-5 py-3"
                >
                  {L("Log out")}
                </button>
              </div>
              <div className="border-t border-slate-100 pt-4 space-y-3">
                {auth.currentUser?.phoneNumber ? (
                  <p className="text-sm text-slate-500"><i className="fa-solid fa-circle-check text-teal-600 mr-1.5"></i>{normalizeIndianMobile(auth.currentUser.phoneNumber)} {L("is linked to this account.")}</p>
                ) : linkPhoneOpen ? (
                  <PhoneLogin linkMode L={L} initialPhone={normalizeIndianMobile(currentUser.phone || "")} onSuccess={() => { setLinkPhoneOpen(false); showToast(L("Phone number linked. Phone OTP sign-in will now open this account."), "success"); }} />
                ) : (
                  <button type="button" onClick={() => setLinkPhoneOpen(true)} className="rounded-xl border border-slate-300 px-4 py-2.5 font-bold hover:bg-slate-50"><i className="fa-solid fa-phone mr-2"></i>{L("Link phone number")}</button>
                )}
                {deleteAccountConfirm ? (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={deleteAccountBusy} onClick={handleDeleteAccount} className="rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white px-4 py-2.5 font-bold">{deleteAccountBusy ? L("Deleting…") : L("Yes, delete my account")}</button>
                    <button type="button" onClick={() => setDeleteAccountConfirm(false)} className="rounded-xl border border-slate-300 px-4 py-2.5 font-bold hover:bg-slate-50">{L("Cancel")}</button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setDeleteAccountConfirm(true)} className="block rounded-xl border border-rose-300 text-rose-600 px-4 py-2.5 font-bold hover:bg-rose-50"><i className="fa-solid fa-trash mr-2"></i>{L("Delete my account")}</button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
                VIEW 5: PASSENGER "MY BOOKINGS" VIEW & CANCELLATION
            ========================================================================== */}
        {currentView === "MY_BOOKINGS" && currentUser && (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <div>
                <h2 className="text-xl font-extrabold text-brand-navy">
                  {t("bookings.title")}
                </h2>
                <p className="text-xs text-slate-500">
                  {t("bookings.sub")}
                </p>
              </div>
              <button
                onClick={() => setCurrentView("HOME")}
                className="bg-brand-teal text-white px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-brand-tealDark"
              >
                {t("bookings.bookAnother")}
              </button>
            </div>

            {(() => { const catOf = (b) => { const tr = trips.find((t) => t.id === b.tripId); if (tr?.status === "IN_PROGRESS") return "ACTIVE"; const past = !tr || ["COMPLETED", "CANCELLED", "EXPIRED", "AWAITING_COMPLETION"].includes(tr.status) || b.status === "CANCELLED" || (tr.date && new Date(tr.date + "T23:59:59") < new Date()); return past ? "PAST" : "UPCOMING"; }; const mine = bookings.filter(isMyBooking); return (<div className="flex gap-2 flex-wrap">{[["ACTIVE", L("Active")], ["UPCOMING", L("Upcoming")], ["PAST", L("Past")]].map(([key, label]) => (<button key={key} type="button" onClick={() => setBookingTab(key)} className={`px-4 py-2 rounded-full text-sm font-bold ${bookingTab === key ? "bg-[#008CFF] text-white" : "bg-white border border-slate-300 text-slate-700"}`}>{label} ({mine.filter((b) => catOf(b) === key).length})</button>))}</div>); })()}
            {bookings.filter(isMyBooking).length === 0 ? (
              <div className="bg-white rounded-2xl p-8 text-center border border-slate-200">
                <p className="text-slate-500 text-sm">
                  {t("bookings.none")} {currentUser.email}.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {bookings
                  .filter(isMyBooking)
                  .filter((b) => { const tr = trips.find((t) => t.id === b.tripId); const cat = tr?.status === "IN_PROGRESS" ? "ACTIVE" : (!tr || ["COMPLETED", "CANCELLED", "EXPIRED", "AWAITING_COMPLETION"].includes(tr.status) || b.status === "CANCELLED" || (tr.date && new Date(tr.date + "T23:59:59") < new Date())) ? "PAST" : "UPCOMING"; return cat === bookingTab; })
                  .map((bkg) => {
                    const orig = AUTHORIZED_STOPS.find(
                      (s) => s.id === bkg.originId,
                    );
                    const dest = AUTHORIZED_STOPS.find(
                      (s) => s.id === bkg.destinationId,
                    );
                    const trip = trips.find((t) => t.id === bkg.tripId);
                    const vehicle = vehicles.find(
                      (v) => v.id === trip?.vehicleId,
                    );
                    // The trip was cancelled by the operator, but the
                    // booking record may still say CONFIRMED until the
                    // reconciliation (function or client effect) lands —
                    // the card shows the trip's truth, not the stale row.
                    const tripCancelled = trip?.status === "CANCELLED";
                    // No Cancel/Reschedule once the trip has started,
                    // finished, or its departure time has passed (P0 fix).
                    const tripDeparted =
                      trip?.status === "IN_PROGRESS" ||
                      trip?.status === "COMPLETED" ||
                      (!!trip?.date &&
                        !!trip?.departureTime &&
                        new Date(`${trip.date}T${trip.departureTime}`) <= new Date());
                    const displayStatus =
                      tripCancelled && bkg.status === "CONFIRMED"
                        ? "TRIP_CANCELLED"
                        : bkg.status;

                    return (
                      <div
                        key={bkg.id}
                        className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4"
                      >
                        <div className="flex flex-col sm:flex-row justify-between sm:items-center pb-3 border-b border-slate-100 gap-2">
                          <div className="flex items-center space-x-3">
                            <span className="font-mono text-xs font-bold bg-slate-100 px-2.5 py-1 rounded">
                              {bkg.id}
                            </span>
                            <span
                              className={`text-xs font-bold px-2 py-0.5 rounded uppercase ${displayStatus === "CONFIRMED"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : displayStatus === "PENDING_VERIFICATION"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-rose-100 text-rose-800"}`}
                            >
                              {displayStatus === "PENDING_VERIFICATION"
                                ? L("Payment Pending")
                                : displayStatus === "TRIP_CANCELLED"
                                  ? L("Trip cancelled")
                                  : displayStatus}
                            </span>
                            {(bkg.seats || []).length ===
                              (vehicle?.approvedCapacity || 0) &&
                              (vehicle?.approvedCapacity || 0) > 1 && (
                                <span className="text-xs font-bold px-2 py-0.5 rounded bg-sky-100 text-sky-800">
                                  {t("wholeCar.badge")}
                                </span>
                              )}
                          </div>
                          <div className="text-xs text-slate-400">
                            {L("Booked on:")}{" "}{bkg.bookingTime}
                          </div>
                        </div>

                        {/* Trip-status banner + driver & car card
                            (13 Dec 2026): delay, cancellation, time/fare
                            changes and operator messages show here the
                            moment the operator saves them. */}
                        {bkg.status !== "CANCELLED" && !["COMPLETED", "EXPIRED", "AWAITING_COMPLETION"].includes(trip?.status) && !(trip?.date && new Date(trip.date + "T23:59:59") < new Date()) && <TripStatusBanner trip={trip} booking={bkg} t={t} />}
                        {(() => {
                          const dep = trip?.date && trip?.departureTime ? new Date(trip.date + "T" + trip.departureTime) : null;
                          const mins = dep ? Math.round((dep - new Date()) / 60000) : null;
                          const rated = tripRatings.some((r) => r.bookingId === bkg.id);
                          return (
                            <div className="flex flex-wrap gap-2 items-center text-xs">
                              {bkg.status !== "CANCELLED" && mins !== null && mins > 0 && (
                                <span className="font-bold bg-sky-100 text-sky-800 px-2.5 py-1 rounded-full">{L("Bus in {0}", mins >= 1440 ? Math.floor(mins / 1440) + "d " + Math.floor((mins % 1440) / 60) + "h" : mins >= 60 ? Math.floor(mins / 60) + "h " + (mins % 60) + "m" : mins + "m")}</span>
                              )}
                              {bkg.status === "CANCELLED" && (
                                <span className="font-bold bg-rose-100 text-rose-800 px-2.5 py-1 rounded-full">{L("Refund: ₹{0} to original payment mode", Number(bkg.refundAmount || 0))}</span>
                              )}
                              <button type="button" className="font-bold border border-slate-300 px-2.5 py-1 rounded-full" onClick={() => { setSearchQuery((q) => ({ ...q, fromStopId: bkg.originId, toStopId: bkg.destinationId })); setCurrentView("HOME"); }}>{L("Book again")}</button>
                              <button type="button" className="font-bold border border-slate-300 px-2.5 py-1 rounded-full" onClick={async () => {
                                const c = document.createElement("canvas"); c.width = 840; c.height = 1180;
                                const x = c.getContext("2d");
                                const grad = x.createLinearGradient(0, 0, 840, 1180); grad.addColorStop(0, "#0F172A"); grad.addColorStop(1, "#123a6d");
                                x.fillStyle = grad; x.fillRect(0, 0, 840, 1180);
                                x.fillStyle = "#fff"; x.font = "900 52px system-ui"; x.fillText("ConfirmSeat", 48, 84);
                                x.font = "24px system-ui"; x.globalAlpha = 0.85; x.fillText("Your Journey. Your Seat. Confirmed.", 48, 122); x.globalAlpha = 1;
                                x.fillStyle = "#F59E0B"; x.beginPath(); x.roundRect(590, 44, 202, 48, 24); x.fill();
                                x.fillStyle = "#111"; x.font = "800 24px system-ui"; x.textAlign = "center"; x.fillText(bkg.status, 691, 77); x.textAlign = "left";
                                x.fillStyle = "#065f46"; x.beginPath(); x.roundRect(36, 150, 768, 56, 16); x.fill();
                                x.fillStyle = "#fff"; x.font = "700 26px system-ui"; x.fillText((trip?.delayMinutes ? "Delayed by " + trip.delayMinutes + " min" : "Bus on time") + " · Live status: app dekhein", 60, 187);
                                x.fillStyle = "#fff"; x.beginPath(); x.roundRect(36, 230, 768, 820, 28); x.fill();
                                x.fillStyle = "#0F172A"; x.font = "900 72px system-ui"; x.fillText(bkg.originId, 70, 340); x.textAlign = "right"; x.fillText(bkg.destinationId, 770, 340); x.textAlign = "center"; x.font = "44px system-ui"; x.fillText("🚌", 420, 335); x.textAlign = "left";
                                x.fillStyle = "#64748b"; x.font = "28px system-ui"; x.fillText(orig?.name || "", 70, 382); x.textAlign = "right"; x.fillText(dest?.name || "", 770, 382); x.textAlign = "left";
                                x.fillStyle = "#008CFF"; x.font = "800 34px system-ui"; x.fillText(trip?.departureTime || "", 70, 428); x.textAlign = "right"; x.fillText(trip?.estimatedArrivalTime || "", 770, 428); x.textAlign = "left";
                                x.fillStyle = "#0F172A"; x.font = "28px system-ui";
                                x.fillText("Date: " + (trip?.date || ""), 70, 510);
                                x.fillText("Seat: " + (bkg.seats || []).join(", "), 70, 562);
                                x.fillText("Bus No.: " + (vehicle?.registrationNumber || vehicle?.regNo || ""), 70, 614);
                                x.fillText("Total fare: ₹" + (bkg.totalFare || 0), 70, 690);
                                x.fillStyle = "#059669"; x.fillText("Advance paid: − ₹" + (bkg.advancePaid || 0), 70, 742);
                                x.fillStyle = "#008CFF"; x.font = "800 32px system-ui"; x.fillText("Pay at boarding: ₹" + (bkg.balanceDue ?? Math.max(0, (bkg.totalFare || 0) - (bkg.advancePaid || 0))), 70, 798);
                                try { const QR = (await import("qrcode")).default; const qr = await QR.toDataURL(bkg.id, { width: 220, margin: 1 }); const img = new Image(); await new Promise((res) => { img.onload = res; img.src = qr; }); x.drawImage(img, 70, 840, 180, 180); } catch { /* QR optional */ }
                                x.fillStyle = "#0F172A"; x.font = "800 28px system-ui"; x.fillText("Booking ID: " + bkg.id, 280, 910);
                                x.font = "25px system-ui"; x.fillStyle = "#64748b"; x.fillText("Show this QR to the conductor", 280, 955); x.fillText("at boarding.", 280, 992);
                                x.fillStyle = "#fff"; x.font = "24px system-ui"; x.textAlign = "center"; x.fillText("Reach 15 minutes early · Carry a valid ID", 420, 1115); x.textAlign = "left";
                                const a = document.createElement("a"); a.href = c.toDataURL("image/png"); a.download = bkg.id + "-ticket.png"; a.click();
                              }}>{L("Download ticket")}</button>
                              {trip?.status === "COMPLETED" && bkg.status === "CONFIRMED" && !rated && (
                                <button type="button" className="font-bold border border-amber-400 text-amber-700 px-2.5 py-1 rounded-full" onClick={async () => { const v = Number(window.prompt(L("Rate this trip (1 to 5 stars)"), "5")); if (!Number.isInteger(v) || v < 1 || v > 5) return; try { await submitTripRating(bkg, v, true, currentUser); showToast(L("Thanks for rating."), "success"); } catch { showToast(L("Could not save rating."), "error"); } }}>{L("Rate trip")}</button>
                              )}
                              {rated && <span className="font-bold text-amber-600">{L("Rated")} ★</span>}
                            </div>
                          );
                        })()}
                        {trip?.status !== "CANCELLED" && bkg.status !== "CANCELLED" && !["COMPLETED", "EXPIRED", "AWAITING_COMPLETION"].includes(trip?.status) && !(trip?.date && new Date(trip.date + "T23:59:59") < new Date()) && (
                          <DriverCarCard
                            trip={trip}
                            vehicle={vehicle}
                            t={t}
                            L={L}
                            onMessage={async () => {
                              const msg = window.prompt(
                                L("Message for the driver/operator (your number stays hidden)"),
                                bkg.passengerMessage || "",
                              );
                              if (msg === null) return;
                              try {
                                await updateDoc(doc(db, "bookings", bkg.id), {
                                  passengerMessage: msg,
                                  updatedAt: serverTimestamp(),
                                });
                                showToast(L("Message sent to the operator."), "success");
                              } catch {
                                showToast(L("Could not send the message."), "error");
                              }
                            }}
                          />
                        )}
                        {trip?.status === "CANCELLED" &&
                          bkg.status === "CONFIRMED" && (
                            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2">
                              <span className="text-amber-900">
                                {bkg.backupRequested
                                  ? L("Backup car requested. It has been sent to the operator — your refund is shown above.")
                                  : L("This trip has been cancelled. Request a backup car, or wait for your refund.")}
                              </span>
                              {!bkg.backupRequested && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await updateDoc(doc(db, "bookings", bkg.id), {
                                        backupRequested: true,
                                        updatedAt: serverTimestamp(),
                                      });
                                      showToast(L("Backup car requested."), "success");
                                    } catch {
                                      showToast(L("Could not send the backup request."), "error");
                                    }
                                  }}
                                  className="rounded-xl bg-[#008CFF] hover:bg-[#0070D1] text-white font-bold px-3 py-2"
                                >
                                  {L("Request backup car")}
                                </button>
                              )}
                            </div>
                          )}
                        {bkg.status === "CONFIRMED" && (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery((prev) => ({
                                ...prev,
                                fromStopId: bkg.destinationId,
                                toStopId: bkg.originId,
                                passengersCount:
                                  (bkg.seats || []).length || 1,
                              }));
                              setCurrentView("HOME");
                              showToast(
                                L("Return route set — pick a date and search."),
                                "info",
                              );
                            }}
                            className="rounded-xl bg-white border border-[#008CFF] text-[#008CFF] font-bold px-4 py-2.5 text-xs hover:bg-[#EAF4FF]"
                          >
                            <i className="fa-solid fa-arrow-right-arrow-left mr-1.5"></i>
                            {L("Book return ride")}
                          </button>
                        )}
                        {bkg.status === "CONFIRMED" &&
                          trip &&
                          (trip.status === "SCHEDULED" ||
                            trip.status === "IN_PROGRESS") && (
                            <div className="space-y-3">
                              <TripAlertsButton
                                user={currentUser}
                                t={t}
                                showToast={showToast}
                              />
                              <ShareTripButton
                                trip={trip}
                                user={currentUser}
                                t={t}
                                L={L}
                                showToast={showToast}
                              />
                            </div>
                          )}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                          <div>
                            <div className="text-slate-400">{t("bookings.route")}</div>
                            <div className="font-bold text-slate-800">
                              {orig?.name.split("(")[0]} →{" "}
                              {dest?.name.split("(")[0]}
                            </div>
                            <div className="text-xs text-slate-500">
                              {trip?.operatorName}
                            </div>
                            {(bkg.boardingPoint || bkg.dropPoint || trip?.boardingPoint || trip?.dropPoint) && (
                              <div className="text-xs text-slate-600 mt-1">
                                <i className="fa-solid fa-location-dot text-[#008CFF] mr-1"></i>
                                {L("Boarding")}: {L(bkg.boardingPoint || trip?.boardingPoint || "")}
                                {"  ·  "}
                                <i className="fa-solid fa-flag-checkered text-emerald-500 mr-1"></i>
                                {L("Drop")}: {L(bkg.dropPoint || trip?.dropPoint || "")}
                              </div>
                            )}
                          </div>
                          <div>
                            <div className="text-slate-400">
                              {t("bookings.seats")}
                            </div>
                            <div className="font-bold text-brand-teal text-sm">
                              {(bkg.seats || []).join(", ")} (
                              {(bkg.seats || []).length} {L("seat")}
                              {(bkg.seats || []).length > 1 ? "s" : ""})
                            </div>
                            <div className="text-xs text-slate-500">
                              {L("Passenger:")} {bkg.passengerName}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-400">
                              {t("bookings.financial")}
                            </div>
                            <div className="font-semibold text-slate-800">
                              {t("bookings.total")} ₹{bkg.totalFare}
                            </div>
                            <div className="text-emerald-700 font-medium">
                              {bkg.paymentMode === "CASH"
                                ? `${t("bookings.payCash")}: ₹${bkg.advancePaid}`
                                : `${t("bookings.advancePaid")} ₹${bkg.advancePaid}`}
                              {bkg.paymentMode === "CASH" &&
                                bkg.cashCollected && (
                                  <span className="ml-1 text-xs bg-emerald-100 px-1.5 py-0.5 rounded text-emerald-800">
                                    {t("bookings.cashCollected")}
                                  </span>
                                )}
                            </div>
                            <div className="text-amber-800 font-medium">
                              {t("bookings.balanceDue")} ₹{bkg.balanceDue}
                              {bkg.operatorReportedCollected && (
                                <span className="ml-1 text-xs bg-slate-200 px-1.5 py-0.5 rounded text-slate-700">
                                  {L("Operator Reported")}
                                </span>
                              )}
                            </div>
                            {bkg.paymentMode === "UPI_MANUAL" &&
                              bkg.status === "PENDING_VERIFICATION" && (
                                <div className="text-amber-800 font-medium break-words">
                                  {t("bookings.payUpiPending")} —{" "}
                                  {t("bookings.payUpiUtr")} {bkg.utr}
                                </div>
                              )}
                          </div>
                        </div>

                        {/* QR ticket + Track Bus + View Ticket (confirmed only).
                            When the operator cancelled the trip the ticket
                            is useless, but Track still shows the status. */}
                        {bkg.status === "CONFIRMED" && (
                          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center gap-4">
                            {!tripCancelled && (
                              <TicketQR booking={bkg} size={120} t={t} L={L} />
                            )}
                            <div className="flex flex-col gap-2 w-full sm:w-auto">
                              <button
                                onClick={() => {
                                  const tr = trips.find((x) => x.id === bkg.tripId);
                                  if (tr) setTrackTrip(tr);
                                  setCurrentView("TRACK");
                                }}
                                className="bg-[#008CFF] hover:bg-[#0072E6] text-white font-bold py-2.5 px-4 rounded-xl text-xs flex items-center justify-center space-x-2"
                              >
                                <i className="fa-solid fa-location-dot"></i>
                                <span>{t("bookings.track")}</span>
                              </button>
                              {!tripCancelled && (
                                <button
                                  onClick={() => {
                                    setLatestBooking(bkg);
                                    setSelectedTrip(
                                      trips.find((x) => x.id === bkg.tripId) || null,
                                    );
                                    setCurrentView("SUCCESS");
                                  }}
                                  className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold py-2.5 px-4 rounded-xl text-xs flex items-center justify-center space-x-2"
                                >
                                  <i className="fa-solid fa-ticket"></i>
                                  <span>{t("bookings.viewTicket")}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        {/* v2.5: rate a completed trip (until rated), then show the stars */}
                        {bkg.status === "CONFIRMED" &&
                          trip?.status === "COMPLETED" &&
                          ratingsLoaded &&
                          (ratingByBooking[bkg.id] ? (
                            <div className="pt-3 border-t border-slate-100 flex items-center gap-2 text-xs">
                              <span className="text-slate-400">{t("rating.yourRating")}</span>
                              <StarsReadonly value={ratingByBooking[bkg.id].stars} size={16} />
                              {ratingByBooking[bkg.id].comment && (
                                <span className="text-slate-500 italic truncate">
                                  “{ratingByBooking[bkg.id].comment}”
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="pt-3 border-t border-slate-100 flex justify-end">
                              <button
                                type="button"
                                onClick={() => openRatingModal(bkg, trip)}
                                className="bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 font-bold py-2 px-4 rounded-xl text-xs flex items-center gap-2"
                              >
                                <RatingStar filled size={16} />
                                <span>{t("rating.rateButton")}</span>
                              </button>
                            </div>
                          ))}

                        {/* Cancellation / Reschedule if confirmed or payment pending.
                            Not offered when the operator already cancelled
                            the trip — the banner above owns that state. */}
                        {!tripCancelled &&
                          !tripDeparted &&
                          (bkg.status === "CONFIRMED" ||
                            bkg.status === "PENDING_VERIFICATION") && (
                          <div className="pt-2 border-t border-slate-100 flex justify-end gap-4">
                            <button
                              type="button"
                              onClick={() => {
                                setCancelConfirm(null);
                                setRescheduleDone(false);
                                setRescheduleBooking(bkg);
                              }}
                              className="text-brand-teal hover:text-brand-tealDark text-xs font-bold hover:underline flex items-center space-x-1"
                            >
                              <i className="fa-solid fa-calendar-days"></i>
                              <span>{L("Reschedule")}</span>
                            </button>
                            <button
                              onClick={() => requestCancelBooking(bkg.id)}
                              className="text-rose-600 hover:text-rose-800 text-xs font-bold hover:underline flex items-center space-x-1"
                            >
                              <i className="fa-solid fa-ban"></i>
                              <span>
                                {bkg.status === "PENDING_VERIFICATION"
                                  ? t("bookings.cancelPending")
                                  : t("bookings.cancel")}
                              </span>
                            </button>
                          </div>
                        )}

                        {/* Phase 4: cancel confirm step — refund amount +
                            policy link. Nothing is cancelled until Confirm. */}
                        {cancelConfirm?.bookingId === bkg.id && (
                          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-2">
                            <p>
                              {L("Cancel booking")} <strong>{bkg.id}</strong>{L("? A refund of")}{" "}
                              <strong>
                                ₹{cancelConfirm.refundAmount}
                              </strong>{" "}
                              {L("will be recorded as per the cancellation policy. The seats are released immediately.")}
                            </p>
                            <div className="flex flex-wrap items-center gap-3">
                              <button
                                type="button"
                                onClick={() => openLegal("refund-policy")}
                                className="font-bold text-[#008CFF] hover:underline"
                              >
                                {L("Read refund policy")}
                              </button>
                              <button
                                type="button"
                                onClick={() => executeCancelBooking(bkg.id)}
                                className="rounded-lg bg-rose-600 text-white font-bold px-3 py-2"
                              >
                                {L("Confirm cancel")}
                              </button>
                              <button
                                type="button"
                                onClick={() => setCancelConfirm(null)}
                                className="font-bold text-slate-600 hover:underline"
                              >
                                {L("Keep booking")}
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Phase 4: reschedule flow (same route, another trip).
                            Nothing is cancelled until Confirm is pressed. */}
                        {rescheduleBooking?.id === bkg.id && (
                          <div className="mt-3 rounded-xl border border-slate-200 bg-white p-4">
                            <RescheduleFlow
                              L={L}
                              booking={bkg}
                              currentUser={currentUser}
                              trips={trips}
                              bookings={bookings}
                              seatLocks={effectiveSeatLocks}
                              onDone={(result) => {
                                setRescheduleDone(true);
                                setBookings((prev) => {
                                  let next = prev.map((b) =>
                                    b.id === result.oldBookingId
                                      ? {
                                          ...b,
                                          status: "CANCELLED",
                                          refundAmount: result.refundAmount,
                                        }
                                      : b,
                                  );
                                  if (result.newBooking) {
                                    next = [result.newBooking, ...next];
                                  }
                                  return next;
                                });
                                showToast(
                                  result.checkoutPending
                                    ? L("Old booking cancelled. Complete checkout to confirm the new trip.")
                                    : L("Trip rescheduled."),
                                  "success",
                                );
                              }}
                              onCancel={() => {
                                setRescheduleBooking(null);
                                setRescheduleDone(false);
                              }}
                              onCheckout={handleRescheduleCheckout}
                            />
                            {rescheduleDone && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRescheduleBooking(null);
                                  setRescheduleDone(false);
                                }}
                                className="mt-3 w-full rounded-xl bg-brand-teal hover:bg-brand-tealDark text-white font-extrabold py-3 text-sm"
                              >
                                {L("Done")}
                              </button>
                            )}
                          </div>
                        )}

                        {bkg.status === "CANCELLED" && (
                          <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 flex justify-between">
                            <span>
                              {t("bookings.cancelled")}
                            </span>
                            <span className="font-bold">
                              {t("bookings.refund")} ₹{bkg.refundAmount || 0}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        {/* =========================================================================
                VIEW 6: DRIVER / OPERATOR DASHBOARD
            ========================================================================== */}
        {currentUser?.role === "OPERATOR" && currentView === "OPERATOR_DASH" && (
            <div className="space-y-6">
              {/* Per-trip publish fee — flat ₹49 for every trip */}
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-sm flex items-start gap-3">
                <div className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center text-white bg-emerald-600 shadow-md shadow-emerald-500/30">
                  <i className="fa-solid fa-ticket text-lg"></i>
                </div>
                <div>
                  <h3 className="font-extrabold text-brand-navy text-base">
                    {t("tripFee.title")}
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    {publishFeeNote(currentUser.id)}
                  </p>
                </div>
              </div>

              {/* Operator Stats Cards */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                  <div className="text-xs text-slate-500">{L("Active Vehicles")}</div>
                  <div className="text-2xl font-black text-brand-navy">
                    {approvedOperatorVehicles(vehicles, currentUser?.id).length}
                  </div>
                  <div className="text-xs text-emerald-600 font-semibold mt-1">
                    {L("Strict Legal Capacity Checked")}
                  </div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                  <div className="text-xs text-slate-500">
                    {L("Confirmed Passengers")}
                  </div>
                  <div className="text-2xl font-black text-brand-teal">
                    {bookings
                      .filter((b) => b.status === "CONFIRMED")
                      .reduce((acc, b) => acc + b.groupSize, 0)}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    {L("Across all expressway segments")}
                  </div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                  <div className="text-xs text-slate-500">
                    {L("₹20 Advance Earned")}
                  </div>
                  <div className="text-2xl font-black text-emerald-700">
                    ₹
                    {bookings
                      .filter(
                        (b) =>
                          b.status === "CONFIRMED" &&
                          b.paymentStatus === "ADVANCE_PAID",
                      )
                      .reduce((acc, b) => acc + b.advancePaid, 0)}
                  </div>
                  <div className="text-xs text-emerald-600 font-semibold mt-1">
                    {L("Directly Credited to Operator")}
                  </div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                  <div className="text-xs text-slate-500">
                    {L("Uncollected Balance")}
                  </div>
                  <div className="text-2xl font-black text-amber-700">
                    ₹
                    {bookings
                      .filter(
                        (b) =>
                          b.status === "CONFIRMED" &&
                          !b.operatorReportedCollected,
                      )
                      .reduce((acc, b) => acc + b.balanceDue, 0)}
                  </div>
                  <div className="text-xs text-amber-600 font-semibold mt-1">
                    {L("Payable on Boarding")}
                  </div>
                </div>
              </div>

              {/* My Vehicles row: opens the Add Vehicle page (14 Dec 2026). */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 cursor-pointer" onClick={() => { setCurrentRole("OPERATOR"); setCurrentView("VEHICLES"); }}>
                  <div>
                    <h3 className="text-lg font-bold text-brand-navy">
                      <i className="fa-solid fa-van-shuttle text-brand-teal mr-2"></i>
                      {L("My Vehicles")}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      {L("Register more than one vehicle under this operator account. Newly added vehicles remain pending until admin review.")}
                    </p>
                    {linkedOperatorVehicles(vehicles, currentUser?.id).length === 0 && (
                      <p className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-2">
                        {L("No vehicles are linked to this operator account yet.")}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setCurrentRole("OPERATOR"); setCurrentView("VEHICLES"); }}
                    className="text-sm font-bold bg-[#008CFF] hover:bg-[#0070D1] text-white px-4 py-2.5 rounded-full shadow-sm"
                  >
                    <i className="fa-solid fa-van-shuttle mr-1.5"></i>
                    {L("Add Vehicle")} ▾
                  </button>
                </div>
              </div>

              {(() => {
                // Only drivers whose identity is approved may be selected
                // here. The driver identity-approval flow is still to be
                // built; until then this list stays empty and the field is
                // optional so trip publishing is not blocked.
                // Approval source of truth is driverApplications only —
                // staff-list fields are operator-writable and never count.
                const approvedDrivers = driverApplications.filter((x) => x.operatorId === currentUser?.id && x.status === "APPROVED" && x.identityApproved === true);
                const approvedDriverKey = (d) => String(d.id || d.phone || d.name || "");
                const selectedApprovedDriver = approvedDrivers.find(
                  (d) => approvedDriverKey(d) === tripForm.driverId,
                );
                const myApprovedVehicles = approvedOperatorVehicles(
                  vehicles,
                  currentUser?.id,
                );

                const publishTrip = async (e) => {
                  e.preventDefault();
                  if (tripPublishInProgress.current) return;
                  tripPublishInProgress.current = true;

                  try {
                    const selectedVehicleId =
                      tripForm.vehicleId || myApprovedVehicles[0]?.id || "";

                    const vehicle = myApprovedVehicles.find(
                      (v) => v.id === selectedVehicleId,
                    );

                    const from = AUTHORIZED_STOPS.find(
                      (x) => x.id === tripForm.originId,
                    );

                    const to = AUTHORIZED_STOPS.find(
                      (x) => x.id === tripForm.destinationId,
                    );

                    if (!vehicle) {
                      showToast(
                        L("Your vehicle must be approved by the admin before publishing a trip."),
                        "error",
                      );
                      return;
                    }

                    if (!selectedApprovedDriver) {
                      showToast(
                        L("Select an approved driver. Add a driver and get identity approval first."),
                        "error",
                      );
                      return;
                    }

                    if (!from || !to || !isValidTripRoute(from.id, to.id)) {
                      showToast(
                        L("Choose a valid route: both cities must be on the same route."),
                        "error",
                      );
                      return;
                    }

                    const boardingPoint =
                      tripForm.boardingPoint === "__custom"
                        ? tripForm.customBoardingPoint.trim()
                        : tripForm.boardingPoint || defaultBoardingPoint(from.id);
                    const dropPoint =
                      tripForm.dropPoint === "__custom"
                        ? tripForm.customDropPoint.trim()
                        : tripForm.dropPoint || defaultBoardingPoint(to.id);
                    if (!boardingPoint || !dropPoint) {
                      showToast(
                        L("Write the boarding point and drop point."),
                        "error",
                      );
                      return;
                    }

                    if (
                      !tripForm.date ||
                      new Date(tripForm.date + "T23:59:59") < new Date()
                    ) {
                      showToast(
                        L("Choose today or a future departure date."),
                        "error",
                      );
                      return;
                    }

                    // Prevent publishing the same vehicle schedule twice.
                    const duplicateSchedule = trips.find(
                      (existing) =>
                        existing.operatorId === currentUser.id &&
                        existing.vehicleId === vehicle.id &&
                        existing.originId === from.id &&
                        existing.destinationId === to.id &&
                        existing.date === tripForm.date &&
                        existing.departureTime === tripForm.departureTime &&
                        existing.status !== "CANCELLED",
                    );
                    if (duplicateSchedule) {
                      showToast(
                        L("This vehicle already has a trip for the same route, date and departure time."),
                        "error",
                      );
                      return;
                    }

                    // Verify the active Firebase account.
                    await authReady;

                    if (
                      !auth.currentUser ||
                      auth.currentUser.uid !== currentUser?.id ||
                      !auth.currentUser.emailVerified
                    ) {
                      throw new Error(
                        "Your verified Firebase session is unavailable. Please log in again.",
                      );
                    }

                    const newTrip = {
                      id: "TRIP-" + Date.now().toString().slice(-8),
                      vehicleId: vehicle.id,
                      operatorId: currentUser.id,
                      operatorName:
                        currentUser.businessName ||
                        vehicle.operatorName ||
                        currentUser.fullName,
                      ...(currentUser.profilePhoto
                        ? { operatorPhoto: currentUser.profilePhoto }
                        : {}),
                      vehicleModel: vehicle.model || vehicle.category,
                      // Optional colour snapshot for the passenger driver
                      // & car card (only on newly published trips).
                      ...(vehicle.colour
                        ? { vehicleColour: vehicle.colour }
                        : {}),
                      regNo: vehicle.regNo,
                      originId: from.id,
                      destinationId: to.id,
                      boardingPoint,
                      dropPoint,
                      departureTime: tripForm.departureTime,
                      estimatedArrivalTime: tripForm.estimatedArrivalTime,
                      date: tripForm.date,
                      farePerKm: Number(tripForm.farePerKm),
                      baseFare: Number(tripForm.baseFare),
                      acceptedPaymentMethods: tripForm.acceptedPaymentMethods,
                      ...(tripForm.womenOnly ? { womenOnly: true } : {}),
                      ...(selectedApprovedDriver
                        ? {
                            driverId: approvedDriverKey(selectedApprovedDriver),
                            driverName: selectedApprovedDriver.name,
                            driverPhone: selectedApprovedDriver.phone || "",
                            ...(selectedApprovedDriver.photo ||
                            selectedApprovedDriver.photoURL
                              ? {
                                  driverPhotoUrl:
                                    selectedApprovedDriver.photo ||
                                    selectedApprovedDriver.photoURL,
                                }
                              : {}),
                          }
                        : {}),
                      status: "SCHEDULED",
                      safetyInspectionCompleted: true,
                    };

                    // Build every trip this publish creates FIRST (outward,
                    // plus return unless unticked/duplicate), because the
                    // fee is a flat ₹49 per trip, including women-only
                    // trips (return ₹98 total).
                    const tripsToPublish = [newTrip];
                    if (tripForm.alsoReturnTrip !== false) {
                      const toMinutes = (t) => {
                        const [h, m] = String(t || "00:00").split(":").map(Number);
                        return (h || 0) * 60 + (m || 0);
                      };
                      const toTime = (mins) => {
                        const wrapped = ((mins % 1440) + 1440) % 1440;
                        return String(Math.floor(wrapped / 60)).padStart(2, "0") + ":" + String(wrapped % 60).padStart(2, "0");
                      };
                      const duration = Math.max(30, toMinutes(tripForm.estimatedArrivalTime) - toMinutes(tripForm.departureTime));
                      const returnDeparture = tripForm.estimatedArrivalTime;
                      const duplicateReturn = trips.find(
                        (existing) =>
                          existing.operatorId === currentUser.id &&
                          existing.vehicleId === vehicle.id &&
                          existing.originId === to.id &&
                          existing.destinationId === from.id &&
                          existing.date === tripForm.date &&
                          existing.departureTime === returnDeparture &&
                          existing.status !== "CANCELLED",
                      );
                      if (!duplicateReturn) {
                        tripsToPublish.push({
                          ...newTrip,
                          id: "TRIP-" + (Date.now() + 1).toString().slice(-8),
                          originId: to.id,
                          destinationId: from.id,
                          boardingPoint: dropPoint,
                          dropPoint: boardingPoint,
                          departureTime: returnDeparture,
                          estimatedArrivalTime: toTime(toMinutes(returnDeparture) + duration),
                        });
                      }
                    }
                    const returnPublished = tripsToPublish.length > 1;

                    // Idempotency: one publish attempt per schedule. If
                    // payment succeeded but the trip write failed, retrying
                    // the same form reuses the paid attempt (same trip ids
                    // + payment id) instead of charging again.
                    const attemptKey = [
                      currentUser.id, vehicle.id, from.id, to.id,
                      tripForm.date, tripForm.departureTime,
                      tripsToPublish.length,
                    ].join("|");
                    let attempt = paidPublishAttemptRef.current;
                    if (!attempt || attempt.key !== attemptKey) {
                      attempt = {
                        key: attemptKey,
                        publishAttemptId:
                          "pub_" + Date.now().toString(36) +
                          Math.random().toString(36).slice(2, 8),
                        tripIds: tripsToPublish.map((trip) => trip.id),
                        paymentId: null,
                      };
                      paidPublishAttemptRef.current = attempt;
                    } else {
                      tripsToPublish.forEach((trip, index) => {
                        trip.id = attempt.tripIds[index] || trip.id;
                      });
                    }

                    // Admin-granted free publishing or 14-day free
                    // trial? Check fresh, so a just-granted exemption
                    // or trial reset is honoured immediately. Operators
                    // approved before the trial existed start their one
                    // trial at this first publish attempt (set-once in
                    // rules, written in the same batch as the trip).
                    let statusRecord = operatorStatusMap[currentUser.id];
                    try {
                      const statusSnap = await getDoc(
                        doc(db, "operatorStatus", currentUser.id),
                      );
                      if (statusSnap.exists()) {
                        statusRecord = statusSnap.data();
                      }
                    } catch {
                      // Keep the subscribed value if the fresh read fails.
                    }
                    const freePublish = isFreePublishOperator(statusRecord);
                    const startTrial =
                      !freePublish && !hasTrialStarted(statusRecord);
                    const trialPublish =
                      !freePublish &&
                      (startTrial || isTrialActive(statusRecord));

                    if (!freePublish && !trialPublish && !attempt.paymentId) {
                      const amountRupees = publishFeeRupees(
                        tripsToPublish.length,
                      );
                      setPublishPayProcessing(true);
                      try {
                        if (!isRazorpayConfigured()) {
                          attempt.paymentId =
                            "pay_DEMO" + Date.now().toString(36).toUpperCase();
                        } else {
                          attempt.paymentId = await new Promise((resolve, reject) => {
                            openRazorpayCheckout({
                              amountRupees,
                              description: L(
                                "ConfirmSeats trip publish fee — ₹{0} per trip",
                                tripPublishFeeRupees(),
                              ),
                              prefill: {
                                name: currentUser.businessName || currentUser.fullName || "",
                                email: currentUser.email || "",
                                phone: normalizeIndianMobile(currentUser.phone || ""),
                              },
                              onSuccess: (response) =>
                                response?.razorpay_payment_id
                                  ? resolve(response.razorpay_payment_id)
                                  : reject(new Error("PAYMENT_NOT_CONFIRMED")),
                              onDismiss: () =>
                                reject(new Error("PAYMENT_DISMISSED")),
                            }).catch(reject);
                          });
                        }
                      } finally {
                        setPublishPayProcessing(false);
                      }
                    }

                    // Trips + one payment record per trip in ONE batch:
                    // either everything publishes or nothing does.
                    const existingSnap = await getDoc(
                      doc(db, "trips", tripsToPublish[0].id),
                    );
                    if (!existingSnap.exists()) {
                      const batch = writeBatch(db);
                      if (startTrial) {
                        batch.set(
                          doc(db, "operatorStatus", currentUser.id),
                          {
                            operatorId: currentUser.id,
                            trialStartedAt: serverTimestamp(),
                            trialEndsAt: Timestamp.fromMillis(
                              Date.now() + FREE_TRIAL_DURATION_MS,
                            ),
                            updatedAt: serverTimestamp(),
                          },
                          { merge: true },
                        );
                      }
                      tripsToPublish.forEach((trip) => {
                        batch.set(doc(db, "trips", trip.id), trip);
                        const paymentId = freePublish
                          ? "FREE_ADMIN"
                          : trialPublish
                            ? "FREE_TRIAL"
                            : attempt.paymentId;
                        batch.set(
                          doc(db, "tripPayments", tripPaymentDocId(paymentId, trip.id)),
                          buildTripPaymentRecord({
                            tripId: trip.id,
                            operatorId: currentUser.id,
                            paymentId,
                            publishAttemptId: attempt.publishAttemptId,
                            createdAt: serverTimestamp(),
                            status: freePublish
                              ? "FREE"
                              : trialPublish
                                ? "TRIAL"
                                : "PAID",
                          }),
                        );
                      });
                      await batch.commit();
                    }
                    paidPublishAttemptRef.current = null;

                    // Do not append to React state or localStorage here.
                    // The Firestore onSnapshot listener is the single source of
                    // truth and will add this trip exactly once when it arrives.
                    setTripForm((previous) => ({
                      ...previous,
                      date: "",
                    }));
                    showToast(
                      returnPublished
                        ? L("Trip and return trip published successfully.")
                        : L("Trip published successfully to the shared database."),
                      "success",
                    );
                  } catch (error) {
                    console.error("Firestore trip publishing failed:", error);

                    if (error?.message === "PAYMENT_DISMISSED") {
                      showToast(t("tripFee.dismissed"), "warning");
                    } else if (paidPublishAttemptRef.current?.paymentId) {
                      showToast(
                        L("Payment {0} went through but the trip could not be published. Press publish again — you will not be charged twice.", paidPublishAttemptRef.current.paymentId),
                        "error",
                      );
                    } else {
                      showToast(
                        error?.code === "permission-denied"
                          ? L("Permission denied. Check operator approval and Firestore rules.")
                          : L(error?.message) ||
                              L("Could not publish trip. Please try again."),
                        "error",
                      );
                    }
                  } finally {
                    tripPublishInProgress.current = false;
                  }
                };

                const fieldClass =
                  "w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm bg-white";
                return (
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 cursor-pointer" onClick={(e) => { e.stopPropagation(); setAddTripOpen((v) => !v); }}>
                      <div>
                        <h3 className="text-lg font-bold text-brand-navy">
                          <i className="fa-solid fa-route text-brand-teal mr-2"></i>
                          {L("Add Trip / Publish Availability")}
                        </h3>
                        <p className="text-xs text-slate-500 mt-1">
                          {L("Publish a schedule for customers. Only admin-approved vehicles can be listed.")}
                        </p>
                        <p className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 mt-2">
                          {publishFeeNote(currentUser.id)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setAddTripOpen((v) => !v); }}
                        className="text-sm font-bold bg-[#008CFF] hover:bg-[#0070D1] text-white px-4 py-2.5 rounded-full shadow-sm"
                        aria-expanded={addTripOpen}
                      >
                        <i className="fa-solid fa-plus mr-1.5"></i>
                        {L("Add Trip")} {addTripOpen ? "▴" : "▾"}
                      </button>
                    </div>
                    {addTripOpen && (myApprovedVehicles.length === 0 ? (
                      <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900">
                        <strong>{L("No approved vehicle yet.")}</strong>
                        <p className="mt-1 text-xs">
                          {L("Your vehicle becomes approved automatically when the admin approves your operator request.")}
                        </p>
                      </div>
                    ) : (
                      <form
                        onSubmit={publishTrip}
                        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
                      >
                        <label className="text-xs font-bold text-slate-600">
                          {L("Approved vehicle")}
                          <select
                            required
                            className={fieldClass + " mt-1"}
                            value={
                              tripForm.vehicleId ||
                              myApprovedVehicles[0]?.id ||
                              ""
                            }
                            onChange={(e) =>
                              setTripForm((p) => ({
                                ...p,
                                vehicleId: e.target.value,
                              }))
                            }
                          >
                            {myApprovedVehicles.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.model} · {v.regNo} · {v.approvedCapacity}{" "}
                                {L("seats")}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-xs font-bold text-slate-600">
                          {L("Approved driver")}
                          <select
                            className={fieldClass + " mt-1"}
                            value={tripForm.driverId}
                            onChange={(e) => setTripForm((p) => ({ ...p, driverId: e.target.value }))}
                          >
                            <option value="">{L("Select approved driver (required)")}</option>
                            {approvedDrivers.map((d) => (
                              <option key={approvedDriverKey(d)} value={approvedDriverKey(d)}>
                                {d.name}{d.phone ? ` · ${d.phone}` : ""}
                              </option>
                            ))}
                          </select>
                          {approvedDrivers.length === 0 && (
                            <span className="block mt-1 font-normal text-slate-400">{L("Only identity-approved drivers will appear here. Add a driver from the Vehicles page and wait for admin approval.")}</span>
                          )}
                        </label>
                        <label className="text-xs font-bold text-slate-600">
                          {L("From")}
                          <select
                            className={fieldClass + " mt-1"}
                            value={tripForm.originId}
                            onChange={(e) =>
                              setTripForm((p) => ({
                                ...p,
                                originId: e.target.value,
                                boardingPoint: defaultBoardingPoint(e.target.value),
                                customBoardingPoint: "",
                              }))
                            }
                          >
                            {AUTHORIZED_STOPS.map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-xs font-bold text-slate-600">
                          {L("To")}
                          <select
                            className={fieldClass + " mt-1"}
                            value={tripForm.destinationId}
                            onChange={(e) =>
                              setTripForm((p) => ({
                                ...p,
                                destinationId: e.target.value,
                                dropPoint: defaultBoardingPoint(e.target.value),
                                customDropPoint: "",
                              }))
                            }
                          >
                            {AUTHORIZED_STOPS.map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-xs font-bold text-slate-600">
                          {L("Boarding point")}
                          <select
                            className={fieldClass + " mt-1"}
                            value={tripForm.boardingPoint}
                            onChange={(e) => setTripForm((p) => ({ ...p, boardingPoint: e.target.value }))}
                          >
                            {boardingPointsFor(tripForm.originId).map((point) => (
                              <option key={point} value={point}>{L(point)}</option>
                            ))}
                            <option value="__custom">{L("Other (write your own)")}</option>
                          </select>
                          {tripForm.boardingPoint === "__custom" && (
                            <input
                              className={fieldClass + " mt-2"}
                              value={tripForm.customBoardingPoint}
                              onChange={(e) => setTripForm((p) => ({ ...p, customBoardingPoint: e.target.value }))}
                              placeholder={L("Write your boarding point")}
                            />
                          )}
                        </label>
                        <label className="text-xs font-bold text-slate-600">
                          {L("Drop point")}
                          <select
                            className={fieldClass + " mt-1"}
                            value={tripForm.dropPoint}
                            onChange={(e) => setTripForm((p) => ({ ...p, dropPoint: e.target.value }))}
                          >
                            {boardingPointsFor(tripForm.destinationId).map((point) => (
                              <option key={point} value={point}>{L(point)}</option>
                            ))}
                            <option value="__custom">{L("Other (write your own)")}</option>
                          </select>
                          {tripForm.dropPoint === "__custom" && (
                            <input
                              className={fieldClass + " mt-2"}
                              value={tripForm.customDropPoint}
                              onChange={(e) => setTripForm((p) => ({ ...p, customDropPoint: e.target.value }))}
                              placeholder={L("Write your drop point")}
                            />
                          )}
                        </label>
                        <label className="text-xs font-bold text-slate-600">
                          {L("Departure date")}
                          <input
                            required
                            type="date"
                            min={new Date().toISOString().slice(0, 10)}
                            className={fieldClass + " mt-1"}
                            value={tripForm.date}
                            onChange={(e) =>
                              setTripForm((p) => ({
                                ...p,
                                date: e.target.value,
                              }))
                            }
                          />
                        </label>
                        <label className="text-xs font-bold text-slate-600">
                          {L("Departure time")}
                          <input
                            required
                            type="time"
                            className={fieldClass + " mt-1"}
                            value={tripForm.departureTime}
                            onChange={(e) =>
                              setTripForm((p) => ({
                                ...p,
                                departureTime: e.target.value,
                              }))
                            }
                          />
                        </label>
                        <label className="text-xs font-bold text-slate-600">
                          {L("Estimated arrival")}
                          <input
                            required
                            type="time"
                            className={fieldClass + " mt-1"}
                            value={tripForm.estimatedArrivalTime}
                            onChange={(e) =>
                              setTripForm((p) => ({
                                ...p,
                                estimatedArrivalTime: e.target.value,
                              }))
                            }
                          />
                        </label>
                        <label className="text-xs font-bold text-slate-600">
                          {L("Fare per km (₹)")}
                          <input
                            required
                            type="number"
                            min="0.1"
                            step="0.05"
                            className={fieldClass + " mt-1"}
                            value={tripForm.farePerKm}
                            onChange={(e) =>
                              setTripForm((p) => ({
                                ...p,
                                farePerKm: e.target.value,
                              }))
                            }
                          />
                        </label>
                        <label className="text-xs font-bold text-slate-600">
                          {L("Base fare (₹)")}
                          <input
                            required
                            type="number"
                            min="0"
                            step="10"
                            className={fieldClass + " mt-1"}
                            value={tripForm.baseFare}
                            onChange={(e) =>
                              setTripForm((p) => ({
                                ...p,
                                baseFare: e.target.value,
                              }))
                            }
                          />
                        </label>
                        <label className="text-xs font-bold text-slate-600">
                          {L("Payment method")}
                          <select
                            className={fieldClass + " mt-1"}
                            value={tripForm.acceptedPaymentMethods}
                            onChange={(e) =>
                              setTripForm((p) => ({
                                ...p,
                                acceptedPaymentMethods: e.target.value,
                              }))
                            }
                          >
                            <option value="BOTH">{L("App + On board")}</option>
                            <option value="APP">{L("App only")}</option>
                            <option value="ON_BOARD">{L("On board only")}</option>
                          </select>
                        </label>
                        <label className="text-xs font-bold text-slate-600 flex items-center gap-2 pt-6">
                          <input
                            type="checkbox"
                            className="w-4 h-4 accent-[#008CFF]"
                            checked={tripForm.womenOnly}
                            onChange={(e) => setTripForm((p) => ({ ...p, womenOnly: e.target.checked }))}
                          />
                          {L("Women-only ride")}
                        </label>
                        <label className="text-xs font-bold text-slate-600 flex items-center gap-2 pt-6">
                          <input
                            type="checkbox"
                            className="w-4 h-4 accent-[#008CFF]"
                            checked={tripForm.alsoReturnTrip !== false}
                            onChange={(e) => setTripForm((p) => ({ ...p, alsoReturnTrip: e.target.checked }))}
                          />
                          {isFreePublishOperator(operatorStatusMap[currentUser.id]) ||
                          !hasTrialStarted(operatorStatusMap[currentUser.id]) ||
                          isTrialActive(operatorStatusMap[currentUser.id])
                            ? L("Also publish return trip")
                            : L(
                                "Also publish return trip (+₹{0})",
                                tripPublishFeeRupees(),
                              )}
                        </label>
                        <div className="sm:col-span-2 lg:col-span-3">
                          <button
                            type="submit"
                            disabled={publishPayProcessing}
                            className="bg-brand-teal hover:bg-brand-tealDark disabled:opacity-60 text-white font-bold rounded-xl px-5 py-3"
                          >
                            <i className="fa-solid fa-plus mr-2"></i>
                            {publishPayProcessing
                              ? t("tripFee.processing")
                              : isFreePublishOperator(operatorStatusMap[currentUser.id])
                                ? t("tripFee.freeBtn")
                                : !hasTrialStarted(operatorStatusMap[currentUser.id]) ||
                                    isTrialActive(operatorStatusMap[currentUser.id])
                                  ? t("tripFee.trialBtn")
                                  : t("tripFee.payBtn").replace(
                                    "{amount}",
                                    publishFeeRupees(
                                      tripForm.alsoReturnTrip !== false ? 2 : 1,
                                    ),
                                  )}
                          </button>
                        </div>
                      </form>
                    ))}
                    <div className="border-t border-slate-100 pt-3 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3 cursor-pointer sm:cursor-default" onClick={() => setMyTripsOpen((v) => !v)}>
                        <h3 className="text-lg font-bold text-brand-navy">
                          <i className="fa-solid fa-route text-brand-teal mr-2"></i>
                          {L("My Trips")}
                        </h3>
                        <button type="button" onClick={(e) => { e.stopPropagation(); setMyTripsOpen((v) => !v); }} className="sm:hidden text-sm font-bold bg-[#008CFF] hover:bg-[#0070D1] text-white px-4 py-2.5 rounded-full shadow-sm" aria-expanded={myTripsOpen}>
                          {L("My Trips")} {myTripsOpen ? "▴" : "▾"}
                        </button>
                      </div>
                      <div className={myTripsOpen ? "space-y-4" : "hidden sm:block sm:space-y-4"}>
                      {(() => {
                        const operatorTrips = trips.filter(
                          (trip) => trip.operatorId === currentUser?.id,
                        );
                        const upcomingTrips = operatorTrips.filter(
                          (trip) => trip.status === "SCHEDULED",
                        );
                        const activeTrips = operatorTrips.filter(
                          (trip) => trip.status === "IN_PROGRESS",
                        );
                        // Past trips, date-wise: newest first, then latest departure time.
                        const pastTrips = operatorTrips
                          .filter((trip) =>
                            ["AWAITING_COMPLETION", "COMPLETED", "EXPIRED"].includes(
                              trip.status,
                            ),
                          )
                          .sort((a, b) => {
                            const byDate = String(b.date || "").localeCompare(
                              String(a.date || ""),
                            );
                            if (byDate !== 0) return byDate;
                            const byTime = String(b.departureTime || "").localeCompare(
                              String(a.departureTime || ""),
                            );
                            if (byTime !== 0) return byTime;
                            return String(b.id || "").localeCompare(String(a.id || ""));
                          });

                        const renderSection = (title, items, key) => {
                          // Past Trips show only 2 at first, with a Show more toggle.
                          const isPast = key === "Past";
                          const visibleItems =
                            isPast && !showAllPastTrips
                              ? items.slice(0, 2)
                              : items;
                          const hiddenCount = items.length - visibleItems.length;
                          return (
                          <section key={key} id={key === "Upcoming" ? "upcoming-trips" : undefined} className="space-y-2 scroll-mt-24">
                            {isPast ? (
                              <div className="flex flex-wrap items-center justify-between gap-3 cursor-pointer" onClick={() => setPastTripsOpen((v) => !v)}>
                                <h4 className="text-sm font-bold text-slate-700">
                                  {title} ({items.length})
                                </h4>
                                <button type="button" onClick={(e) => { e.stopPropagation(); setPastTripsOpen((v) => !v); }} className="hidden sm:inline-block text-sm font-bold bg-[#008CFF] hover:bg-[#0070D1] text-white px-4 py-2.5 rounded-full shadow-sm" aria-expanded={pastTripsOpen}>
                                  {L("Past Trips")} {pastTripsOpen ? "▴" : "▾"}
                                </button>
                              </div>
                            ) : (
                              <h4 className="text-sm font-bold text-slate-700">
                                {title} ({items.length})
                              </h4>
                            )}
                            <div className={!isPast || pastTripsOpen ? "" : "sm:hidden"}>
                            {items.length === 0 ? (
                              <p className="text-xs text-slate-500">{L("No")} {key.toLowerCase()} {L("trips.")}</p>
                            ) : (
                              <div className="space-y-2">
                                {visibleItems.map((trip, idx) => {
                                  const awaiting = trip.status === "AWAITING_COMPLETION";
                                  return (
                                    <div
                                      key={trip.id}
                                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50 rounded-lg p-3 text-xs"
                                    >
                                      <div className="space-y-1">
                                        <div className="font-bold text-slate-800">
                                          {idx + 1}. {trip.id} ·{" "}
                                          {AUTHORIZED_STOPS.find((stop) => stop.id === trip.originId)?.name.split("(")[0]}
                                          {" → "}
                                          {AUTHORIZED_STOPS.find((stop) => stop.id === trip.destinationId)?.name.split("(")[0]}
                                        </div>
                                        <div className="text-slate-600">
                                          {trip.date} · {trip.departureTime} {L("· Arrival:")} {trip.estimatedArrivalTime || L("Not specified")}
                                        </div>
                                        <div className="text-slate-600">
                                          <i className="fa-solid fa-id-card mr-1 text-slate-400"></i>
                                          {L("Driver:")}{" "}
                                          {trip.driverName ? (
                                            <>
                                              <span className="font-bold text-slate-800">{trip.driverName}</span>
                                              {trip.driverPhone && (
                                                <>
                                                  {" · "}
                                                  <a href={`tel:${trip.driverPhone}`} className="font-bold text-[#008CFF] hover:underline">{trip.driverPhone}</a>
                                                </>
                                              )}
                                            </>
                                          ) : (
                                            L("Not assigned")
                                          )}
                                        </div>
                                        <div className="text-slate-600">
                                          {awaiting
                                            ? L("Awaiting operator completion confirmation")
                                            : trip.status === "IN_PROGRESS"
                                              ? L("In progress")
                                              : trip.status === "COMPLETED"
                                                ? L("Completed")
                                                : trip.status === "EXPIRED"
                                                  ? L("Expired · Never started")
                                                  : L("Scheduled")}
                                        </div>
                                        {/* Passengers of THIS trip (14 Dec 2026): count +
                                            expandable list, so a finished trip keeps its
                                            passenger data with it in Past Trips. */}
                                        {(() => {
                                          const tripPassengers = bookings.filter((b) => b.tripId === trip.id);
                                          const confirmedCount = tripPassengers.filter((b) => b.status === "CONFIRMED").length;
                                          return (
                                            <div className="text-slate-600">
                                              <span className="font-bold text-slate-800">{L("Passengers: {0}", confirmedCount)}</span>
                                              {tripPassengers.length > 0 && (
                                                <button type="button" className="ml-2 font-bold text-[#008CFF] hover:underline" onClick={() => setOpenTripPassengers(openTripPassengers === trip.id ? null : trip.id)}>
                                                  {openTripPassengers === trip.id ? L("Hide passengers") : L("View passengers")}
                                                </button>
                                              )}
                                              {tripPassengers.length > 0 && ["COMPLETED", "CANCELLED", "EXPIRED", "AWAITING_COMPLETION"].includes(trip.status) && (
                                                <button type="button" className="ml-2 font-bold text-[#008CFF] hover:underline" onClick={() => {
                                                  const rows = [["Booking", "Passenger", "Phone", "Seats", "From", "To", "Status", "Total fare", "Advance", "Balance"]];
                                                  tripPassengers.forEach((b) => rows.push([b.id, b.passengerName || "", b.passengerPhone || "", (b.seats || []).join(" "), b.originId || "", b.destinationId || "", b.status || "", b.totalFare ?? "", b.advancePaid ?? "", b.balanceDue ?? ""]));
                                                  const csv = rows.map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(",")).join("\n");
                                                  const a = document.createElement("a");
                                                  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
                                                  a.download = "passengers-" + trip.id + ".csv";
                                                  a.click();
                                                  URL.revokeObjectURL(a.href);
                                                }}>
                                                  {L("Download list")}
                                                </button>
                                              )}
                                              {openTripPassengers === trip.id && (
                                                <ul className="mt-1.5 space-y-1 bg-white border border-slate-200 rounded-lg p-2">
                                                  {tripPassengers.map((b) => (
                                                    <li key={b.id} className="flex flex-wrap gap-x-2">
                                                      <span className="font-bold text-slate-800">{b.passengerName}</span>
                                                      <span>{b.passengerPhone}</span>
                                                      <span>{L("Seats {0}", (b.seats || []).join(", "))}</span>
                                                      <span>{b.originId} → {b.destinationId}</span>
                                                      <span className="font-semibold">{L(b.status)}</span>
                                                    </li>
                                                  ))}
                                                </ul>
                                              )}
                                            </div>
                                          );
                                        })()}
                                        {/* v2.5: read-only passenger rating summary */}
                                        {trip.status === "COMPLETED" &&
                                          ratingStatsByTrip[trip.id] && (
                                            <div className="flex items-center gap-1.5 text-slate-700">
                                              <span className="text-slate-500">
                                                {t("rating.operatorAverage")}:
                                              </span>
                                              <StarsReadonly
                                                value={ratingStatsByTrip[trip.id].sum / ratingStatsByTrip[trip.id].count}
                                              />
                                              <span className="font-bold">
                                                {(ratingStatsByTrip[trip.id].sum / ratingStatsByTrip[trip.id].count).toFixed(1)}
                                              </span>
                                              <span className="text-slate-500">
                                                ({ratingStatsByTrip[trip.id].count} {t("rating.operatorCount")})
                                              </span>
                                            </div>
                                          )}
                                        {isPast && (
<button
                                          type="button"
                                          onClick={() => {
                                            setTripForm({
                                              vehicleId: trip.vehicleId || "",
                                              driverId: trip.driverId || "",
                                              originId: trip.originId || "LKO",
                                              destinationId: trip.destinationId || "GZP",
                                              date: "",
                                              departureTime: trip.departureTime || "08:00",
                                              estimatedArrivalTime: trip.estimatedArrivalTime || "13:00",
                                              farePerKm: String(trip.farePerKm ?? "1.2"),
                                              baseFare: String(trip.baseFare ?? "50"),
                                              acceptedPaymentMethods: trip.acceptedPaymentMethods || "BOTH",
                                              womenOnly: Boolean(trip.womenOnly),
                                            });
                                            setAddTripOpen(true); showToast(L("Trip copied — just pick a date and publish."), "success");
                                            document.querySelector('input[type="date"]')?.scrollIntoView({ behavior: "smooth" });
                                          }}
                                          className="text-xs font-bold text-[#008CFF] hover:underline"
                                        >
                                          <i className="fa-solid fa-copy mr-1"></i>
                                          {L("Copy this trip")}
                                        </button>
)}
                                        {trip.status === "SCHEDULED" && (
                                          <span className="grid grid-cols-2 gap-2 w-full sm:flex sm:flex-wrap sm:gap-3 sm:w-auto">
                                            <button type="button" className="text-xs font-bold text-amber-600 bg-slate-50 border border-slate-200 rounded-full px-3 py-2 text-center sm:bg-transparent sm:border-0 sm:rounded-none sm:px-0 sm:py-0 sm:text-left hover:underline" onClick={async () => {
                                              const mins = window.prompt(L("How many minutes late is the car?"), String(trip.delayMinutes || 30));
                                              if (mins === null) return;
                                              try { const newDelay = Math.max(0, Number(mins) || 0); const delta = newDelay - (Number(trip.delayMinutes) || 0); const shift = (t) => { const m = String(t || "").match(/^(\d{1,2}):(\d{2})/); if (!m) return t; const total = ((Number(m[1]) * 60 + Number(m[2]) + delta) % 1440 + 1440) % 1440; return String(Math.floor(total / 60)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0"); }; await updateDoc(doc(db, "trips", trip.id), { delayMinutes: newDelay, departureTime: shift(trip.departureTime), estimatedArrivalTime: shift(trip.estimatedArrivalTime) }); showToast(L("Delay updated. New departure time: {0}", shift(trip.departureTime)), "success"); }
                                              catch { showToast(L("Could not update delay."), "error"); }
                                            }}>{L("Update delay")}{trip.delayMinutes ? L(" ({0} min)", trip.delayMinutes) : ""}</button>
                                            <button type="button" className="text-xs font-bold text-slate-600 bg-slate-50 border border-slate-200 rounded-full px-3 py-2 text-center sm:bg-transparent sm:border-0 sm:rounded-none sm:px-0 sm:py-0 sm:text-left hover:underline" onClick={async () => {
                                              const seats = window.prompt(L("Which seats to block? Write with commas, e.g. 1,2"), (trip.blockedSeats || []).join(","));
                                              if (seats === null) return;
                                              try { await updateDoc(doc(db, "trips", trip.id), { blockedSeats: seats.split(",").map((x) => x.trim()).filter(Boolean) }); showToast(L("Seats blocked."), "success"); }
                                              catch { showToast(L("Could not block seats."), "error"); }
                                            }}>{L("Block seats")}{(trip.blockedSeats || []).length ? ` (${trip.blockedSeats.join(",")})` : ""}</button>
                                            <button type="button" className="text-xs font-bold text-slate-600 bg-slate-50 border border-slate-200 rounded-full px-3 py-2 text-center sm:bg-transparent sm:border-0 sm:rounded-none sm:px-0 sm:py-0 sm:text-left hover:underline" onClick={async () => {
                                              const time = window.prompt(L("Departure time (HH:MM)"), trip.departureTime || "");
                                              if (time === null) return;
                                              const fare = window.prompt(L("Base fare (₹)"), String(trip.baseFare ?? ""));
                                              if (fare === null) return;
                                              const newFare = Number(fare) || trip.baseFare;
                                              const changes = [];
                                              if (time && time !== trip.departureTime) changes.push(L("Departure time changed to {0}", time));
                                              if (newFare !== trip.baseFare) changes.push(L("Base fare changed to ₹{0}", newFare));
                                              // Time/fare changes are surfaced to passengers
                                              // through trip.lastChange (banner + alerts).
                                              const patch = { departureTime: time, baseFare: newFare };
                                              if (changes.length) {
                                                patch.lastChange = { type: time && time !== trip.departureTime ? "time" : "fare", message: changes.join(" · "), at: serverTimestamp() };
                                              }
                                              try { await updateDoc(doc(db, "trips", trip.id), patch); showToast(L("Trip updated."), "success"); }
                                              catch { showToast(L("Could not update trip."), "error"); }
                                            }}>{L("Edit time / fare")}</button>
                                            <span className="text-xs text-slate-500 self-center text-center sm:text-left">{L("Waitlist:")} {trip.waitlistCount || 0}</span>
                                            <button type="button" className="col-span-2 sm:col-span-1 text-xs font-bold text-rose-600 bg-slate-50 border border-slate-200 rounded-full px-3 py-2 text-center sm:bg-transparent sm:border-0 sm:rounded-none sm:px-0 sm:py-0 sm:text-left hover:underline" onClick={async () => {
                                              const reason = window.prompt(L("Reason for cancelling this trip (passengers will see it)"));
                                              if (!reason) return;
                                              if (!window.confirm(L("Cancel this trip? Booked passengers will be refunded. The publish fee is not refunded."))) return;
                                              try { await updateDoc(doc(db, "trips", trip.id), { status: "CANCELLED", cancelledAt: serverTimestamp(), cancelReason: reason }); showToast(L("Trip cancelled."), "success"); }
                                              catch { showToast(L("Could not cancel trip."), "error"); }
                                            }}>{L("Cancel trip")}</button>
                                          </span>
                                        )}
                                      </div>

                                      {trip.status === "SCHEDULED" && (() => {
                                        const eligibility = getTripStartEligibility(trip);
                                        return (
                                          <div className="flex flex-col items-end gap-1">
                                            <button
                                              type="button"
                                              onClick={() => handleStartTrip(trip.id)}
                                              disabled={!eligibility.eligible}
                                              title={eligibility.eligible ? L("Start trip") : eligibility.message}
                                              className={`rounded-lg font-bold px-3 py-2 ${eligibility.eligible ? "bg-emerald-600 hover:bg-emerald-700 text-white" : "bg-slate-200 text-slate-500 cursor-not-allowed"}`}
                                            >
                                              <i className="fa-solid fa-play mr-1"></i>
                                              {L("Start trip")}
                                            </button>
                                            {!eligibility.eligible && (
                                              <span className="text-xs text-slate-500">{eligibility.message}</span>
                                            )}
                                          </div>
                                        );
                                      })()}

                                      {trip.status === "IN_PROGRESS" && (
                                        <div className="flex flex-col items-end gap-1">
                                          <div className="flex gap-2">
                                            <button
                                              type="button"
                                              onClick={() => handleToggleLiveSharing(trip)}
                                              className={`rounded-lg font-bold px-3 py-2 ${
                                                liveSharingTripId === trip.id
                                                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                                                  : "bg-white border border-emerald-600 text-emerald-700 hover:bg-emerald-50"
                                              }`}
                                              title={
                                                liveSharingTripId === trip.id
                                                  ? L("Stop sharing your live location")
                                                  : L("Share your live location with passengers on this trip")
                                              }
                                            >
                                              <i className="fa-solid fa-satellite-dish mr-1"></i>
                                              {liveSharingTripId === trip.id
                                                ? L("Stop live sharing")
                                                : L("Start live sharing")}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => handleEndTrip(trip.id)}
                                              className="rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold px-3 py-2"
                                              title={L("End trip")}
                                            >
                                              <i className="fa-solid fa-stop mr-1"></i>
                                              {L("End trip")}
                                            </button>
                                          </div>
                                          <label className="text-xs font-bold text-slate-600 flex items-center gap-2">
                                            {L("Vehicle reached (auto by GPS, or set manually):")}
                                            <select
                                              value={trip.currentStopId || ""}
                                              onChange={async (e) => {
                                                const stopId = e.target.value;
                                                try {
                                                  await updateDoc(doc(db, "trips", trip.id), { currentStopId: stopId });
                                                  showToast(L("Current stop updated. Passengers can book stops ahead of it."), "success");
                                                } catch { showToast(L("Could not update current stop."), "error"); }
                                              }}
                                              className="border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-semibold bg-white"
                                            >
                                              <option value="">{L("Not marked")}</option>
                                              {AUTHORIZED_STOPS.map((st) => (
                                                <option key={st.id} value={st.id}>{st.name}</option>
                                              ))}
                                            </select>
                                          </label>
                                          {liveSharingTripId === trip.id ? (
                                            <span className="text-xs text-emerald-700 font-bold">
                                              {L("● Sharing live — passengers can see the car move")}
                                            </span>
                                          ) : (
                                            <span className="text-xs text-slate-500">
                                              {L("Live sharing uses GPS + internet and drains battery faster")}
                                            </span>
                                          )}
                                          {liveSharingTripId === trip.id &&
                                            liveSharingError && (
                                              <span className="text-xs text-rose-600">
                                                {liveSharingError}
                                              </span>
                                            )}
                                        </div>
                                      )}

                                      {awaiting && (
                                        <button
                                          type="button"
                                          onClick={() => handleConfirmTripCompleted(trip.id)}
                                          className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold px-3 py-2"
                                        >
                                          {L("Confirm Trip Completed")}
                                        </button>
                                      )}
                                    </div>
                                  );
                                })}
                                {isPast && items.length > 2 && (
                                  <button
                                    type="button"
                                    onClick={() => setShowAllPastTrips((v) => !v)}
                                    className="text-xs font-bold text-[#008CFF] hover:underline px-1 py-1"
                                  >
                                    {showAllPastTrips
                                      ? L("Show less")
                                      : L("Show more ({0} more)", hiddenCount)}
                                  </button>
                                )}
                              </div>
                            )}
                            </div>
                          </section>
                          );
                        };

                        if (!operatorTrips.length) {
                          return <p className="text-xs text-slate-500">{L("You have not published any trips yet.")}</p>;
                        }

                        return (
                          <>
                            {renderSection(L("Active Trips"), activeTrips, L("Active"))}
                            {renderSection(L("Upcoming Trips"), upcomingTrips, L("Upcoming"))}
                            {renderSection(L("Past Trips"), pastTrips, L("Past"))}
                          </>
                        );
                      })()}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Operational Passenger Manifest (With On-Board Cash Logging) */}
              {(() => {
                // Manifest, serial-wise: oldest booking first (booking time, then booking ID).
                // Defined HERE, not in the My Trips block above: this block is
                // outside that IIFE's scope, so a definition there was invisible
                // here and crashed the whole dashboard ("manifestBookings is
                // not defined" — white screen after Operator login, 12 Dec 2026).
                // Manifest grouped by trip (14 Dec 2026): each trip's
                // passengers stay under that trip — active/upcoming trips
                // first, finished trips below with their passengers, so
                // with 2-3 trips live the operator can tell who belongs
                // to which trip. Within a trip: oldest booking first.
                const tripById = {};
                trips.forEach((tr) => { tripById[tr.id] = tr; });
                const tripRank = (b) => {
                  const st = tripById[b.tripId]?.status;
                  return st === "IN_PROGRESS" ? 0 : st === "SCHEDULED" ? 1 : 2;
                };
                const manifestBookings = [...bookings].sort((a, b) => {
                  const ra = tripRank(a); const rb = tripRank(b);
                  if (ra !== rb) return ra - rb;
                  const tra = tripById[a.tripId] || {};
                  const trb = tripById[b.tripId] || {};
                  const keyA = `${tra.date || ""} ${tra.departureTime || ""}`;
                  const keyB = `${trb.date || ""} ${trb.departureTime || ""}`;
                  if (keyA !== keyB) return ra === 2 ? keyB.localeCompare(keyA) : keyA.localeCompare(keyB);
                  if (String(a.tripId) !== String(b.tripId)) return String(a.tripId).localeCompare(String(b.tripId));
                  const ta =
                    Date.parse(String(a.bookingTime || "").replace(" ", "T")) || 0;
                  const tb =
                    Date.parse(String(b.bookingTime || "").replace(" ", "T")) || 0;
                  if (ta !== tb) return ta - tb;
                  return String(a.id || "").localeCompare(String(b.id || ""));
                });
                // Booking list vs Checked-in list (14 Dec 2026): a booked
                // passenger shows in the Booking list; once the operator
                // scans their ticket, the name moves to Checked in.
                // Past-trip passengers live with the trip in Past Trips
                // above; repeating them in the manifest is pointless
                // (Giri, 14 Dec 2026). Manifest = active + upcoming only.
                const displayBookings = manifestBookings.filter((b) => tripRank(b) < 2).filter((b) =>
                  manifestFilter === "BOOKED"
                    ? (b.status === "CONFIRMED" && !b.checkedIn) || b.status === "PENDING_VERIFICATION"
                    : manifestFilter === "CHECKED_IN"
                      ? b.status === "CONFIRMED" && b.checkedIn
                      : true,
                );
                const tripHeaderInfo = (bkg) => {
                  const tr = tripById[bkg.tripId];
                  const tripBookings = manifestBookings.filter((x) => x.tripId === bkg.tripId);
                  const tripConfirmed = tripBookings.filter((x) => x.status === "CONFIRMED");
                  const count = tripConfirmed.length;
                  const cancelled = tripBookings.filter((x) => x.status === "CANCELLED").length;
                  const cashPending = tripConfirmed.filter((b) => b.paymentMode === "CASH" && !b.cashCollected && !b.operatorReportedCollected)
                    .reduce((a, b) => a + (Number(b.totalFare) || (Number(b.advancePaid) || 0) + (Number(b.balanceDue) || 0)), 0);
                  const stops = {};
                  tripConfirmed.forEach((b) => {
                    stops[b.originId] = stops[b.originId] || { board: 0, drop: 0 };
                    stops[b.destinationId] = stops[b.destinationId] || { board: 0, drop: 0 };
                    stops[b.originId].board += (b.seats || []).length || 1;
                    stops[b.destinationId].drop += (b.seats || []).length || 1;
                  });
                  const stopWise = Object.entries(stops).map(([stop, v]) => `${stop}: ${v.board} ${L("boarding ·")} ${v.drop} ${L("dropping")}`).join(" · ");
                  const statusLabel = !tr ? "" : tr.status === "IN_PROGRESS" ? L("Active trip") : tr.status === "SCHEDULED" ? L("Upcoming trip") : tr.status === "CANCELLED" ? L("Cancelled trip") : L("Past trip");
                  return { tr, count, cancelled, cashPending, stopWise, statusLabel };
                };
                const isFirstOfTrip = (idx) => idx === 0 || displayBookings[idx - 1].tripId !== displayBookings[idx].tripId;
                // Past/cancelled trip passengers stay hidden until the
                // operator clicks that trip row (14 Dec 2026).
                const isPastTripBooking = () => true; // every trip group (active/upcoming/past) opens on row click
                const isPastTripOpen = (bkg) => openPastManifestTrips.includes(bkg.tripId);
                const togglePastTrip = (bkg) => setOpenPastManifestTrips((prev) =>
                  prev.includes(bkg.tripId) ? prev.filter((id) => id !== bkg.tripId) : [...prev, bkg.tripId]);
                // Cash/balance can be marked collected only once the trip
                // has started (or passenger checked in / trip finished) —
                // never before boarding (14 Dec 2026).
                const canCollectCash = (bkg) => {
                  // Mark-collected buttons live ONLY in the Checked in
                  // list (14 Dec 2026): cash is collected at boarding,
                  // after the operator scans the ticket.
                  if (manifestFilter !== "CHECKED_IN" || !bkg.checkedIn) return false;
                  const st = tripById[bkg.tripId]?.status;
                  return ["IN_PROGRESS", "AWAITING_COMPLETION", "COMPLETED", "SCHEDULED"].includes(st);
                };
                return (
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm space-y-4 overflow-hidden">
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 cursor-pointer" onClick={() => setManifestOpen((v) => !v)}>
                  <div>
                    <h3 className="text-lg font-bold text-brand-navy">
                      {L("Live Passenger Manifest & On-Board Check-In")}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {L("Record cash / direct UPI collections for outstanding balances")}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => setManifestOpen((v) => !v)}
                      className="text-sm font-bold bg-[#008CFF] hover:bg-[#0070D1] text-white px-4 py-2.5 rounded-full shadow-sm"
                      aria-expanded={manifestOpen}
                    >
                      {L("Manifest")} {manifestOpen ? "▴" : "▾"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowBoardingScanner(true)}
                      className="text-xs font-bold bg-brand-navy hover:bg-brand-slate text-white px-3 py-2 rounded-lg shadow-sm"
                      title={L("Scan a passenger ticket QR to check them in")}
                    >
                      <i className="fa-solid fa-qrcode mr-1"></i>
                      {L("Scan ticket")}
                    </button>
                    <span className="text-xs bg-slate-100 text-slate-600 px-2.5 py-1 rounded font-mono">
                      {manifestBookings.filter((b) => b.status === "CONFIRMED").length} {L("passengers")}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const rows = [[L("Booking"),L("Passenger"),L("Phone"),L("Boarding"),L("Drop"),L("Seats"),L("Advance"),L("Balance")]];
                        manifestBookings.forEach((b) => rows.push([b.id,b.passengerName||"",b.passengerPhone||"",b.originId||"",b.destinationId||"", (b.seats||[]).join(" "), b.advancePaid||0, b.balanceDue||0]));
                        const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g,'""')}"`).join(",")).join("\n");
                        const a = document.createElement("a");
                        a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
                        a.download = "manifest.csv"; a.click(); URL.revokeObjectURL(a.href);
                      }}
                      className="text-xs font-bold bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 px-3 py-2 rounded-lg"
                    >
                      <i className="fa-solid fa-file-arrow-down mr-1"></i>{L("Excel/CSV")}
                    </button>
                    
                  </div>
                </div>

                {manifestOpen && (<>

                {(() => {
                  const confirmed = manifestBookings.filter((b) => b.status === "CONFIRMED");
                  return (
                    <div className="space-y-3">
                      <div className="flex flex-wrap gap-2 text-xs">
                        <span className="bg-slate-100 text-slate-700 font-semibold px-2.5 py-1 rounded-full">
                          {L("Bookings:")} {confirmed.length} {L("confirmed ·")} {manifestBookings.filter((b) => b.status === "CANCELLED").length} {L("cancelled")}
                        </span>
                        <span className="bg-slate-100 text-slate-700 font-semibold px-2.5 py-1 rounded-full">
                          {L("Cash pending: ₹")}{confirmed.filter((b) => b.paymentMode === "CASH" && !b.cashCollected && !b.operatorReportedCollected).reduce((a, b) => a + (Number(b.totalFare) || (Number(b.advancePaid) || 0) + (Number(b.balanceDue) || 0)), 0)}
                        </span>
                        {vehicles.filter((v) => v.operatorId === currentUser?.id).flatMap((v) =>
                          [[L("Permit"), v.permitValidUpto], [L("Fitness"), v.fitnessValidUpto], [L("Insurance"), v.insuranceValidUpto]]
                            .filter(([, d]) => d && (new Date(d) - new Date()) / 86400000 <= 30)
                            .map(([label, d]) => (
                              <span key={v.id + label} className="bg-rose-50 text-rose-700 font-bold px-2.5 py-1 rounded-full">
                                {v.regNo} {label} {L("expires")} {d}
                              </span>
                            )),
                        )}
                      </div>
                    </div>
                  );
                })()}

                <div className="flex flex-wrap gap-2">
                  {[                    ["BOOKED", L("Booking list"), manifestBookings.filter((b) => (b.status === "CONFIRMED" && !b.checkedIn) || b.status === "PENDING_VERIFICATION").length],
                    ["CHECKED_IN", L("Checked in"), manifestBookings.filter((b) => b.status === "CONFIRMED" && b.checkedIn).length],
                  ].map(([key, label, count]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setManifestFilter(key)}
                      className={manifestFilter === key
                        ? "text-xs font-bold bg-[#008CFF] text-white px-3.5 py-2 rounded-full shadow-sm"
                        : "text-xs font-bold bg-white border border-slate-300 text-slate-700 px-3.5 py-2 rounded-full hover:bg-slate-50"}
                    >
                      {label} ({count})
                    </button>
                  ))}
                </div>
                {displayBookings.length === 0 && (
                  <p className="text-xs text-slate-500">
                    {L(
                      manifestEmptyMessage({
                        filter: manifestFilter,
                        totalBookings: manifestBookings.length,
                        confirmedCount: manifestBookings.filter(
                          (b) => b.status === "CONFIRMED",
                        ).length,
                        checkedInCount: manifestBookings.filter(
                          (b) => b.status === "CONFIRMED" && b.checkedIn,
                        ).length,
                      }),
                    )}
                  </p>
                )}

                {/* Mobile passenger cards (below sm) — same data as the table, no side-scroll */}
                <div className="sm:hidden space-y-3">
                  {displayBookings.map((bkg, idx) => (
                    <React.Fragment key={bkg.id}>
                    {isFirstOfTrip(idx) && (() => { const h = tripHeaderInfo(bkg); const past = isPastTripBooking(bkg); return (
                      <div
                        className={`rounded-xl bg-brand-navy text-white px-3 py-2.5 text-xs font-bold ${past ? "cursor-pointer" : ""}`}
                        onClick={past ? () => togglePastTrip(bkg) : undefined}
                      >
                        {h.statusLabel}: {h.tr ? `${h.tr.originId} → ${h.tr.destinationId} · ${h.tr.date} · ${h.tr.departureTime}${h.tr.regNo ? ` · ${h.tr.regNo}` : ""}` : bkg.tripId}
                        <span className="block font-semibold text-blue-200">{L("Bookings:")} {h.count} {L("confirmed ·")} {h.cancelled} {L("cancelled")} · {L("Cash pending: ₹")}{h.cashPending}</span>
                        <span className="block font-semibold text-blue-200">{L("{0} passenger(s) on this trip", h.count)}{past && !isPastTripOpen(bkg) ? L(" — tap to view") : ""}{past ? (isPastTripOpen(bkg) ? " ▴" : " ▾") : ""}</span>
                      </div>
                    ); })()}
                    {(!isPastTripBooking(bkg) || isPastTripOpen(bkg)) && (
                    <div
                      className="rounded-xl border border-slate-200 p-3 space-y-2 bg-white"
                    >
                      <div className="flex justify-between items-start gap-2">
                        <div>
                          <div className="font-mono font-bold text-brand-navy text-xs">
                            {idx + 1}. {bkg.id}
                          </div>
                          <div className="font-bold text-slate-800 text-sm">
                            {bkg.passengerName}
                          </div>
                          <div className="text-xs text-slate-400">
                            {bkg.passengerPhone}
                          </div>
                        </div>
                        <span className="font-bold text-brand-teal text-sm whitespace-nowrap">
                          {L("Seats")} {(bkg.seats || []).join(", ")}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600">
                        {bkg.originId} ({bkg.originSeq}) → {bkg.destinationId}{" "}
                        ({bkg.destSeq})
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-emerald-700 font-bold">
                          {L("Advance ₹")}{bkg.advancePaid}
                        </span>
                        {bkg.paymentMode === "CASH" ? (
                          <span className="bg-slate-100 text-slate-700 font-bold px-2 py-0.5 rounded">
                            {t("bookings.payCash")}
                            {bkg.cashCollected
                              ? ` — ${t("bookings.cashCollected")}`
                              : ""}
                          </span>
                        ) : bkg.paymentMode === "UPI_MANUAL" ? (
                          <span
                            className={`font-bold px-2 py-0.5 rounded ${bkg.status === "PENDING_VERIFICATION"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-100 text-emerald-800"}`}
                          >
                            {L("UPI")}
                            {bkg.status === "PENDING_VERIFICATION"
                              ? ` — ${t("bookings.payUpiUtr")} ${bkg.utr}`
                              : ""}
                          </span>
                        ) : (
                          <span className="bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded">
                            {L("Online")}
                          </span>
                        )}
                        {bkg.operatorReportedCollected ? (
                          <span className="bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded">
                            {L("Operator Reported (₹")}{bkg.balanceDue})
                          </span>
                        ) : (
                          <span className="bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded">
                            {L("Pending ₹")}{bkg.paymentMode === "CASH" && !bkg.cashCollected ? (Number(bkg.totalFare) || (Number(bkg.advancePaid) || 0) + (Number(bkg.balanceDue) || 0)) : bkg.balanceDue}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {bkg.status === "PENDING_VERIFICATION" &&
                        bkg.operatorId === currentUser?.id ? (
                          <>
                            <button
                              onClick={() =>
                                handleDecideUpiPayment(bkg.id, "CONFIRM")
                              }
                              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-2 rounded shadow-sm"
                            >
                              {t("operator.confirmUpi")}
                            </button>
                            <button
                              onClick={() =>
                                handleDecideUpiPayment(bkg.id, "REJECT")
                              }
                              className="bg-white border border-rose-300 hover:bg-rose-50 text-rose-700 text-xs font-bold px-3 py-2 rounded shadow-sm"
                            >
                              {t("operator.rejectUpi")}
                            </button>
                          </>
                        ) : null}
                        {bkg.paymentMode === "CASH" &&
                        bkg.status === "CONFIRMED" &&
                        !bkg.cashCollected &&
                        canCollectCash(bkg) &&
                        bkg.operatorId === currentUser?.id ? (
                          <button
                            onClick={() => handleMarkCashCollected(bkg.id)}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-2 rounded shadow-sm"
                          >
                            {t("operator.markCash")}
                          </button>
                        ) : null}
                        {!bkg.operatorReportedCollected &&
                        bkg.status === "CONFIRMED" &&
                        canCollectCash(bkg) ? (
                          <button
                            onClick={() =>
                              handleOperatorCollectBalance(bkg.id)
                            }
                            className="bg-brand-navy hover:bg-brand-slate text-white text-xs font-bold px-3 py-2 rounded shadow-sm"
                          >
                            {L("Mark Collected")}
                          </button>
                        ) : bkg.status === "CONFIRMED" && !bkg.operatorReportedCollected ? (
                          <span className="text-slate-400 text-xs font-semibold">
                            {L("Collect at boarding")}
                          </span>
                        ) : bkg.status === "CONFIRMED" ? (
                          <span className="text-slate-400 text-xs">
                            {L("✓ Settled")}
                          </span>
                        ) : null}
                        {bkg.luggage && bkg.luggage !== "NONE" && (
                          <span className="bg-slate-100 text-slate-700 font-semibold px-2 py-1 rounded text-xs">
                            <i className="fa-solid fa-suitcase mr-1"></i>
                            {bkg.luggage.replace("_", " ").toLowerCase()}
                          </span>
                        )}
                        {bkg.pickupLat != null && bkg.pickupLng != null && (
                          <a
                            href={`https://www.google.com/maps?q=${bkg.pickupLat},${bkg.pickupLng}`}
                            target="_blank"
                            rel="noreferrer"
                            className="bg-[#EAF4FF] text-[#008CFF] font-bold px-2 py-1 rounded text-xs"
                          >
                            <i className="fa-solid fa-location-dot mr-1"></i>
                            {L("Pickup pin")}
                          </a>
                        )}
                        {bkg.passengerMessage && (
                          <span className="bg-[#EAF4FF] text-slate-700 font-semibold px-2 py-1 rounded text-xs">
                            <i className="fa-solid fa-message mr-1 text-[#008CFF]"></i>
                            {bkg.passengerMessage}
                          </span>
                        )}
                        {bkg.backupRequested && (
                          <span className="bg-amber-100 text-amber-800 font-bold px-2 py-1 rounded text-xs">
                            {L("Backup car requested")}
                          </span>
                        )}
                        {bkg.status === "CONFIRMED" && bkg.operatorId === currentUser?.id && !bkg.noShow ? (
                          <button
                            onClick={async () => {
                              try { await updateDoc(doc(db, "bookings", bkg.id), { noShow: true, updatedAt: serverTimestamp() }); showToast(L("Marked no-show, seat is free."), "success"); }
                              catch { showToast(L("Could not mark no-show."), "error"); }
                            }}
                            className="bg-white border border-slate-300 hover:bg-slate-50 text-slate-600 text-xs font-bold px-3 py-2 rounded shadow-sm"
                          >
                            {L("No-show")}
                          </button>
                        ) : bkg.noShow ? (
                          <span className="bg-slate-200 text-slate-600 font-bold px-2 py-0.5 rounded text-xs">{L("No-show")}</span>
                        ) : null}
                        {bkg.checkedIn && bkg.status === "CONFIRMED" ? (
                          <span className="bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded text-xs">
                            {L("✓ Checked in")}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    )}
                    </React.Fragment>
                  ))}
                </div>

                <div className="overflow-x-auto hidden sm:block">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-500 uppercase text-xs font-bold border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">{L("S.No.")}</th>
                        <th className="py-2.5 px-3">{L("Booking ID")}</th>
                        <th className="py-2.5 px-3">{L("Passenger")}</th>
                        <th className="py-2.5 px-3">{L("Segment (Board → Drop)")}</th>
                        <th className="py-2.5 px-3">{L("Seats")}</th>
                        <th className="py-2.5 px-3">{L("Advance")}</th>
                        <th className="py-2.5 px-3">{t("operator.payment")}</th>
                        <th className="py-2.5 px-3">{L("Balance Status")}</th>
                        <th className="py-2.5 px-3 text-right">{L("Action")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {displayBookings.map((bkg, idx) => (
                        <React.Fragment key={bkg.id}>
                        {isFirstOfTrip(idx) && (() => { const h = tripHeaderInfo(bkg); const past = isPastTripBooking(bkg); return (
                          <tr className={`bg-brand-navy text-white ${past ? "cursor-pointer" : ""}`} onClick={past ? () => togglePastTrip(bkg) : undefined}>
                            <td colSpan={9} className="py-2.5 px-3 font-bold">
                              {h.statusLabel}: {h.tr ? `${h.tr.originId} → ${h.tr.destinationId} · ${h.tr.date} · ${h.tr.departureTime}${h.tr.regNo ? ` · ${h.tr.regNo}` : ""}` : bkg.tripId}
                              <span className="block font-semibold text-blue-200">{L("Bookings:")} {h.count} {L("confirmed ·")} {h.cancelled} {L("cancelled")} · {L("Cash pending: ₹")}{h.cashPending}</span>
                              <span className="font-semibold text-blue-200"> · {L("{0} passenger(s) on this trip", h.count)}{past && !isPastTripOpen(bkg) ? L(" — click to view") : ""}{past ? (isPastTripOpen(bkg) ? " ▴" : " ▾") : ""}</span>
                            </td>
                          </tr>
                        ); })()}
                        {(!isPastTripBooking(bkg) || isPastTripOpen(bkg)) && (
                        <tr className="hover:bg-slate-50/80">
                          <td className="py-3 px-3 font-bold text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="py-3 px-3 font-mono font-bold text-brand-navy">
                            {bkg.id}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-bold text-slate-800">
                              {bkg.passengerName}
                            </div>
                            <div className="text-xs text-slate-400">
                              {bkg.passengerPhone}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            {bkg.originId} ({bkg.originSeq}) →{" "}
                            {bkg.destinationId} ({bkg.destSeq})
                          </td>
                          <td className="py-3 px-3 font-bold text-brand-teal">
                            {(bkg.seats || []).join(", ")}
                          </td>
                          <td className="py-3 px-3 text-emerald-700 font-bold">
                            ₹{bkg.advancePaid}
                          </td>
                          <td className="py-3 px-3">
                            {bkg.paymentMode === "CASH" ? (
                              <span className="bg-slate-100 text-slate-700 text-xs font-bold px-2 py-0.5 rounded">
                                {t("bookings.payCash")}
                                {bkg.cashCollected
                                  ? ` — ${t("bookings.cashCollected")}`
                                  : ""}
                              </span>
                            ) : bkg.paymentMode === "UPI_MANUAL" ? (
                              <span
                                className={`text-xs font-bold px-2 py-0.5 rounded ${bkg.status === "PENDING_VERIFICATION"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-emerald-100 text-emerald-800"}`}
                              >
                                {L("UPI")}
                                {bkg.status === "PENDING_VERIFICATION"
                                  ? ` — ${t("bookings.payUpiUtr")} ${bkg.utr}`
                                  : ""}
                              </span>
                            ) : (
                              <span className="bg-emerald-100 text-emerald-800 text-xs font-bold px-2 py-0.5 rounded">
                                {L("Online")}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            {bkg.operatorReportedCollected ? (
                              <span className="bg-emerald-100 text-emerald-800 text-xs font-bold px-2 py-0.5 rounded">
                                {L("Operator Reported (₹")}{bkg.balanceDue})
                              </span>
                            ) : (
                              <span className="bg-amber-100 text-amber-800 text-xs font-bold px-2 py-0.5 rounded">
                                {L("Pending ₹")}{bkg.paymentMode === "CASH" && !bkg.cashCollected ? (Number(bkg.totalFare) || (Number(bkg.advancePaid) || 0) + (Number(bkg.balanceDue) || 0)) : bkg.balanceDue}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <div className="flex flex-col items-end gap-1.5">
                              {bkg.status === "PENDING_VERIFICATION" &&
                              bkg.operatorId === currentUser?.id ? (
                                <>
                                  <button
                                    onClick={() =>
                                      handleDecideUpiPayment(bkg.id, "CONFIRM")
                                    }
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-1.5 rounded shadow-sm"
                                  >
                                    {t("operator.confirmUpi")}
                                  </button>
                                  <button
                                    onClick={() =>
                                      handleDecideUpiPayment(bkg.id, "REJECT")
                                    }
                                    className="bg-white border border-rose-300 hover:bg-rose-50 text-rose-700 text-xs font-bold px-3 py-1.5 rounded shadow-sm"
                                  >
                                    {t("operator.rejectUpi")}
                                  </button>
                                </>
                              ) : null}
                              {bkg.paymentMode === "CASH" &&
                              bkg.status === "CONFIRMED" &&
                              !bkg.cashCollected &&
                              canCollectCash(bkg) &&
                              bkg.operatorId === currentUser?.id ? (
                                <button
                                  onClick={() =>
                                    handleMarkCashCollected(bkg.id)
                                  }
                                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-1.5 rounded shadow-sm"
                                >
                                  {t("operator.markCash")}
                                </button>
                              ) : null}
                              {!bkg.operatorReportedCollected &&
                              bkg.status === "CONFIRMED" &&
                              canCollectCash(bkg) ? (
                                <button
                                  onClick={() =>
                                    handleOperatorCollectBalance(bkg.id)
                                  }
                                  className="bg-brand-navy hover:bg-brand-slate text-white text-xs font-bold px-3 py-1.5 rounded shadow-sm"
                                >
                                  {L("Mark Collected")}
                                </button>
                              ) : bkg.status === "CONFIRMED" && !bkg.operatorReportedCollected ? (
                                <span className="text-slate-400 text-xs font-semibold">
                                  {L("Collect at boarding")}
                                </span>
                              ) : bkg.status === "CONFIRMED" ? (
                                <span className="text-slate-400 text-xs">
                                  {L("✓ Settled")}
                                </span>
                              ) : null}
                              {bkg.checkedIn && bkg.status === "CONFIRMED" ? (
                                <span className="bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded text-xs ml-2">
                                  {L("✓ Checked in")}
                                </span>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                        )}
                      </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs text-slate-500 flex items-center justify-between">
                  <span>
                    <i className="fa-solid fa-lock mr-1 text-slate-400"></i>{" "}
                    {L("Automatic Inventory Rule: Operators cannot manually type available seats. The backend auto-calculates free seats from confirmed manifests.")}
                  </span>
                </div>
                </>)}
              </div>
                );
              })()}

            </div>
          )}

        {/* Collection page: opened from the top toolbar, shows only
            collection information (14 Dec 2026). */}
        {currentUser?.role === "OPERATOR" && currentView === "COLLECTION" && (
          <div className="space-y-6">
              {/* Collection page (14 Dec 2026): money view for the
                  operator — collected vs pending, cash/UPI/online split,
                  trip-wise hisab, pending passengers, CSV download. */}
              {(() => {
                const myBookings = bookings.filter((b) => b.operatorId === currentUser?.id && b.status === "CONFIRMED");
                const days = collectionRange === "TODAY" ? 1 : collectionRange === "WEEK" ? 7 : collectionRange === "MONTH" ? 30 : 100000;
                const inRange = myBookings.filter((b) => {
                  const t = Date.parse(String(b.bookingTime || "").replace(" ", "T")) || 0;
                  if (collectionFrom || collectionTo) {
                    const day = String(b.bookingTime || "").slice(0, 10);
                    return (!collectionFrom || day >= collectionFrom) && (!collectionTo || day <= collectionTo);
                  }
                  return Date.now() - t <= days * 86400000;
                });
                const expensesInRange = collectionExpenses.filter((x) => {
                  if (collectionFrom || collectionTo) return (!collectionFrom || x.date >= collectionFrom) && (!collectionTo || x.date <= collectionTo);
                  const t = Date.parse(x.date || "") || 0;
                  return Date.now() - t <= days * 86400000;
                });
                const totalExpenses = expensesInRange.reduce((a, x) => a + (Number(x.amount) || 0), 0);
                const refundList = bookings.filter((b) => b.operatorId === currentUser?.id && b.status === "CANCELLED" && (Number(b.refundAmount) || 0) > 0);
                const groupSum = (keyFn) => {
                  const map = {};
                  inRange.forEach((b) => { const k = keyFn(b); map[k] = (map[k] || 0) + collectedOf(b); });
                  return Object.entries(map).sort((a, b) => b[1] - a[1]);
                };
                const occupancyTrips = trips.filter((tr) => tr.operatorId === currentUser?.id && inRange.some((b) => b.tripId === tr.id));
                const seatsBooked = inRange.reduce((a, b) => a + (b.seats || []).length, 0);
                const seatsTotal = occupancyTrips.reduce((a, tr) => a + (vehicles.find((v) => v.id === tr.vehicleId)?.approvedCapacity || 0), 0);
                const collectedOf = (b) => (b.paymentMode !== "CASH" || b.cashCollected || b.operatorReportedCollected ? Number(b.advancePaid) || 0 : 0) + (b.operatorReportedCollected ? Number(b.balanceDue) || 0 : 0);
                const pendingOf = (b) => b.operatorReportedCollected ? 0 : b.paymentMode === "CASH" && !b.cashCollected ? (Number(b.totalFare) || 0) : Number(b.balanceDue) || 0;
                const sumBy = (mode) => inRange.filter((b) => b.paymentMode === mode).reduce((a, b) => a + collectedOf(b), 0);
                const totalCollected = inRange.reduce((a, b) => a + collectedOf(b), 0);
                const totalPending = inRange.reduce((a, b) => a + pendingOf(b), 0);
                const pendingList = inRange.filter((b) => pendingOf(b) > 0);
                const tripIds = [...new Set(inRange.map((b) => b.tripId))];
                return (
                  <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm space-y-4 overflow-hidden">
                    <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 cursor-pointer" >
                      <div>
                        <h3 className="text-lg font-bold text-brand-navy">{L("Collection")}</h3>
                        <p className="text-xs text-slate-500">{L("Collected, pending, cash / UPI / online — trip-wise collection with download.")}</p>
                      </div>
                      <button type="button" aria-expanded={collectionOpen} className="self-start sm:self-center bg-[#008CFF] hover:bg-[#0070D1] text-white text-sm font-bold px-4 py-2.5 rounded-full shadow-sm">
                        {L("Collection")}
                      </button>
                    </div>
                    {(
                      <div className="space-y-4">
                        <div className="flex flex-wrap gap-2">
                          {[["TODAY", L("Today")], ["WEEK", L("This week")], ["MONTH", L("This month")], ["ALL", L("All time")]].map(([key, label]) => (
                            <button key={key} type="button" onClick={() => setCollectionRange(key)} className={`px-3.5 py-1.5 rounded-full text-xs font-bold border ${collectionRange === key ? "bg-brand-navy text-white border-brand-navy" : "bg-white text-slate-600 border-slate-300"}`}>{label}</button>
                          ))}
                          <span className="flex items-center gap-1 text-xs font-bold text-slate-600">
                            <input type="date" value={collectionFrom} onChange={(e) => setCollectionFrom(e.target.value)} className="border border-slate-300 rounded-lg px-2 py-1" />
                            {L("to")}
                            <input type="date" value={collectionTo} onChange={(e) => setCollectionTo(e.target.value)} className="border border-slate-300 rounded-lg px-2 py-1" />
                            {(collectionFrom || collectionTo) && <button type="button" className="text-[#008CFF] font-bold" onClick={() => { setCollectionFrom(""); setCollectionTo(""); }}>{L("Clear")}</button>}
                          </span>
                          <button type="button" className="ml-auto px-3.5 py-1.5 rounded-full text-xs font-bold border border-slate-300 bg-white text-slate-700" onClick={() => {
                            const rows = [["Booking", "Passenger", "Phone", "Trip", "Mode", "Total fare", "Collected", "Pending"]];
                            inRange.forEach((b) => rows.push([b.id, b.passengerName || "", b.passengerPhone || "", b.tripId, b.paymentMode || "", b.totalFare ?? "", collectedOf(b), pendingOf(b)]));
                            const csv = rows.map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(",")).join("\n");
                            const a = document.createElement("a");
                            a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
                            a.download = "collection.csv"; a.click(); URL.revokeObjectURL(a.href);
                          }}>{L("Download report")}</button>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-center">
                          {[[L("Collected"), totalCollected], [L("Pending"), totalPending], [L("Cash collected"), sumBy("CASH")], [L("UPI collected"), sumBy("UPI_MANUAL")], [L("Online collected"), sumBy("RAZORPAY")], [L("Bookings"), inRange.length]].map(([label, val]) => (
                            <div key={label} className="bg-slate-50 border border-slate-200 rounded-xl py-3">
                              <div className="text-base font-extrabold text-brand-navy">{label === L("Bookings") ? val : "₹" + val}</div>
                              <div className="text-[11px] font-bold text-slate-500">{label}</div>
                            </div>
                          ))}
                        </div>
                        <div>
                          <div className="text-sm font-extrabold text-brand-navy mb-2">{L("Trip-wise collection")}</div>
                          {tripIds.length === 0 ? <p className="text-xs text-slate-500">{L("No bookings in this period.")}</p> : (
                            <div className="space-y-1.5">
                              {tripIds.map((tid) => {
                                const list = inRange.filter((b) => b.tripId === tid);
                                const tr = trips.find((x) => x.id === tid);
                                return (
                                  <div key={tid} className="flex flex-wrap gap-x-3 gap-y-1 text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                                    <span className="font-bold text-slate-800">{tr ? `${tr.originId} → ${tr.destinationId} · ${tr.date}` : tid}</span>
                                    <span>{L("Passengers: {0}", list.length)}</span>
                                    <span>{L("Collected")} ₹{list.reduce((a, b) => a + collectedOf(b), 0)}</span>
                                    <span className="font-bold text-amber-700">{L("Pending")} ₹{list.reduce((a, b) => a + pendingOf(b), 0)}</span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                        <div>
                          <div className="text-sm font-extrabold text-brand-navy mb-2">{L("Pending list")}</div>
                          {pendingList.length === 0 ? <p className="text-xs text-slate-500">{L("Nothing pending. All accounts are clear.")}</p> : (
                            <div className="space-y-1.5">
                              {pendingList.map((b) => (
                                <div key={b.id} className="flex flex-wrap gap-x-3 gap-y-1 text-xs bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                                  <span className="font-bold text-slate-800">{b.passengerName}</span>
                                  <span>{b.passengerPhone}</span>
                                  <span>{b.originId} → {b.destinationId}</span>
                                  <span className="font-extrabold text-amber-800">{L("Pending")} ₹{pendingOf(b)}</span>
                                  {b.passengerPhone && <a className="font-bold text-[#008CFF]" href={"tel:" + b.passengerPhone}>{L("Call")}</a>}
                                  {b.passengerPhone && <a className="font-bold text-emerald-700" target="_blank" rel="noreferrer" href={"https://wa.me/91" + String(b.passengerPhone).replace(/\D/g, "").slice(-10)}>{L("WhatsApp")}</a>}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="grid sm:grid-cols-2 gap-4">
                          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                            <div className="text-sm font-extrabold text-brand-navy">{L("Expenses & net earning")}</div>
                            <div className="text-xs">{L("Collected")} ₹{totalCollected} · {L("Expenses")} ₹{totalExpenses} · <span className="font-extrabold text-emerald-700">{L("Net")} ₹{totalCollected - totalExpenses}</span></div>
                            {expensesInRange.slice(0, 5).map((x, i) => <div key={i} className="text-xs text-slate-600">{x.date} · {x.label} · ₹{x.amount}</div>)}
                            <div className="flex gap-2">
                              <input value={expenseLabel} onChange={(e) => setExpenseLabel(e.target.value)} placeholder={L("Diesel / Toll")} className="flex-1 min-w-0 border border-slate-300 rounded-lg px-2 py-1.5 text-xs" />
                              <input value={expenseAmount} onChange={(e) => setExpenseAmount(e.target.value)} placeholder="₹" type="number" className="w-24 border border-slate-300 rounded-lg px-2 py-1.5 text-xs" />
                              <button type="button" className="bg-brand-navy text-white text-xs font-bold px-3 rounded-lg" onClick={async () => {
                                const amount = Number(expenseAmount) || 0;
                                if (!expenseLabel || !amount) return;
                                try {
                                  await addOperatorExpense(currentUser.id, { label: expenseLabel, amount, date: new Date().toISOString().slice(0, 10) });
                                  setCollectionExpenses(await getOperatorExpenses(currentUser.id).catch(() => collectionExpenses));
                                  setExpenseLabel(""); setExpenseAmount("");
                                  showToast(L("Expense saved."), "success");
                                } catch { showToast(L("Could not save expense."), "error"); }
                              }}>{L("Add")}</button>
                            </div>
                          </div>
                          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                            <div className="text-sm font-extrabold text-brand-navy">{L("Last 7 days collection")}</div>
                            <div className="flex items-end gap-2 h-24">
                              {Array.from({ length: 7 }, (_, i) => {
                                const day = new Date(Date.now() - (6 - i) * 86400000).toISOString().slice(0, 10);
                                const val = myBookings.filter((b) => String(b.bookingTime || "").slice(0, 10) === day).reduce((a, b) => a + collectedOf(b), 0);
                                const max = Math.max(1, ...Array.from({ length: 7 }, (_, j) => myBookings.filter((b) => String(b.bookingTime || "").slice(0, 10) === new Date(Date.now() - (6 - j) * 86400000).toISOString().slice(0, 10)).reduce((a, b) => a + collectedOf(b), 0)));
                                return (
                                  <div key={day} className="flex-1 flex flex-col items-center gap-1">
                                    <span className="text-[10px] font-bold text-slate-600">₹{val}</span>
                                    <div className="w-full bg-[#008CFF] rounded-t" style={{ height: Math.max(4, (val / max) * 64) + "px" }}></div>
                                    <span className="text-[10px] text-slate-500">{day.slice(5)}</span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                        <div className="grid sm:grid-cols-3 gap-4">
                          {[[L("Route-wise collection"), groupSum((b) => b.originId + " → " + b.destinationId)],
                            [L("Vehicle-wise collection"), groupSum((b) => trips.find((x) => x.id === b.tripId)?.regNo || b.tripId)],
                            [L("Driver-wise collection"), groupSum((b) => trips.find((x) => x.id === b.tripId)?.driverName || L("Not assigned"))]].map(([title, rows]) => (
                            <div key={title} className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
                              <div className="text-sm font-extrabold text-brand-navy">{title}</div>
                              {rows.length === 0 ? <p className="text-xs text-slate-500">{L("No data.")}</p> : rows.map(([k, v]) => (
                                <div key={k} className="flex justify-between text-xs"><span className="font-semibold text-slate-700">{k}</span><span className="font-extrabold">₹{v}</span></div>
                              ))}
                            </div>
                          ))}
                        </div>
                        <div className="grid sm:grid-cols-2 gap-4">
                          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-xs">
                            <div className="text-sm font-extrabold text-brand-navy">{L("Daily cash closing")}</div>
                            {(() => {
                              const today = new Date().toISOString().slice(0, 10);
                              const key = "cs-closing-" + currentUser?.id + "-" + today;
                              const closed = (() => { try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; } })();
                              const todayCollected = myBookings.filter((b) => String(b.bookingTime || "").slice(0, 10) === today).reduce((a, b) => a + collectedOf(b), 0);
                              return closed ? (
                                <div>{L("Closed for today:")} <span className="font-extrabold">₹{closed.amount}</span> · {closed.at}</div>
                              ) : (
                                <div className="flex items-center gap-2">
                                  <span>{L("Today collected")} ₹{todayCollected}</span>
                                  <button type="button" className="bg-brand-navy text-white font-bold px-3 py-1.5 rounded-lg" onClick={() => { localStorage.setItem(key, JSON.stringify({ amount: todayCollected, at: new Date().toLocaleTimeString() })); showToast(L("Today's collection closed."), "success"); setCollectionRange("TODAY"); }}>{L("Close today")}</button>
                                </div>
                              );
                            })()}
                            <div>{L("Advance collected")} ₹{inRange.reduce((a, b) => a + (b.paymentMode !== "CASH" || b.cashCollected || b.operatorReportedCollected ? Number(b.advancePaid) || 0 : 0), 0)} · {L("Balance collected")} ₹{inRange.reduce((a, b) => a + (b.operatorReportedCollected ? Number(b.balanceDue) || 0 : 0), 0)}</div>
                            <div>{L("Cancelled booking loss")} ₹{bookings.filter((b) => b.operatorId === currentUser?.id && b.status === "CANCELLED").reduce((a, b) => a + (Number(b.totalFare) || 0), 0)}</div>
                          </div>
                          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-xs">
                            <div className="text-sm font-extrabold text-brand-navy">{L("Driver cash handover")}</div>
                            {groupSum((b) => trips.find((x) => x.id === b.tripId)?.driverName || L("Not assigned")).map(([driver, amount]) => {
                              const key = "cs-handover-" + currentUser?.id + "-" + driver;
                              const given = Number(localStorage.getItem(key) || 0);
                              return (
                                <div key={driver} className="flex flex-wrap items-center gap-2">
                                  <span className="font-bold">{driver}</span>
                                  <span>{L("Collected")} ₹{amount}</span>
                                  <span>{L("Given to operator")} ₹{given}</span>
                                  <span className="font-extrabold text-amber-700">{L("With driver")} ₹{Math.max(0, amount - given)}</span>
                                  <button type="button" className="text-[#008CFF] font-bold" onClick={() => { const v = Number(window.prompt(L("Amount given by driver (₹)")) || 0); if (v > 0) { localStorage.setItem(key, String(given + v)); setCollectionRange(collectionRange); showToast(L("Handover saved."), "success"); } }}>{L("Record handover")}</button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-xs">
                          <div className="text-sm font-extrabold text-brand-navy">{L("UTR pending — confirm payment")}</div>
                          {bookings.filter((b) => b.operatorId === currentUser?.id && b.status === "PENDING_VERIFICATION").length === 0 ? (
                            <p className="text-slate-500">{L("No UTR pending.")}</p>
                          ) : bookings.filter((b) => b.operatorId === currentUser?.id && b.status === "PENDING_VERIFICATION").map((b) => (
                            <div key={b.id} className="flex flex-wrap items-center gap-2 bg-white border border-amber-200 rounded-lg px-3 py-2">
                              <span className="font-bold">{b.passengerName}</span><span>{b.passengerPhone}</span>
                              <span>UTR {b.utr}</span><span className="font-extrabold">₹{b.advancePaid}</span>
                              <button type="button" className="bg-emerald-600 text-white font-bold px-3 py-1.5 rounded-lg" onClick={() => handleDecideUpiPayment(b.id, "CONFIRM")}>{L("Confirm")}</button>
                              <button type="button" className="bg-rose-600 text-white font-bold px-3 py-1.5 rounded-lg" onClick={() => handleDecideUpiPayment(b.id, "REJECT")}>{L("Reject")}</button>
                            </div>
                          ))}
                        </div>
                        <div className="grid sm:grid-cols-3 gap-4 text-xs">
                          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1">
                            <div className="text-sm font-extrabold text-brand-navy">{L("Best route & day")}</div>
                            <div>{groupSum((b) => b.originId + " → " + b.destinationId)[0] ? groupSum((b) => b.originId + " → " + b.destinationId)[0][0] + " · ₹" + groupSum((b) => b.originId + " → " + b.destinationId)[0][1] : L("No data.")}</div>
                            <div>{L("This week vs last week:")} {(() => {
                              const sumDays = (from, to) => myBookings.filter((b) => { const t = Date.parse(String(b.bookingTime || "").replace(" ", "T")) || 0; return Date.now() - t >= from * 86400000 && Date.now() - t < to * 86400000; }).reduce((a, b) => a + collectedOf(b), 0);
                              const cur = sumDays(0, 7); const prev = sumDays(7, 14);
                              return "₹" + cur + " vs ₹" + prev + (prev ? " (" + Math.round(((cur - prev) / prev) * 100) + "%)" : "");
                            })()}</div>
                          </div>
                          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1">
                            <div className="text-sm font-extrabold text-brand-navy">{L("Expense categories")}</div>
                            {Object.entries(expensesInRange.reduce((map, x) => { map[x.label] = (map[x.label] || 0) + (Number(x.amount) || 0); return map; }, {})).map(([k, v]) => (
                              <div key={k} className="flex justify-between"><span>{k}</span><span className="font-extrabold">₹{v}</span></div>
                            ))}
                            <button type="button" className="text-[#008CFF] font-bold" onClick={() => window.print()}>{L("Print collection")}</button>
                          </div>
                        </div>
                        <div className="grid sm:grid-cols-3 gap-4 text-xs">
                          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                            <div className="text-sm font-extrabold text-brand-navy mb-1">{L("Seat occupancy")}</div>
                            {seatsBooked} / {seatsTotal} {L("seats booked")}{seatsTotal ? " (" + Math.round((seatsBooked / seatsTotal) * 100) + "%)" : ""}
                          </div>
                          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                            <div className="text-sm font-extrabold text-brand-navy mb-1">{t("tripFee.title")}</div>
                            {publishFeeNote(currentUser.id)}
                          </div>
                          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1">
                            <div className="text-sm font-extrabold text-brand-navy">{L("Refunds")}</div>
                            {refundList.length === 0 ? L("No refunds.") : refundList.map((b) => <div key={b.id}>{b.passengerName} · ₹{b.refundAmount}</div>)}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
          </div>
        )}

        {/* Add Vehicle page: opened from the top toolbar, shows all
            vehicle fields (14 Dec 2026). */}
        {currentUser?.role === "OPERATOR" && currentView === "VEHICLES" && (
          <div className="space-y-6">
              {/* Multiple-vehicle registration: each submission enters the admin review queue. */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 cursor-pointer" >
                  <div>
                    <h3 className="text-lg font-bold text-brand-navy">
                      <i className="fa-solid fa-van-shuttle text-brand-teal mr-2"></i>
                      {L("My Vehicles")}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      {L("Register more than one vehicle under this operator account. Newly added vehicles remain pending until admin review.")}
                    </p>
                  </div>
                  <button
                    type="button"
                    
                    className="text-sm font-bold bg-[#008CFF] hover:bg-[#0070D1] text-white px-4 py-2.5 rounded-full shadow-sm"
                    aria-expanded={vehiclesOpen}
                  >
                    <i className="fa-solid fa-van-shuttle mr-1.5"></i>
                    {L("Add Vehicle")}
                  </button>
                </div>
                {<>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {vehicles
                    .filter((v) => v.operatorId === currentUser?.id)
                    .map((v) => (
                      <div
                        key={v.id}
                        className="rounded-xl border border-slate-200 p-3"
                      >
                        <div className="font-bold text-sm text-slate-800">
                          {v.regNo}
                        </div>
                        <div className="text-xs text-slate-500">
                          {v.model || v.category} ·{" "}
                          {v.approvedCapacity || v.capacity} {L("seats")}
                        </div>
                        <span
                          className={
                            "inline-block mt-2 rounded-full px-2 py-1 text-xs font-bold " +
                            (v.status === "APPROVED"
                              ? "bg-emerald-100 text-emerald-800"
                              : v.status === "REJECTED"
                                ? "bg-rose-100 text-rose-800"
                                : "bg-amber-100 text-amber-800")
                          }
                        >
                          {v.status || "PENDING"}
                        </span>
                        {(() => {
                          const badge = rcVerificationBadge(v);
                          return (
                            <span
                              className={
                                "inline-block mt-2 ml-2 rounded-full px-2 py-1 text-xs font-bold " +
                                badge.cls
                              }
                            >
                              {badge.label}
                            </span>
                          );
                        })()}
                      </div>
                    ))}
                  {vehicles.filter((v) => v.operatorId === currentUser?.id)
                    .length === 0 && (
                    <p className="text-sm text-slate-500">
                      {L("No vehicles are linked to this operator account yet.")}
                    </p>
                  )}
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const regNo = formatReg(vehicleForm.regNo);
                    const year = Number(vehicleForm.year),
                      capacity = Number(vehicleForm.capacity);
                    if (!isValidReg(vehicleForm.regNo)) {
                      showToast(
                        L("Enter a valid registration number, for example UP 32 CZ 8920."),
                        "error",
                      );
                      return;
                    }
                    if (
                      vehicles.some(
                        (v) => normalizeReg(v.regNo) === normalizeReg(regNo),
                      )
                    ) {
                      showToast(
                        L("This registration number is already listed."),
                        "error",
                      );
                      return;
                    }
                    if (
                      !vehicleForm.model.trim() ||
                      !vehicleForm.rcOwner.trim() ||
                      !vehicleForm.permitNo.trim()
                    ) {
                      showToast(
                        L("Complete the vehicle model, RC owner and permit number."),
                        "error",
                      );
                      return;
                    }
                    if (
                      !(year >= 2000 && year <= new Date().getFullYear() + 1) ||
                      !(
                        Number.isInteger(capacity) &&
                        capacity >= 4 &&
                        capacity <= 7
                      )
                    ) {
                      showToast(
                        L("Check the manufacture year and seating capacity."),
                        "error",
                      );
                      return;
                    }
                    if (
                      ![
                        vehicleForm.permitValidUpto,
                        vehicleForm.fitnessValidUpto,
                        vehicleForm.insuranceValidUpto,
                      ].every(isFutureDate)
                    ) {
                      showToast(
                        L("Permit, fitness and insurance validity dates must be in the future."),
                        "error",
                      );
                      return;
                    }
                    if (!vehicleFiles.rc) {
                      showToast(L("RC photo is required. Permit, fitness and insurance are optional."), "error");
                      return;
                    }
                    let uploadedDocs = {};
                    try {
                      for (const key of ["rc", "permit", "fitness", "insurance", "vehiclePhoto"]) {
                        if (vehicleFiles[key]) uploadedDocs[key] = (await uploadOperatorDoc(currentUser.id, key === "vehiclePhoto" ? "vehicle-photo" : key, vehicleFiles[key])).url;
                      }
                    } catch {
                      showToast(L("Document upload failed. Please try again."), "error");
                      return;
                    }
                    const item = {
                      id: pendingVehId,
                      operatorId: currentUser.id,
                      operatorName:
                        currentUser.businessName ||
                        currentUser.operatorName ||
                        currentUser.fullName,
                      regNo,
                      category: vehicleForm.category,
                      model: vehicleForm.model.trim(),
                      // Colour is optional — it shows on the passenger
                      // driver & car card so they spot the right car.
                      ...(vehicleForm.colour.trim()
                        ? { colour: vehicleForm.colour.trim() }
                        : {}),
                      year,
                      approvedCapacity: capacity,
                      capacity,
                      layoutType:
                        (
                          OP_VEHICLE_TYPES.find(
                            (x) => x.label === vehicleForm.category,
                          ) || {}
                        ).layout || "car4",
                      rcOwner: vehicleForm.rcOwner.trim(),
                      permitNo: vehicleForm.permitNo.trim(),
                      permitValidUpto: vehicleForm.permitValidUpto,
                      fitnessValidUpto: vehicleForm.fitnessValidUpto,
                      insuranceValidUpto: vehicleForm.insuranceValidUpto,
                      ...(uploadedDocs.vehiclePhoto ? { vehiclePhotoUrl: uploadedDocs.vehiclePhoto } : {}),
                      documents: {
                        rc: uploadedDocs.rc || "NOT_UPLOADED",
                        fitness: uploadedDocs.fitness || "NOT_UPLOADED",
                        permit: uploadedDocs.permit || "NOT_UPLOADED",
                        insurance: uploadedDocs.insurance || "NOT_UPLOADED",
                      },
                      ...(vehicleForm.comfortTags.length
                        ? { comfortTags: vehicleForm.comfortTags }
                        : {}),
                      status: "PENDING",
                      rating: 0,
                      submittedAt: new Date().toISOString(),
                    };
                    setVehicles((prev) => [...prev, item]);
                    setVehicleForm({
                      regNo: "",
                      category: "Sedan (4 seats)",
                      model: "",
                      colour: "",
                      year: String(new Date().getFullYear()),
                      capacity: "4",
                      rcOwner: "",
                      permitNo: "",
                      permitValidUpto: "",
                      fitnessValidUpto: "",
                      insuranceValidUpto: "",
                      comfortTags: [],
                    });
                    showToast(
                      L("Vehicle submitted for admin review. It cannot publish trips until approved."),
                      "success",
                    );
                    // If the RC was verified in this form, copy the cached
                    // result onto the new vehicle document (the Worker
                    // reuses its 7-day KV cache — no second API charge).
                    // Unlike the old Cloud Function the Worker cannot write
                    // to Firestore, so the app writes the verification onto
                    // the document itself. The document is written by the
                    // cloud sync effect just after this submit, so the call
                    // is delayed slightly. Best-effort: a failure here only
                    // means the admin list shows "Not verified" until
                    // someone verifies again.
                    if (
                      rcVerify.status === "done" &&
                      rcVerify.result &&
                      normalizeReg(rcVerify.result.rcNumber) ===
                        normalizeReg(regNo)
                    ) {
                      const verifiedVehId = pendingVehId;
                      const verifiedRegNo = regNo;
                      const verifiedResult = rcVerify.result;
                      window.setTimeout(() => {
                        verifyVehicleRc(verifiedVehId, verifiedRegNo)
                          .then((fresh) => {
                            const src = fresh || verifiedResult;
                            return updateDoc(
                              doc(db, "vehicles", verifiedVehId),
                              {
                                rcVerification: {
                                  provider: src.provider,
                                  isCommercial: src.isCommercial === true,
                                  commercialConfidence: "inferred",
                                  vehicleClass: String(src.vehicleClass || ""),
                                  rcStatus: String(src.rcStatus || ""),
                                  rcNumber: String(src.rcNumber || ""),
                                  verifiedAt: String(src.verifiedAt || ""),
                                },
                              },
                            );
                          })
                          .catch(() => {});
                      }, 3000);
                    }
                    setPendingVehId(
                      "VEH-" + Date.now().toString().slice(-8),
                    );
                    setRcVerify({ status: "idle", result: null, error: null });
                  }}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 border-t border-slate-100 pt-4"
                >
                  <label className="text-xs font-bold text-slate-600">
                    {L("Registration number")}
                    <input
                      required
                      value={vehicleForm.regNo}
                      onChange={(e) => {
                        setVehicleForm((p) => ({
                          ...p,
                          regNo: e.target.value.toUpperCase(),
                        }));
                        // A changed number invalidates the previous check.
                        setRcVerify((prev) =>
                          prev.status === "idle"
                            ? prev
                            : { status: "idle", result: null, error: null },
                        );
                      }}
                      placeholder={L("UP 32 CZ 8920")}
                      className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-2.5 text-sm"
                    />
                  </label>
                  {/* RC verification (optional): checks the number against
                      VAHAN via the Cloudflare Worker — API Sathi first,
                      Way2API as fallback. Never blocks submission. */}
                  <div className="sm:col-span-2 lg:col-span-3">
                    <button
                      type="button"
                      onClick={handleVerifyRc}
                      disabled={rcVerify.status === "checking"}
                      className="rounded-xl bg-white border border-brand-teal text-brand-teal hover:bg-teal-50 font-bold px-4 py-2 text-sm disabled:opacity-50"
                    >
                      <i className="fa-solid fa-shield-halved mr-2"></i>
                      {rcVerify.status === "checking"
                        ? t("rcVerify.checking")
                        : t("rcVerify.title")}
                    </button>
                    {rcVerify.status === "done" && rcVerify.result && (
                      <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={
                              "inline-block rounded-full px-2 py-1 text-xs font-bold " +
                              (rcVerify.result.isCommercial
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-100 text-amber-800")
                            }
                          >
                            {rcVerify.result.isCommercial
                              ? t("rcVerify.commercial")
                              : t("rcVerify.personal")}
                          </span>
                          <span>
                            {t("rcVerify.vehicleClass")}:{" "}
                            <strong>
                              {rcVerify.result.vehicleClass || "—"}
                            </strong>
                          </span>
                          <span>
                            {t("rcVerify.rcStatus")}:{" "}
                            <strong>{rcVerify.result.rcStatus || "—"}</strong>
                          </span>
                        </div>
                        <div className="text-slate-500">
                          {t("rcVerify.checkedBy")}:{" "}
                          {rcVerify.result.provider === "apisathi"
                            ? L("API Sathi")
                            : L("Way2API")}
                          {" · "}
                          {t("rcVerify.verifiedOn")}:{" "}
                          {rcVerify.result.verifiedAt
                            ? new Date(
                                rcVerify.result.verifiedAt,
                              ).toLocaleString(language === "HI" ? "hi-IN" : "en-IN")
                            : "—"}
                        </div>
                        <div className="text-slate-500">
                          {t("rcVerify.inferredNote")}
                        </div>
                      </div>
                    )}
                    {rcVerify.status === "error" && (
                      <p className="mt-2 text-xs text-slate-600">
                        {rcVerify.error === "invalid"
                          ? t("rcVerify.invalid")
                          : rcVerify.error === "failed-precondition"
                            ? t("rcVerify.notConfigured")
                            : rcVerify.error === "not-found"
                              ? t("rcVerify.notFound")
                              : t("rcVerify.unavailable")}
                      </p>
                    )}
                  </div>
                  <label className="text-xs font-bold text-slate-600">
                    {L("Vehicle type")}
                    <select
                      className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-2.5 text-sm"
                      value={vehicleForm.category}
                      onChange={(e) => {
                        const type = OP_VEHICLE_TYPES.find(
                          (x) => x.label === e.target.value,
                        );
                        setVehicleForm((p) => ({
                          ...p,
                          category: e.target.value,
                          capacity: type ? String(type.seats) : p.capacity,
                        }));
                      }}
                    >
                      {OP_VEHICLE_TYPES.map((v) => (
                        <option key={v.label} value={v.label}>{L(v.label)}</option>
                      ))}
                    </select>
                  </label>
                  <div className="text-xs font-bold text-slate-600 sm:col-span-2 lg:col-span-3">
                    {L("Comfort tags")}
                    <div className="flex flex-wrap gap-2 mt-1.5">
                      {["AC", "Boot space", "CNG", "Music", "No smoking"].map(
                        (tag) => {
                          const active = vehicleForm.comfortTags.includes(tag);
                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={() =>
                                setVehicleForm((p) => ({
                                  ...p,
                                  comfortTags: active
                                    ? p.comfortTags.filter((x) => x !== tag)
                                    : [...p.comfortTags, tag],
                                }))
                              }
                              className={`px-3 py-1.5 rounded-full border text-xs font-bold ${active ? "bg-[#008CFF] text-white border-[#008CFF]" : "bg-white text-slate-600 border-slate-300 hover:border-[#008CFF]"}`}
                            >
                              {L(tag)}
                            </button>
                          );
                        },
                      )}
                    </div>
                  </div>
                  <label className="text-xs font-bold text-slate-600">
                    {L("Make / model")}
                    <input
                      required
                      value={vehicleForm.model}
                      onChange={(e) =>
                        setVehicleForm((p) => ({ ...p, model: e.target.value }))
                      }
                      className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-2.5 text-sm"
                    />
                  </label>
                  <label className="text-xs font-bold text-slate-600">
                    {L("Colour (optional — shown on the passenger driver card)")}
                    <input
                      value={vehicleForm.colour}
                      onChange={(e) =>
                        setVehicleForm((p) => ({ ...p, colour: e.target.value }))
                      }
                      className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-2.5 text-sm"
                      placeholder={L("e.g. White")}
                    />
                  </label>
                  <label className="text-xs font-bold text-slate-600">
                    {L("Manufacture year")}
                    <input
                      required
                      type="number"
                      min="2000"
                      max={new Date().getFullYear() + 1}
                      value={vehicleForm.year}
                      onChange={(e) =>
                        setVehicleForm((p) => ({ ...p, year: e.target.value }))
                      }
                      className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-2.5 text-sm"
                    />
                  </label>
                  <label className="text-xs font-bold text-slate-600">
                    {L("Seating capacity")}
                    <input
                      required
                      type="number"
                      min="4"
                      max="7"
                      value={vehicleForm.capacity}
                      onChange={(e) =>
                        setVehicleForm((p) => ({
                          ...p,
                          capacity: e.target.value,
                        }))
                      }
                      className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-2.5 text-sm"
                    />
                  </label>
                  <label className="text-xs font-bold text-slate-600">
                    {L("Registered RC owner")}
                    <input
                      required
                      value={vehicleForm.rcOwner}
                      onChange={(e) =>
                        setVehicleForm((p) => ({
                          ...p,
                          rcOwner: e.target.value,
                        }))
                      }
                      className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-2.5 text-sm"
                    />
                  </label>
                  <label className="text-xs font-bold text-slate-600">
                    {L("Permit number")}
                    <input
                      required
                      value={vehicleForm.permitNo}
                      onChange={(e) =>
                        setVehicleForm((p) => ({
                          ...p,
                          permitNo: e.target.value,
                        }))
                      }
                      className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-2.5 text-sm"
                    />
                  </label>
                  <label className="text-xs font-bold text-slate-600">
                    {L("Permit valid until")}
                    <input
                      required
                      type="date"
                      value={vehicleForm.permitValidUpto}
                      onChange={(e) =>
                        setVehicleForm((p) => ({
                          ...p,
                          permitValidUpto: e.target.value,
                        }))
                      }
                      className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-2.5 text-sm"
                    />
                  </label>
                  <label className="text-xs font-bold text-slate-600">
                    {L("Fitness valid until")}
                    <input
                      required
                      type="date"
                      value={vehicleForm.fitnessValidUpto}
                      onChange={(e) =>
                        setVehicleForm((p) => ({
                          ...p,
                          fitnessValidUpto: e.target.value,
                        }))
                      }
                      className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-2.5 text-sm"
                    />
                  </label>
                  <label className="text-xs font-bold text-slate-600">
                    {L("Insurance valid until")}
                    <input
                      required
                      type="date"
                      value={vehicleForm.insuranceValidUpto}
                      onChange={(e) =>
                        setVehicleForm((p) => ({
                          ...p,
                          insuranceValidUpto: e.target.value,
                        }))
                      }
                      className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-2.5 text-sm"
                    />
                  </label>
                  {[["vehiclePhoto", L("Vehicle photo (optional)")], ["rc", L("RC photo (required)")], ["permit", L("Permit photo (optional)")], ["fitness", L("Fitness photo (optional)")], ["insurance", L("Insurance photo (optional)")]].map(([key, label]) => (
                    <div key={key} className="text-xs font-bold text-slate-600">{label}
                      <div className="mt-1 flex gap-2">
                        <button type="button" onClick={() => openCameraScan(key)} className="flex-1 text-center bg-brand-navy text-white font-bold px-3 py-2.5 rounded-xl">
                          <i className="fa-solid fa-camera mr-1.5"></i>{L("Scan")}
                        </button>
                        <label className="flex-1 text-center cursor-pointer bg-white border border-slate-300 text-slate-700 font-bold px-3 py-2.5 rounded-xl">
                          <i className="fa-solid fa-upload mr-1.5"></i>{L("Upload")}
                          <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0] || null; setVehicleFiles({ ...vehicleFiles, [key]: f }); if (key === "rc") handleRcOcr(f); }} />
                        </label>
                      </div>
                      {vehicleFiles[key] && <span className="block mt-1 text-emerald-700 font-semibold">{vehicleFiles[key].name}</span>}
                    </div>
                  ))}
                  {scanTarget && ["vehiclePhoto", "rc", "permit", "fitness", "insurance"].includes(scanTarget) && (
                    <div className="fixed inset-0 z-50 bg-black/80 flex flex-col items-center justify-center p-4 gap-4">
                      <video ref={scanVideoRef} autoPlay playsInline className="max-w-full max-h-[70vh] rounded-2xl bg-black" />
                      <div className="flex gap-3">
                        <button type="button" onClick={captureCameraScan} className="bg-[#008CFF] text-white font-bold px-6 py-3 rounded-full"><i className="fa-solid fa-camera mr-2"></i>{L("Capture photo")}</button>
                        <button type="button" onClick={closeCameraScan} className="bg-white text-slate-800 font-bold px-6 py-3 rounded-full">{L("Cancel")}</button>
                      </div>
                    </div>
                  )}
                  <div className="sm:col-span-2 lg:col-span-3">
                    <p className="text-xs text-amber-700 bg-amber-50 rounded-lg p-3 mb-3">
{L("RC photo is required. Permit, fitness and insurance photos are optional.")}
                    </p>
                    <button
                      type="submit"
                      className="rounded-xl bg-brand-teal hover:bg-brand-tealDark text-white font-bold px-5 py-3"
                    >
                      <i className="fa-solid fa-plus mr-2"></i>{L("Submit additional vehicle")}
                    </button>
                  </div>
                </form>
                </>}
              </div>

              {/* Publish a trip: only vehicles approved for this operator are selectable */}
            {/* Add Driver fields on the Add Vehicle page (14 Dec 2026). */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm space-y-4">
              <div>
                <h3 className="text-lg font-bold text-brand-navy">
                  <i className="fa-solid fa-id-card text-brand-teal mr-2"></i>
                  {L("Add Driver")}
                </h3>
                <p className="text-xs text-slate-500 mt-1">{L("Add your driver here. After identity approval, the driver will appear in the Approved driver list while adding a trip.")}</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="text-xs font-bold text-slate-600">{L("Driver name")}
                  <input value={driverForm.name} onChange={(e) => setDriverForm({ ...driverForm, name: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm" placeholder={L("Full name")} />
                </label>
                <label className="text-xs font-bold text-slate-600">{L("Driver phone")}
                  <input value={driverForm.phone} onChange={(e) => setDriverForm({ ...driverForm, phone: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm" placeholder="9876543210" />
                </label>
                <label className="text-xs font-bold text-slate-600">{L("Licence number")}
                  <input value={driverForm.licenceNo} onChange={(e) => setDriverForm({ ...driverForm, licenceNo: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm" placeholder="UP32 20240001234" />
                </label>
                <label className="text-xs font-bold text-slate-600">{L("Experience (years) (optional)")}
                  <input value={driverForm.experience} onChange={(e) => setDriverForm({ ...driverForm, experience: e.target.value })} type="number" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm" placeholder="5" />
                </label>
                <label className="text-xs font-bold text-slate-600">{L("Date of birth")}
                  <input value={driverForm.dob} onChange={(e) => setDriverForm({ ...driverForm, dob: e.target.value })} type="date" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm" />
                </label>
                <label className="text-xs font-bold text-slate-600">{L("Name on driving licence")}
                  <input value={driverForm.dlName} onChange={(e) => setDriverForm({ ...driverForm, dlName: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm" placeholder={L("As printed on the licence")} />
                </label>
                <label className="text-xs font-bold text-slate-600">{L("Issuing RTO")}
                  <input value={driverForm.dlRto} onChange={(e) => setDriverForm({ ...driverForm, dlRto: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm" placeholder="RTO Lucknow" />
                </label>
                <label className="text-xs font-bold text-slate-600">{L("Licence class")}
                  <select value={driverForm.dlType} onChange={(e) => setDriverForm({ ...driverForm, dlType: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm bg-white">
                    <option value="LMV-TR">LMV Transport (commercial car)</option>
                    <option value="LMV">LMV</option>
                  </select>
                </label>
                <label className="text-xs font-bold text-slate-600">{L("Licence valid until")}
                  <input value={driverForm.dlValidUpto} onChange={(e) => setDriverForm({ ...driverForm, dlValidUpto: e.target.value })} type="date" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm" />
                </label>
                <label className="text-xs font-bold text-slate-600">{L("PSV badge number")}
                  <input value={driverForm.psvBadge} onChange={(e) => setDriverForm({ ...driverForm, psvBadge: e.target.value.toUpperCase() })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm" placeholder={L("Public service vehicle badge")} />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[["dlFront", L("Licence front photo")], ["dlBack", L("Licence back photo")], ["photo", L("Driver photo")]].map(([key, label]) => (
                  <div key={key} className="text-xs font-bold text-slate-600">{label}
                    <div className="mt-1 flex gap-2">
                      <button type="button" onClick={() => openCameraScan(key)} className="flex-1 text-center bg-brand-navy text-white font-bold px-3 py-2.5 rounded-xl">
                        <i className="fa-solid fa-camera mr-1.5"></i>{L("Scan")}
                      </button>
                      <label className="flex-1 text-center cursor-pointer bg-white border border-slate-300 text-slate-700 font-bold px-3 py-2.5 rounded-xl">
                        <i className="fa-solid fa-upload mr-1.5"></i>{L("Upload")}
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0] || null; setDriverFiles({ ...driverFiles, [key]: f }); if (key === "dlFront" || key === "dlBack") handleLicenceOcr(f); }} />
                      </label>
                    </div>
                    {driverFiles[key] && <span className="block mt-1 text-emerald-700 font-semibold">{driverFiles[key].name}</span>}
                  </div>
                ))}
              </div>
              {driverOcrStatus === "reading" && <p className="text-xs font-bold text-[#008CFF]">{L("Reading licence photo…")}</p>}
              {driverOcrStatus === "done" && <p className="text-xs font-bold text-emerald-700">{L("Licence photo read. Fields auto-filled — please check once.")}</p>}
              {driverOcrDetail && <p className="text-xs font-semibold text-slate-500">{driverOcrDetail}</p>}
              {scanTarget && (
                <div className="fixed inset-0 z-50 bg-black/80 flex flex-col items-center justify-center p-4 gap-4">
                  <video ref={scanVideoRef} autoPlay playsInline className="max-w-full max-h-[70vh] rounded-2xl bg-black" />
                  <div className="flex gap-3">
                    <button type="button" onClick={captureCameraScan} className="bg-[#008CFF] text-white font-bold px-6 py-3 rounded-full"><i className="fa-solid fa-camera mr-2"></i>{L("Capture photo")}</button>
                    <button type="button" onClick={closeCameraScan} className="bg-white text-slate-800 font-bold px-6 py-3 rounded-full">{L("Cancel")}</button>
                  </div>
                </div>
              )}
              <button
                type="button"
                disabled={driverSubmitting}
                className="bg-[#008CFF] hover:bg-[#0070D1] disabled:opacity-60 text-white text-sm font-bold px-5 py-2.5 rounded-full shadow-sm"
                onClick={async () => {
                  if (driverSubmitting) return;
                  if (!driverForm.name.trim() || !driverForm.phone.trim()) { showToast(L("Driver name and phone are required."), "error"); return; }
                  if (driverForm.dlValidUpto && driverForm.dlValidUpto < new Date().toISOString().slice(0, 10)) { showToast(L("Driving licence has expired."), "error"); return; }
                  if (!driverFiles.dlFront || !driverFiles.dlBack || !driverFiles.photo) { showToast(L("Upload licence front photo, licence back photo and driver photo."), "error"); return; }
                  setDriverSubmitting(true);
                  try {
                    const [dlFront, dlBack, driverPhoto] = await Promise.all([
                      uploadOperatorDoc(currentUser.id, "dl-front", driverFiles.dlFront),
                      uploadOperatorDoc(currentUser.id, "dl-back", driverFiles.dlBack),
                      uploadOperatorDoc(currentUser.id, "driver-photo", driverFiles.photo),
                    ]);
                    const applicationId = "DRV-" + Date.now();
                    await setDoc(doc(db, "driverApplications", applicationId), {
                      operatorId: currentUser.id,
                      operatorName: currentUser.businessName || currentUser.fullName || "",
                      name: driverForm.name.trim(), phone: driverForm.phone.trim(), role: "Driver",
                      licenceNo: driverForm.licenceNo.trim().toUpperCase(), dlName: driverForm.dlName.trim(),
                      dlRto: driverForm.dlRto.trim(), dlType: driverForm.dlType, dlValidUpto: driverForm.dlValidUpto,
                      psvBadge: driverForm.psvBadge.trim(), dob: driverForm.dob, experience: driverForm.experience,
                      dlFrontUrl: dlFront.url, dlBackUrl: dlBack.url, photo: driverPhoto.url,
                      status: "PENDING", identityApproved: false, submittedAt: new Date().toISOString(),
                    });
                    await addOperatorStaff(currentUser.id, { applicationId, dlFrontUrl: dlFront.url, dlBackUrl: dlBack.url, photo: driverPhoto.url, name: driverForm.name.trim(), phone: driverForm.phone.trim(), role: "Driver", licenceNo: driverForm.licenceNo.trim().toUpperCase(), experience: driverForm.experience, dob: driverForm.dob, dlName: driverForm.dlName.trim(), dlRto: driverForm.dlRto.trim(), dlType: driverForm.dlType, dlValidUpto: driverForm.dlValidUpto, psvBadge: driverForm.psvBadge.trim(), });
                    setOperatorStaffList(await getOperatorStaff(currentUser.id).catch(() => operatorStaffList));
                    setDriverForm({ name: "", phone: "", dob: "", dlName: "", licenceNo: "", dlRto: "", dlType: "LMV-TR", dlValidUpto: "", psvBadge: "", experience: "" });
                    setDriverFiles({ dlFront: null, dlBack: null, photo: null });
                    showToast(L("Driver added. Identity approval is pending."), "success");
                  } catch { showToast(L("Could not save driver."), "error"); } finally { setDriverSubmitting(false); }
                }}
              >
                {driverSubmitting ? L("Adding…") : L("Add Driver")}
              </button>
              {operatorStaffList.filter((x) => /driver/i.test(x.role || "")).length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {operatorStaffList.filter((x) => /driver/i.test(x.role || "")).map((d, i) => (
                    <div key={d.id || i} className="rounded-xl border border-slate-200 p-3">
                      {d.photo && <img src={d.photo} alt={d.name} className="w-12 h-12 rounded-full object-cover mb-2" />}
                      <div className="font-bold text-sm text-slate-800">{d.name}</div>
                      <div className="text-xs text-slate-500">{d.phone}{d.licenceNo ? " · " + d.licenceNo : ""}</div>
                      {(() => { const app = driverApplications.find((x) => x.id === d.applicationId); const approved = app?.status === "APPROVED" && app?.identityApproved === true; const rejected = app?.status === "REJECTED"; return (
                      <span className={`inline-block mt-1 text-[11px] font-bold px-2 py-0.5 rounded-full ${approved ? "bg-emerald-100 text-emerald-800" : rejected ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"}`}>
                        {approved ? L("Identity approved") : rejected ? L("Identity rejected") : L("Identity approval pending")}
                      </span> ); })()}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* =========================================================================
                VIEW 7: ADMINISTRATOR CONTROL DASHBOARD
            ========================================================================== */}
        {isAdminVerified && !adminCheckLoading && currentView === "ADMIN_DASH" && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">{L("Total bookings (excluding cancelled)")}</p>
                  <p className="text-2xl font-black text-slate-900">
                    {bookings.filter((b) => b?.status !== "CANCELLED").length}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">
                    {L("Vehicles pending review")}
                  </p>
                  <p className="text-2xl font-black text-amber-700">
                    {vehicles.filter((v) => v?.status === "PENDING").length}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">{L("Open SOS incidents")}</p>
                  <p className="text-2xl font-black text-rose-700">
                    {adminSosState === "ready"
                      ? adminSosIncidents.filter((i) => i.status !== "RESOLVED").length
                      : adminSosState === "error"
                        ? L("Could not load")
                        : "…"}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">{L("Open support tickets")}</p>
                  <p className="text-2xl font-black text-teal-700">
                    {
                      supportTickets.filter((t) => t?.status !== "RESOLVED")
                        .length
                    }
                  </p>
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <h3 className="text-lg font-extrabold text-brand-navy">{L("Driver approval")}</h3>
                <p className="text-xs text-slate-500 mt-1 mb-4">{L("Check licence front, licence back and driver photo, then approve or reject.")}</p>
                {driverApplications.filter((d) => d.status === "PENDING").length === 0 ? (
                  <p className="text-sm text-slate-500">{L("No pending driver applications.")}</p>
                ) : (
                  <div className="space-y-4">
                    {driverApplications.filter((d) => d.status === "PENDING").map((d) => (
                      <div key={d.id} className="border border-slate-200 rounded-xl p-4 space-y-3">
                        <div className="flex flex-wrap items-center gap-3">
                          {d.photo && <img src={d.photo} alt={d.name} className="w-14 h-14 rounded-full object-cover" />}
                          <div>
                            <div className="font-extrabold text-slate-800">{d.name}</div>
                            <div className="text-xs text-slate-500">{d.phone} · {L("Operator")}: {d.operatorName}</div>
                            <div className="text-xs text-slate-500">{L("Licence")} {d.licenceNo} · {d.dlType} · {L("Valid until")} {d.dlValidUpto} · {d.dlRto}</div>
                            <div className="text-xs text-slate-500">{L("Name on licence")}: {d.dlName} · DOB {d.dob} · PSV {d.psvBadge || "—"}</div>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {d.dlFrontUrl && <a href={d.dlFrontUrl} target="_blank" rel="noreferrer"><img src={d.dlFrontUrl} alt={L("Licence front")} className="w-full rounded-xl border border-slate-200" /><span className="text-xs font-bold text-[#008CFF]">{L("Licence front")}</span></a>}
                          {d.dlBackUrl && <a href={d.dlBackUrl} target="_blank" rel="noreferrer"><img src={d.dlBackUrl} alt={L("Licence back")} className="w-full rounded-xl border border-slate-200" /><span className="text-xs font-bold text-[#008CFF]">{L("Licence back")}</span></a>}
                        </div>
                        <div className="flex gap-2">
                          <button type="button" className="bg-emerald-600 text-white text-sm font-bold px-4 py-2 rounded-full" onClick={() => handleDriverDecision(d, true)}>{L("Approve")}</button>
                          <button type="button" className="bg-rose-600 text-white text-sm font-bold px-4 py-2 rounded-full" onClick={() => askAdminConfirm({
                            title: L("Reject this driver?"),
                            message: L("Driver {0} will be marked rejected and cannot be selected for trips.", d.name || d.id),
                            confirmLabel: L("Reject"),
                            reasonLabel: L("Reason (optional):"),
                            onConfirm: (reason) => handleDriverDecision(d, false, reason),
                          })}>{L("Reject")}</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <h3 className="text-lg font-extrabold text-brand-navy">
                  {L("Operator Access Requests")}
                </h3>
                <p className="text-xs text-slate-500 mt-1 mb-4">
                  {L("Review submitted operator details before approving. Applications are stored securely in the cloud.")}
                </p>
                {(() => {
                  const mergedRequests = [...firestoreOperatorRequests];
                  const pending = mergedRequests.filter(
                    (u) => u.role === "OPERATOR_PENDING",
                  );
                  const kv = (k, v) => (
                    <div className="flex justify-between gap-3">
                      <span className="text-slate-500 shrink-0">{k}</span>
                      <span className="font-bold text-slate-800 text-right break-all">
                        {v || "—"}
                      </span>
                    </div>
                  );
                  const expiry = (iso) =>
                    iso ? (isFutureDate(iso) ? iso : L("{0} (expired)", iso)) : "—";
                  return pending.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      {L("No pending operator requests.")}
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {pending.map((u) => {
                        const p = u.operatorProfile;
                        // Older applications carry identity/licence/vehicle;
                        // new account-only ones have none of those keys.
                        const hasFullProfile = Boolean(
                          p && p.licence && p.identity && p.vehicle,
                        );
                        const dl = OP_DL_TYPES.find(
                          (t) => t.id === (p && p.licence && p.licence.type),
                        );
                        return (
                          <div
                            key={u.id}
                            className="border border-slate-200 rounded-xl p-4 space-y-4"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                              <div>
                                <div className="font-bold text-sm text-slate-800">
                                  {(p && p.businessName) || u.fullName}
                                </div>
                                <div className="text-xs text-slate-500">
                                  {u.fullName} • {u.email} • {u.phone}
                                </div>
                              </div>
                              <span className="self-start text-xs font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded">
                                {L("PENDING REVIEW")}
                              </span>
                            </div>
                            {hasFullProfile ? (
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                                <div className="space-y-1.5">
                                  <div className="font-extrabold text-brand-navy text-xs">
                                    {L("Identity and licence")}
                                  </div>
                                  {kv(L("Driving licence"), p.licence.number)}
                                  {kv(
                                    L("Name on licence"),
                                    p.licence.nameOnLicence,
                                  )}
                                  {kv(L("Class"), dl ? dl.id : p.licence.type)}
                                  {kv(L("RTO"), p.licence.rto)}
                                  {kv(
                                    L("Valid until"),
                                    expiry(p.licence.validUpto),
                                  )}
                                  {kv(L("PSV badge"), p.licence.psvBadge)}
                                  {kv(L("Date of birth"), p.identity.dob)}
                                  {kv(
                                    L("Aadhaar"),
                                    "XXXX XXXX " +
                                      p.identity.aadhaarLast4 +
                                      (p.identity.aadhaarVerificationMode ===
                                      "DEMO"
                                        ? L(" (demo OTP)")
                                        : L(" (verified)")),
                                  )}
                                </div>
                                <div className="space-y-1.5">
                                  <div className="font-extrabold text-brand-navy text-xs">
                                    {L("Vehicle")}
                                  </div>
                                  {kv(L("Registration"), p.vehicle.regNo)}
                                  {kv(L("Type"), L(p.vehicle.category))}
                                  {kv(
                                    L("Model"),
                                    p.vehicle.model +
                                      " (" +
                                      p.vehicle.year +
                                      ")",
                                  )}
                                  {kv(L("Seats on RC"), p.vehicle.capacity)}
                                  {kv(L("RC owner"), p.vehicle.rcOwner)}
                                  {kv(L("Permit"), p.vehicle.permitNo)}
                                  {kv(
                                    L("Permit until"),
                                    expiry(p.vehicle.permitValidUpto),
                                  )}
                                  {kv(
                                    L("Fitness until"),
                                    expiry(p.vehicle.fitnessValidUpto),
                                  )}
                                  {kv(
                                    L("Insurance until"),
                                    expiry(p.vehicle.insuranceValidUpto),
                                  )}
                                </div>
                                <div className="space-y-1.5">
                                  <div className="font-extrabold text-brand-navy text-xs">
                                    {L("Documents uploaded")}
                                  </div>
                                  {Object.keys(OP_DOC_LABELS).map((k) =>
                                    kv(
                                      L(OP_DOC_LABELS[k]),
                                      p.documents && p.documents[k]
                                        ? p.documents[k].name
                                        : L("Missing"),
                                    ),
                                  )}
                                </div>
                              </div>
                            ) : p ? (
                              <div className="space-y-1.5 text-xs">
                                {kv(L("Business"), p.businessName)}
                                {kv(L("Name"), u.fullName)}
                                {kv(L("Email"), u.email)}
                                {kv(L("Phone"), u.phone)}
                                {kv(
                                  L("Submitted"),
                                  p.submittedAt
                                    ? new Date(p.submittedAt).toLocaleString(language === "HI" ? "hi-IN" : "en-IN")
                                    : "",
                                )}
                                <p className="text-slate-500 pt-1">
                                  {L("Account-only application: identity and vehicle details were not collected at signup. The operator adds their vehicle (with documents) from the operator portal after approval, and the vehicle goes through its own approval.")}
                                </p>
                              </div>
                            ) : (
                              <p className="text-xs text-amber-700">
                                {L("This request was made before verification was required. No licence, Aadhaar or vehicle details were submitted. Reject it and ask the applicant to apply again.")}
                              </p>
                            )}
                            <div className="flex gap-2">
                              <button
                                onClick={() => handleOperatorDecision(u, true)}
                                className="rounded-lg bg-brand-teal hover:bg-brand-tealDark text-white font-bold text-xs px-4 py-2.5"
                              >
                                {L("Approve operator")}
                              </button>
                              <button
                                onClick={() => askAdminConfirm({
                                  title: L("Reject this operator request?"),
                                  message: L("The operator request from {0} will be rejected.", u.fullName || u.email || u.id),
                                  confirmLabel: L("Reject"),
                                  reasonLabel: L("Reason for rejecting this request (shown to the applicant):"),
                                  reasonRequired: true,
                                  onConfirm: (reason) => handleOperatorDecision(u, false, reason),
                                })}
                                className="rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 font-bold text-xs px-4 py-2.5"
                              >
                                {L("Reject")}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {/* Free publishing (admin) — per-trip fee exemption toggle */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <h3 className="text-lg font-extrabold text-brand-navy">
                  {t("tripFee.adminTitle")}
                </h3>
                <p className="text-xs text-slate-500 mt-1 mb-4">
                  {t("tripFee.adminNote")}
                </p>
                {(() => {
                  const approved = firestoreOperatorRequests.filter(
                    (r) => r.status === "APPROVED",
                  );
                  if (approved.length === 0) {
                    return (
                      <p className="text-sm text-slate-500">
                        {t("tripFee.noOperators")}
                      </p>
                    );
                  }
                  return (
                    <div className="space-y-3">
                      {approved.map((r) => {
                        const operatorId = r.uid || r.id;
                        const free = isFreePublishOperator(
                          operatorStatusMap[operatorId],
                        );
                        const name =
                          r.operatorProfile?.businessName ||
                          operatorStatusMap[operatorId]?.businessName ||
                          r.fullName ||
                          operatorId;
                        return (
                          <div
                            key={operatorId}
                            className="flex flex-wrap items-center justify-between gap-3 border border-slate-200 rounded-xl p-4"
                          >
                            <div>
                              <div className="font-bold text-sm text-slate-800">{name}</div>
                              <div className="text-xs text-slate-500">
                                {free ? t("tripFee.freeOn") : t("tripFee.freeOff")}
                                {" · "}
                                {isTrialActive(operatorStatusMap[operatorId])
                                  ? t("tripFee.trialNote").replace(
                                      "{days}",
                                      String(
                                        trialDaysLeft(
                                          operatorStatusMap[operatorId],
                                        ),
                                      ),
                                    )
                                  : hasTrialStarted(operatorStatusMap[operatorId])
                                    ? t("tripFee.trialEnded")
                                    : t("tripFee.trialNotStarted")}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleResetTrial(operatorId)}
                              className="rounded-full font-bold text-xs px-4 py-2.5 text-white bg-sky-600 hover:bg-sky-700"
                            >
                              {t("tripFee.trialReset")}
                            </button>
                            <button
                              type="button"
                              onClick={() => askAdminConfirm({
                                title: L("Suspend this operator?"),
                                message: L("{0} will not be able to publish trips and their scheduled trips will be hidden from passengers.", name),
                                confirmLabel: L("Suspend operator"),
                                reasonLabel: L("Reason for suspending this operator (shown to the operator):"),
                                reasonRequired: true,
                                onConfirm: (reason) => handleOperatorSuspension(r, true, reason),
                              })}
                              className="rounded-full font-bold text-xs px-4 py-2.5 text-white bg-rose-600 hover:bg-rose-700"
                            >
                              {L("Suspend operator")}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleFreePublish(operatorId, !free)
                              }
                              aria-pressed={free}
                              className={`rounded-full font-bold text-xs px-4 py-2.5 text-white ${free ? "bg-emerald-600 hover:bg-emerald-700" : "bg-slate-400 hover:bg-slate-500"}`}
                            >
                              {free ? t("tripFee.freeOn") : t("tripFee.freeOff")}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {/* Suspended operators */}
              {firestoreOperatorRequests.some((r) => r.status === "SUSPENDED") && (
                <div className="bg-white rounded-2xl border border-rose-200 p-5 shadow-sm">
                  <h3 className="text-lg font-extrabold text-rose-700">{L("Suspended operators")}</h3>
                  <p className="text-xs text-slate-500 mt-1 mb-4">
                    {L("Suspended operators cannot publish trips and their scheduled trips are hidden from passengers.")}
                  </p>
                  <div className="space-y-3">
                    {firestoreOperatorRequests.filter((r) => r.status === "SUSPENDED").map((r) => (
                      <div key={r.uid || r.id} className="flex flex-wrap items-center justify-between gap-3 border border-rose-100 rounded-xl p-4">
                        <div>
                          <div className="font-bold text-sm text-slate-800">{r.operatorProfile?.businessName || r.fullName || r.uid || r.id}</div>
                          <div className="text-xs text-slate-500">{r.fullName} · {r.email}{r.rejectionReason ? ` · ${r.rejectionReason}` : ""}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOperatorSuspension(r, false)}
                          className="rounded-full font-bold text-xs px-4 py-2.5 text-white bg-emerald-600 hover:bg-emerald-700"
                        >
                          {L("Unsuspend operator")}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Admin Header */}
              <div className="bg-slate-900 text-white rounded-2xl p-6 shadow-md flex justify-between items-center">
                <div>
                  <span className="bg-amber-500/20 text-amber-400 font-bold px-2 py-0.5 rounded text-xs uppercase border border-amber-500/30">
                    {L("ConfirmSeats Admin Console")}
                  </span>
                  <h2 className="text-2xl font-black mt-1">
                    {L("ConfirmSeats Admin")}
                  </h2>
                  <p className="text-xs text-slate-400">
                    {L("Review operator vehicles and documents before they can publish trips.")}
                  </p>
                </div>
                <span className="text-xs bg-slate-800 text-slate-300 px-3 py-1 rounded font-mono">
                  {L("Admin")}
                </span>
              </div>

              {/* Vehicle Verification Queue */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm space-y-4 overflow-hidden">
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 cursor-pointer" onClick={() => setManifestOpen((v) => !v)}>
                  <div>
                    <h3 className="text-lg font-bold text-brand-navy">
                      {L("Vehicle Fleet Document Verification Queue")}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {L("Only vehicles with verified RC, Fitness, and Permit may be published.")}
                    </p>
                    <button
                      type="button"
                      onClick={handleMoveLegacyVehicleSecrets}
                      className="mt-2 rounded-xl bg-white border border-brand-teal text-brand-teal hover:bg-teal-50 font-bold px-3 py-1.5 text-xs"
                    >
                      {L("Move old public document links to private storage")}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {vehicles.map((veh, vehIndex) => (
                    <ErrorBoundary
                      key={veh?.id || veh?.regNo || vehIndex}
                      compact
                      label={veh?.id || veh?.regNo || ""}
                    >
                    <div
                      className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-3"
                    >
                      <div className="flex justify-between items-start">
                        <div>
                          <div className="font-extrabold text-sm text-brand-navy">
                            {veh?.regNo || "—"}
                          </div>
                          <div className="text-xs text-slate-600">
                            {veh?.operatorName || "—"}
                          </div>
                        </div>
                        <span
                          className={`text-xs font-bold px-2 py-0.5 rounded uppercase ${veh.status === "APPROVED"
                              ? "bg-emerald-100 text-emerald-800"
                              : veh.status === "PENDING"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-rose-100 text-rose-800"}`}
                        >
                          {L(veh?.status || "UNKNOWN")}
                        </span>
                      </div>

                      <div className="text-xs text-slate-500 space-y-1">
                        <div>
                          {L("Model:")} <strong>{veh?.model || "—"}</strong>
                        </div>
                        <div>
                          {L("Legal Approved Seating Capacity:")}{" "}
                          <strong className="text-brand-navy">
                            {veh?.approvedCapacity ?? veh?.capacity ?? "—"} {L("Seats")}
                          </strong>
                        </div>
                      </div>

                      {/* RC verification (VAHAN check via Cloud Function) */}
                      {(() => {
                        const badge = rcVerificationBadge(veh);
                        return (
                          <div className="text-xs text-slate-600">
                            {L("RC check:")}{" "}
                            <span
                              className={
                                "inline-block rounded-full px-2 py-1 font-bold " +
                                badge.cls
                              }
                            >
                              {badge.label}
                            </span>
                            {veh.rcVerification?.vehicleClass && (
                              <span className="ml-2">
                                {veh.rcVerification.vehicleClass}
                                {veh.rcVerification.provider === "apisathi"
                                  ? L(" · API Sathi")
                                  : veh.rcVerification.provider === "way2api"
                                    ? L(" · Way2API")
                                    : ""}
                              </span>
                            )}
                          </div>
                        );
                      })()}

                      {/* Documents: private URLs (owner/admin record) with
                          thumbnails so the admin actually sees each file
                          before deciding; missing files say so plainly. */}
                      <div className="pt-2 border-t border-slate-200 grid grid-cols-2 gap-2 text-xs">
                        {VEHICLE_DOCUMENT_KEYS.map((key) => {
                          const record = vehicleDocumentRecords[veh.id] || {};
                          const legacy = splitVehicleDocuments(veh.documents);
                          const url =
                            record.documentUrls?.[key] || legacy.urls[key] || "";
                          const status =
                            record.documentStatus?.[key] ||
                            legacy.statuses[key];
                          const label = {
                            rc: L("RC:"),
                            fitness: L("Fitness:"),
                            permit: L("Permit:"),
                            insurance: L("Insurance:"),
                          }[key];
                          const isPdf = /\.pdf(\?|$)/i.test(url);
                          return (
                            <div key={key} className="space-y-1">
                              <div className="text-slate-600">
                                {label}{" "}
                                <strong
                                  className={
                                    status === "VERIFIED"
                                      ? "text-emerald-700"
                                      : status === "REJECTED"
                                        ? "text-rose-700"
                                        : "text-amber-700"
                                  }
                                >
                                  {url
                                    ? L(status)
                                    : L("Not uploaded")}
                                </strong>
                              </div>
                              {url && !isPdf && (
                                <a href={url} target="_blank" rel="noreferrer">
                                  <img
                                    src={url}
                                    alt={label}
                                    className="h-20 w-full object-cover rounded-lg border border-slate-200"
                                    loading="lazy"
                                  />
                                </a>
                              )}
                              {url && (
                                <a
                                  href={url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-brand-teal font-bold underline"
                                >
                                  {L("View document")}
                                </a>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      {(vehicleDocumentRecords[veh.id]?.reviewedAt ||
                        veh.reviewedAt) && (
                        <div className="text-xs text-slate-500">
                          {L("Reviewed")}{" "}
                          {(() => {
                            const at =
                              vehicleDocumentRecords[veh.id]?.reviewedAt ||
                              veh.reviewedAt;
                            const date =
                              typeof at?.toDate === "function"
                                ? at.toDate()
                                : new Date(at);
                            return Number.isNaN(date.getTime())
                              ? ""
                              : date.toLocaleString(
                                  language === "HI" ? "hi-IN" : "en-IN",
                                );
                          })()}
                        </div>
                      )}

                      {/* Decision Buttons: pending gets Approve/Reject;
                          approved only Revoke; rejected shows status. */}
                      {veh.status === "PENDING" ? (
                        <div className="pt-2 flex space-x-2">
                          <button
                            onClick={() => handleAdminVehicleDecision(veh.id, true)}
                            disabled={vehicleDecisionBusyId === veh.id}
                            className="flex-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold py-1.5 rounded text-xs"
                          >
                            {L("Approve")}
                          </button>
                          <button
                            onClick={() => askAdminConfirm({
                              title: L("Reject this vehicle?"),
                              message: L("Vehicle {0} will be marked rejected. The operator must submit it again.", veh.regNo || veh.id),
                              confirmLabel: L("Reject"),
                              reasonLabel: L("Reason (optional):"),
                              onConfirm: (reason) => handleAdminVehicleDecision(veh.id, false, reason),
                            })}
                            disabled={vehicleDecisionBusyId === veh.id}
                            className="flex-1 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold py-1.5 rounded text-xs"
                          >
                            {L("Reject")}
                          </button>
                        </div>
                      ) : veh.status === "APPROVED" ? (
                        <div className="pt-2">
                          <button
                            onClick={() => askAdminConfirm({
                              title: L("Revoke approval for this vehicle?"),
                              message: L("Vehicle {0} will lose its approval and cannot be used for new trips until it is approved again.", veh.regNo || veh.id),
                              confirmLabel: L("Yes, revoke approval"),
                              reasonLabel: L("Reason (optional):"),
                              onConfirm: (reason) => handleAdminVehicleDecision(veh.id, false, reason),
                            })}
                            disabled={vehicleDecisionBusyId === veh.id}
                            className="w-full bg-white border border-rose-300 text-rose-700 hover:bg-rose-50 disabled:opacity-50 font-bold py-1.5 rounded text-xs"
                          >
                            {L("Revoke approval")}
                          </button>
                        </div>
                      ) : (
                        <p className="pt-2 text-xs font-bold text-rose-700">{L("Rejected — operator must submit the vehicle again.")}</p>
                      )}
                    </div>
                    </ErrorBoundary>
                  ))}
                </div>
              </div>

              {/* Trip control (batch 4): search, hide/restore, cancel. */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-extrabold text-brand-navy">
                      <i className="fa-solid fa-route text-brand-teal mr-2"></i>
                      {L("Trip Control")}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      {L("Hide a trip from passengers, restore it, or cancel it with its bookings.")}
                    </p>
                  </div>
                  <input
                    value={adminTripSearch}
                    onChange={(e) => setAdminTripSearch(e.target.value)}
                    placeholder={L("Search trip, operator, vehicle…")}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                {(() => {
                  const q = adminTripSearch.trim().toLowerCase();
                  const list = trips
                    .filter((tr) => !q || [tr.id, tr.operatorName, tr.regNo, tr.vehicleModel, tr.originId, tr.destinationId, tr.date, tr.status].join(" ").toLowerCase().includes(q))
                    .slice(0, 30);
                  if (list.length === 0) return <p className="text-sm text-slate-500">{L("No trips found.")}</p>;
                  return (
                    <div className="space-y-2">
                      {list.map((tr) => {
                        const liveBookings = bookings.filter((b) => b.tripId === tr.id && ["CONFIRMED", "PENDING_VERIFICATION"].includes(b.status)).length;
                        return (
                          <div key={tr.id} className="border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="text-xs">
                              <span className="font-mono font-bold">{tr.id}</span>{" "}
                              <span className="font-bold">{tr.originId} → {tr.destinationId}</span>{" "}
                              {tr.date} {tr.departureTime}
                              <div className="text-slate-500">
                                {tr.operatorName || tr.operatorId} · {tr.regNo} · {L(tr.status || "UNKNOWN")} · {liveBookings} {L("live booking(s)")}
                                {tr.adminHidden ? ` · ${L("Hidden by admin")}` : ""}
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {tr.status === "SCHEDULED" && (
                                <button type="button" className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-bold text-amber-800" onClick={() => askAdminConfirm({
                                  title: L("Hide this trip?"),
                                  message: L("Trip {0} will stop showing to passengers. Existing bookings stay as they are.", tr.id),
                                  confirmLabel: L("Hide trip"),
                                  reasonLabel: L("Reason (optional):"),
                                  onConfirm: (reason) => handleAdminTripHide(tr, true, reason),
                                })}>{L("Hide trip")}</button>
                              )}
                              {tr.status === "SUSPENDED" && tr.adminHidden && (
                                <button type="button" className="rounded-lg border border-emerald-300 px-3 py-1.5 text-xs font-bold text-emerald-800" onClick={() => handleAdminTripHide(tr, false, "")}>{L("Restore trip")}</button>
                              )}
                              {["SCHEDULED", "IN_PROGRESS"].includes(tr.status) && (
                                <button type="button" className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white" onClick={() => askAdminConfirm({
                                  title: L("Cancel this trip?"),
                                  message: L("Trip {0} and its {1} live booking(s) will be cancelled and seats released.", tr.id, liveBookings),
                                  confirmLabel: L("Cancel trip"),
                                  reasonLabel: L("Reason (shown to passengers):"),
                                  reasonRequired: true,
                                  onConfirm: (reason) => handleAdminTripCancel(tr, reason),
                                })}>{L("Cancel trip")}</button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {/* Passenger management (batch 4): block / unblock. */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-extrabold text-brand-navy">
                      <i className="fa-solid fa-user-slash text-brand-teal mr-2"></i>
                      {L("Passenger Management")}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      {L("Blocked passengers cannot make new bookings.")}
                    </p>
                  </div>
                  <input
                    value={adminPassengerSearch}
                    onChange={(e) => setAdminPassengerSearch(e.target.value)}
                    placeholder={L("Search name, phone, email…")}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                {(() => {
                  const byId = new Map();
                  for (const u of adminUsers) {
                    if (u?.id) byId.set(u.id, { id: u.id, name: u.fullName || "", phone: u.phone || "", email: u.email || "" });
                  }
                  for (const b of bookings) {
                    if (b?.passengerId && !byId.has(b.passengerId)) {
                      byId.set(b.passengerId, { id: b.passengerId, name: b.passengerName || "", phone: b.passengerPhone || "", email: b.passengerEmail || "" });
                    }
                  }
                  for (const rec of Object.values(blockedUsersMap)) {
                    if (rec?.id && !byId.has(rec.id)) {
                      byId.set(rec.id, { id: rec.id, name: rec.passengerName || "", phone: rec.passengerPhone || "", email: "" });
                    }
                  }
                  const q = adminPassengerSearch.trim().toLowerCase();
                  const list = [...byId.values()]
                    .filter((u) => !q || [u.name, u.phone, u.email, u.id].join(" ").toLowerCase().includes(q))
                    .sort((a, b) => (blockedUsersMap[b.id]?.blocked === true) - (blockedUsersMap[a.id]?.blocked === true))
                    .slice(0, 30);
                  if (list.length === 0) return <p className="text-sm text-slate-500">{L("No passengers found.")}</p>;
                  return (
                    <div className="space-y-2">
                      {list.map((u) => {
                        const blocked = blockedUsersMap[u.id]?.blocked === true;
                        return (
                          <div key={u.id} className="border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="text-xs">
                              <span className="font-bold">{u.name || u.id}</span>
                              {blocked && <span className="ml-2 bg-rose-100 text-rose-800 font-bold px-2 py-0.5 rounded-full">{L("Blocked")}</span>}
                              <div className="text-slate-500">{u.phone}{u.email ? ` · ${u.email}` : ""}</div>
                              {blocked && blockedUsersMap[u.id]?.reason && (
                                <div className="text-rose-700">{blockedUsersMap[u.id].reason}</div>
                              )}
                            </div>
                            {blocked ? (
                              <button type="button" className="rounded-lg border border-emerald-300 px-3 py-1.5 text-xs font-bold text-emerald-800" onClick={() => askAdminConfirm({
                                title: L("Unblock this passenger?"),
                                message: L("{0} will be able to book again.", u.name || u.id),
                                confirmLabel: L("Unblock"),
                                onConfirm: () => handlePassengerBlock(u, false, ""),
                              })}>{L("Unblock")}</button>
                            ) : (
                              <button type="button" className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white" onClick={() => askAdminConfirm({
                                title: L("Block this passenger?"),
                                message: L("{0} will not be able to make new bookings.", u.name || u.id),
                                confirmLabel: L("Block passenger"),
                                reasonLabel: L("Reason (shown to the passenger):"),
                                reasonRequired: true,
                                onConfirm: (reason) => handlePassengerBlock(u, true, reason),
                              })}>{L("Block passenger")}</button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {/* Booking overview for support and reconciliation; payment status is still demo-only. */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-3">
                <div>
                  <h3 className="text-lg font-extrabold text-brand-navy">
                    <i className="fa-solid fa-ticket text-brand-teal mr-2"></i>
                    {L("Booking Overview")}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    {L("Review bookings recorded in the cloud.")}
                  </p>
                  <input
                    value={adminBookingSearch}
                    onChange={(e) => setAdminBookingSearch(e.target.value)}
                    placeholder={L("Search booking, passenger, phone, trip…")}
                    className="mt-2 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                {bookings.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    {L("No bookings recorded.")}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-500">
                        <tr>
                          <th className="p-2">{L("Booking ID")}</th>
                          <th className="p-2">{L("Passenger")}</th>
                          <th className="p-2">{L("Trip")}</th>
                          <th className="p-2">{L("Seats")}</th>
                          <th className="p-2">{L("Fare")}</th>
                          <th className="p-2">{L("Status")}</th>
                          <th className="p-2">{L("Action")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {bookings
                          .filter((b) => {
                            const q = adminBookingSearch.trim().toLowerCase();
                            return !q || [b.id, b.passengerName, b.passengerPhone, b.tripId, b.status].join(" ").toLowerCase().includes(q);
                          })
                          .slice(0, 50)
                          .map((b) => (
                          <tr key={b.id}>
                            <td className="p-2 font-mono font-bold">{b.id}</td>
                            <td className="p-2">
                              {b.passengerName}
                              <div className="text-slate-400">
                                {b.passengerPhone}
                              </div>
                            </td>
                            <td className="p-2">{b.tripId}</td>
                            <td className="p-2">
                              {(Array.isArray(b.seats) ? b.seats : []).join(", ")}
                            </td>
                            <td className="p-2">₹{b.totalFare ?? "—"}</td>
                            <td className="p-2">{L(b.status || "UNKNOWN")}</td>
                            <td className="p-2">
                              {["CONFIRMED", "PENDING_VERIFICATION"].includes(b.status) && (
                                <button type="button" className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-bold text-white" onClick={() => askAdminConfirm({
                                  title: L("Cancel this booking?"),
                                  message: L("Booking {0} for {1} will be cancelled and seats released.", b.id, b.passengerName || ""),
                                  confirmLabel: L("Cancel booking"),
                                  reasonLabel: L("Reason (shown to the passenger):"),
                                  reasonRequired: true,
                                  onConfirm: (reason) => handleAdminBookingCancel(b, reason),
                                })}>{L("Cancel booking")}</button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* SOS Incident Management */}
              <div className="bg-white rounded-2xl border border-rose-200 p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-extrabold text-rose-700">
                      <i className="fa-solid fa-triangle-exclamation mr-2"></i>
                      {L("SOS & Safety Incidents")}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      {L("Review incident reports and update their status. Reports are saved to the cloud and the admin can review them from any device.")}
                    </p>
                  </div>
                  <span className="rounded-full bg-rose-50 text-rose-700 px-3 py-1 text-xs font-extrabold">
                    {adminSosState === "ready"
                      ? `${adminSosIncidents.filter((i) => i.status !== "RESOLVED").length} ${L("open")}`
                      : adminSosState === "error"
                        ? L("Could not load SOS incidents")
                        : L("Loading SOS incidents…")}
                  </span>
                </div>
                {adminSosState === "error" ? (
                  <p className="rounded-xl bg-rose-50 p-6 text-center text-sm font-bold text-rose-700">
                    {L("SOS incidents could not be loaded. Check your connection and refresh — do not assume there are none.")}
                  </p>
                ) : adminSosState !== "ready" ? (
                  <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
                    {L("Loading SOS incidents…")}
                  </p>
                ) : adminSosIncidents.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
                    {L("No SOS reports yet.")}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {adminSosIncidents.map((item) => (
                      <article
                        key={item.id}
                        className="border border-rose-100 rounded-xl p-4 space-y-2"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div>
                            <p className="font-extrabold text-slate-800">
                              {item.id} · {L(item.type)}
                            </p>
                            <p className="text-xs text-slate-500">
                              {item.userRole} · {item.userName} ·{" "}
                              {item.userPhone || item.userEmail} ·{" "}
                              {new Date(item.createdAt).toLocaleString(language === "HI" ? "hi-IN" : "en-IN")}
                            </p>
                            {item.tripId && (
                              <p className="text-xs text-slate-600">
                                {L("Trip/booking:")} {item.tripId}
                              </p>
                            )}
                            {item.location && (
                              <p className="text-xs text-slate-600">
                                {L("Location:")} {item.location}
                              </p>
                            )}
                          </div>
                          <span className="text-xs font-extrabold rounded-full px-2 py-1 bg-rose-50 text-rose-700">
                            {item.status.replace("_", " ")}
                          </span>
                        </div>
                        <p className="text-sm whitespace-pre-wrap text-slate-700">
                          {item.description}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() =>
                              handleSosStatusUpdate(item.id, "IN_PROGRESS")
                            }
                            className="rounded-lg border border-blue-300 px-3 py-2 text-xs font-bold text-blue-800"
                          >
                            {L("Mark in progress")}
                          </button>
                          <button
                            onClick={() =>
                              handleSosStatusUpdate(item.id, "RESOLVED")
                            }
                            className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white"
                          >
                            {L("Mark resolved")}
                          </button>
                          {item.userPhone && (
                            <a
                              href={
                                "tel:" + item.userPhone.replace(/[^+0-9]/g, "")
                              }
                              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700"
                            >
                              {L("Call reporter")}
                            </a>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
                  {L("SOS reports are saved securely and shown here for admin review. In a real emergency, call 112 first.")}
                </p>
              </div>

              <AdminLiveChatInbox currentUser={currentUser} language={language} L={L} showToast={showToast} />

              {/* Support Ticket Management */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-extrabold text-brand-navy">
                      <i className="fa-solid fa-headset text-brand-teal mr-2"></i>
                      {L("Passenger & Operator Support")}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      {L("Review requests, update their status and send a response to the user.")}
                    </p>
                  </div>
                  <select
                    value={supportFilter}
                    onChange={(e) => setSupportFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="ALL">{L("All requests")}</option>
                    <option value="OPEN">{L("Open")}</option>
                    <option value="IN_PROGRESS">{L("In progress")}</option>
                    <option value="RESOLVED">{L("Resolved")}</option>
                  </select>
                </div>
                {supportTickets.filter(
                  (t) => supportFilter === "ALL" || t.status === supportFilter,
                ).length === 0 ? (
                  <div className="rounded-xl bg-slate-50 p-8 text-center text-sm text-slate-500">
                    <i className="fa-regular fa-circle-check text-2xl mb-2"></i>
                    <p className="font-bold">
                      {L("No support requests in this view")}
                    </p>
                    <p className="text-xs mt-1">
                      {L("New passenger and operator requests will appear here.")}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {supportTickets
                      .filter(
                        (t) =>
                          supportFilter === "ALL" || t.status === supportFilter,
                      )
                      .map((t) => (
                        <article
                          key={t.id}
                          className="border border-slate-200 rounded-xl p-4 space-y-3"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-extrabold text-slate-800">
                                  {t.subject}
                                </span>
                                <span
                                  className={`text-xs font-extrabold rounded-full px-2 py-1 ${t.status === "RESOLVED" ? "bg-emerald-100 text-emerald-800" : t.status === "IN_PROGRESS" ? "bg-blue-100 text-blue-800" : "bg-amber-100 text-amber-800"}`}
                                >
                                  {t.status.replace("_", " ")}
                                </span>
                                <span className="text-xs font-bold uppercase rounded bg-slate-100 px-2 py-1 text-slate-600">
                                  {t.userRole}
                                </span>
                              </div>
                              <p className="text-xs text-slate-500 mt-1">
                                {t.id} · {t.userName} · {t.userEmail} ·{" "}
                                {new Date(t.createdAt).toLocaleString(language === "HI" ? "hi-IN" : "en-IN")}
                              </p>
                              <p className="text-xs text-slate-500 mt-1">
                                {L(t.category)} · {L("{0} priority", L(t.priority))}{" "}
                                {t.bookingId
                                  ? L("· Reference: {0}", t.bookingId)
                                  : ""}
                              </p>
                            </div>
                          </div>
                          <p className="text-sm text-slate-700 whitespace-pre-wrap">
                            {t.description}
                          </p>
                          {t.adminReply && (
                            <div className="bg-teal-50 rounded-lg p-3 text-sm">
                              <span className="font-bold text-teal-800">
                                {L("Previous response:")}{" "}
                              </span>
                              <span className="text-teal-900 whitespace-pre-wrap">
                                {t.adminReply}
                              </span>
                            </div>
                          )}
                          <div className="space-y-2">
                            <label className="block text-xs font-bold text-slate-600">
                              {L("Response for the user (optional):")}
                            </label>
                            <textarea
                              value={
                                t.id in supportReplyDrafts
                                  ? supportReplyDrafts[t.id]
                                  : t.adminReply || ""
                              }
                              onChange={(e) =>
                                setSupportReplyDrafts((prev) => ({
                                  ...prev,
                                  [t.id]: e.target.value,
                                }))
                              }
                              rows={3}
                              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-brand-teal"
                              placeholder={L("Write a response…")}
                            />
                            {t.id in supportReplyDrafts &&
                              supportReplyDrafts[t.id] !== (t.adminReply || "") && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSupportReplyDrafts((prev) => {
                                      const copy = { ...prev };
                                      delete copy[t.id];
                                      return copy;
                                    })
                                  }
                                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                                >
                                  {L("Cancel changes")}
                                </button>
                              )}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              onClick={() =>
                                handleSupportTicketUpdate(t.id, "OPEN")
                              }
                              className="rounded-lg border border-amber-300 px-3 py-2 text-xs font-bold text-amber-800 hover:bg-amber-50"
                            >
                              {L("Mark open")}
                            </button>
                            <button
                              onClick={() =>
                                handleSupportTicketUpdate(t.id, "IN_PROGRESS")
                              }
                              className="rounded-lg border border-blue-300 px-3 py-2 text-xs font-bold text-blue-800 hover:bg-blue-50"
                            >
                              {L("In progress / Reply")}
                            </button>
                            <button
                              onClick={() =>
                                handleSupportTicketUpdate(t.id, "RESOLVED")
                              }
                              className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                            >
                              {L("Resolve / Reply")}
                            </button>
                          </div>
                        </article>
                      ))}
                  </div>
                )}
                <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                  {L("Tickets are saved to the cloud and sync between phones and browsers. The admin reviews and replies from the support dashboard.")}
                </p>
              </div>

              {/* Audit Log Stream */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-3">
                <h3 className="text-base font-bold text-brand-navy">
                  {L("Platform Concurrency & Security Audit Trail")}
                </h3>
                <p className="text-xs text-slate-500">
                  {L("Saved permanently in the cloud — this list survives refresh and shows the latest 100 admin actions.")}
                </p>
                <div className="bg-slate-900 text-slate-200 rounded-xl p-4 font-mono text-xs max-h-60 overflow-y-auto space-y-2">
                  {auditLogState === "error" ? (
                    <p className="text-rose-300">{L("Audit log could not be loaded. Check your connection and refresh — do not assume there are no entries.")}</p>
                  ) : auditLogState !== "ready" ? (
                    <p className="text-slate-400">{L("Loading audit log…")}</p>
                  ) : auditLogs.length === 0 ? (
                    <p className="text-slate-400">{L("No admin actions recorded yet.")}</p>
                  ) : null}
                  {auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="border-b border-slate-800 pb-1 flex justify-between"
                    >
                      <div>
                        <span className="text-teal-400 font-bold">
                          [{log.time}]
                        </span>{" "}
                        <span className="text-amber-400 font-semibold">
                          &lt;{L(log.role)}&gt;
                        </span>{" "}
                        <span className="text-slate-300">{log.message}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

        {currentView === "ADMIN_DASH" &&
          currentUser &&
          !isAdminVerified &&
          !adminCheckLoading && (
            <div className="max-w-3xl mx-auto my-8 rounded-2xl border border-amber-300 bg-amber-50 p-6 text-amber-950">
              <h2 className="text-lg font-black">
                {L("Admin access is not enabled for this account")}
              </h2>
              <p className="mt-2 text-sm">
                {L("Sign in with the configured administrator account. In a production deployment, admin access must be granted using trusted server-side authorization and Firebase security rules—not an email check in browser code.")}
              </p>
            </div>
          )}

        {/* =========================================================================
                VIEW 9: POLICIES & EXPRESSWAY REGULATIONS
            ========================================================================== */}
        {currentView === "POLICIES" && (
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-5">
              <h2 className="text-2xl font-black text-brand-navy border-b border-slate-200 pb-3">
                {L("Policies & Legal")}
              </h2>

              <div className="flex flex-wrap gap-2">
                {LEGAL_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setLegalTab(tab.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${legalTab === tab.id ? "bg-[#008CFF] text-white border-[#008CFF]" : "bg-white text-slate-600 border-slate-300 hover:border-[#008CFF] hover:text-[#008CFF]"}`}
                  >
                    {L(tab.label)}
                  </button>
                ))}
              </div>

              {legalTab === "refund-policy" ? (
                <RefundPolicy onBack={() => setLegalTab("regulations")} L={L} />
              ) : legalTab === "regulations" ? (
                <>
                  <h3 className="text-lg font-bold text-brand-navy">
                    {L("Expressway Passenger & Operator Regulations")}
                  </h3>
                  <div className="space-y-4 text-xs text-slate-600 leading-relaxed">
                <div className="p-4 bg-teal-50 border border-teal-200 rounded-xl text-teal-900">
                  <h4 className="font-bold text-sm mb-1">
                    <i className="fa-solid fa-road mr-1"></i> {L("1. Lawful Boarding & De-boarding Locations Only")}
                  </h4>
                  <p>
                    {L("Boarding or stopping on expressway carriageways, acceleration ramps, or arbitrary kilometre stones is strictly prohibited by UPEIDA and Motor Vehicles Rules. All ConfirmSeats bookings take place exclusively at designated service plazas, toll hubs, and authorized passenger interchange loops.")}
                  </p>
                </div>

                <div>
                  <h4 className="font-bold text-slate-900 text-sm mb-1">
                    {L("2. The ₹20 Advance Settlement Model")}
                  </h4>
                  <p>
                    {L("For online payments, every passenger pays a flat ₹20 advance at booking time to guarantee their seat. This ₹20 belongs entirely to the vehicle driver/operator and is subtracted from the total agreed fare. The remaining balance is paid directly to the operator or driver upon boarding. Cash at boarding bookings carry no online advance — the full fare is settled with the operator at boarding.")}
                  </p>
                </div>

                <div>
                  <h4 className="font-bold text-slate-900 text-sm mb-1">
                    {L("3. Cancellation & Refund Policy")}
                  </h4>
                  <p>
                    {L("Cancellations made more than 2 hours prior to scheduled origin departure are entitled to a refund of the ₹20 advance minus a ₹10 processing fee. In the rare event of operator cancellation or vehicle breakdown, the advance is refunded 100% in full.")}
                  </p>
                </div>

                <div>
                  <h4 className="font-bold text-slate-900 text-sm mb-1">
                    {L("4. Operator Trip Fee & Commercial Terms")}
                  </h4>
                  <p>
                    {L("Publishing a trip costs a flat ₹49 per trip, including women-only trips; the return trip costs the same again. Published trips stay visible to passengers. Editing a trip is free and cancelling a trip does not refund the publish fee. Passenger booking stays completely zero-commission.")}
                  </p>
                </div>

                <div>
                  <h4 className="font-bold text-slate-900 text-sm mb-1">
                    {L("5. Operator Identity & Vehicle Verification")}
                  </h4>
                  <p>
                    {L("Operators must submit a valid driving licence with a PSV badge, an Aadhaar number, and the vehicle's RC, permit, fitness certificate and insurance before they can publish trips. Only the last 4 digits of an Aadhaar number are stored, and all details are used for verification only.")}
                  </p>
                </div>
                  </div>
                </>
              ) : (
                <LegalDocContent doc={legalTab} L={L} />
              )}
            </div>
          </div>
        )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      {isOperatorAccount ? (
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 py-2 px-3 flex items-stretch shadow-lg">
        <button
          onClick={() => setCurrentView("HOME")}
          className={`flex flex-1 flex-col items-center justify-center text-[11px] font-bold py-1 ${currentView === "HOME" ? "text-[#008CFF]" : "text-slate-500"}`}
        >
          <i className="fa-solid fa-house text-base mb-0.5"></i>
          <span>{L("Home")}</span>
        </button>
        <button
          onClick={() => {
            setCurrentView("OPERATOR_DASH");
            setTimeout(() => {
              document
                .getElementById("upcoming-trips")
                ?.scrollIntoView({ behavior: "smooth", block: "start" });
            }, 350);
          }}
          className={`flex flex-1 flex-col items-center justify-center text-[11px] font-bold py-1 ${currentView === "OPERATOR_DASH" ? "text-[#008CFF]" : "text-slate-500"}`}
        >
          <i className="fa-solid fa-car text-base mb-0.5"></i>
          <span>{L("Trip")}</span>
        </button>
        <button
          onClick={() => setShowBoardingScanner(true)}
          className="flex flex-1 flex-col items-center justify-center text-[11px] font-bold py-1 text-slate-700"
          aria-label={L("Scan passenger ticket")}
        >
          <span className="-mt-7 flex h-14 w-14 items-center justify-center rounded-full bg-[#0F172A] text-white shadow-lg shadow-slate-900/30 ring-4 ring-white">
            <i className="fa-solid fa-qrcode text-xl"></i>
          </span>
          <span className="mt-0.5">{L("Scan")}</span>
        </button>
        <button
          onClick={() => {
            setProfileForm({
              fullName: currentUser?.fullName || "",
              phone: normalizeIndianMobile(currentUser?.phone || ""),
            });
            setCurrentView("PROFILE");
          }}
          className={`flex flex-1 flex-col items-center justify-center text-[11px] font-bold py-1 ${currentView === "PROFILE" ? "text-[#008CFF]" : "text-slate-500"}`}
        >
          <i className="fa-solid fa-sliders text-base mb-0.5"></i>
          <span>{L("Profile")}</span>
        </button>
      </nav>
      ) : (
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 py-2 px-3 flex items-stretch shadow-lg">
        <button
          onClick={() => setCurrentView("HOME")}
          className={`flex flex-1 flex-col items-center justify-center text-[11px] font-bold py-1 ${currentView === "HOME" || currentView === "SEARCH" ? "text-[#008CFF]" : "text-slate-500"}`}
        >
          <i className="fa-solid fa-compass text-base mb-0.5"></i>
          <span>{L("Trip")}</span>
        </button>
        <button
          onClick={() => setCurrentView("SUPPORT")}
          className={`flex flex-1 flex-col items-center justify-center text-[11px] font-bold py-1 ${currentView === "SUPPORT" ? "text-[#008CFF]" : "text-slate-500"}`}
        >
          <i className="fa-solid fa-headset text-base mb-0.5"></i>
          <span>{L("Help & Support")}</span>
        </button>
        <button
          onClick={() => {
            if (!currentUser) openAuth("login");
            else {
              setProfileForm({
                fullName: currentUser.fullName || "",
                phone: normalizeIndianMobile(currentUser.phone || ""),
              });
              setCurrentView("PROFILE");
            }
          }}
          className={`flex flex-1 flex-col items-center justify-center text-[11px] font-bold py-1 ${currentView === "PROFILE" ? "text-[#008CFF]" : "text-slate-500"}`}
        >
          <i className="fa-solid fa-user text-base mb-0.5"></i>
          <span>{L("Profile")}</span>
        </button>
      </nav>
      )}

      {/* Floating Help & Support pill (Razorpay-style, bottom-right).
          Replaces the header nav item to save header space; opens the
          same support view, guests included (no login needed).
          Sits above the mobile bottom nav; SOS stacks above it. */}
      {currentView !== "SUPPORT" && (
        <button
          type="button"
          onClick={() => setCurrentView("SUPPORT")}
          aria-label={t("nav.help")}
          className="fixed bottom-24 md:bottom-6 right-4 md:right-6 z-[70] flex items-center gap-2 rounded-full bg-slate-900 hover:bg-black text-white text-sm font-bold pl-4 pr-5 py-3 shadow-2xl shadow-slate-900/40 border border-white/20 focus:outline-none focus:ring-4 focus:ring-slate-400/50"
          style={{ marginBottom: "env(safe-area-inset-bottom)" }}
        >
          <i className="fa-solid fa-headset text-base" aria-hidden="true"></i>
          <span>{t("nav.help")}</span>
        </button>
      )}

      {/* Floating trip SOS quick action appears only while a relevant trip is in progress. */}
      {(() => {
        if (!currentUser) return null;
        const activeTrips = trips.filter((t) => t.status === "IN_PROGRESS");
        let activeTrip = null;
        if (currentUser.role === "OPERATOR")
          activeTrip =
            activeTrips.find((t) => t.operatorId === currentUser.id) || null;
        else if (currentUser.role !== "ADMIN") {
          const myActiveBooking = bookings.find(
            (b) =>
              b.status === "CONFIRMED" &&
              isMyBooking(b) &&
              activeTrips.some((t) => t.id === b.tripId),
          );
          activeTrip = myActiveBooking
            ? activeTrips.find((t) => t.id === myActiveBooking.tripId)
            : null;
        }
        if (!activeTrip || currentView === "SOS") return null;
        return (
          <div className="fixed bottom-40 md:bottom-24 right-3 sm:right-6 z-[80] max-w-[calc(100vw-1.5rem)]">
            <button
              type="button"
              onClick={() => openTripSOS(activeTrip.id)}
              className="flex items-center gap-3 rounded-full bg-rose-600 hover:bg-rose-700 text-white shadow-2xl border-2 border-white px-4 py-3 animate-pulse focus:outline-none focus:ring-4 focus:ring-rose-300"
              aria-label={L("Open emergency SOS for active trip")}
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-rose-600">
                <i className="fa-solid fa-triangle-exclamation text-xl"></i>
              </span>
              <span className="text-left leading-tight">
                <strong className="block text-sm">{L("SOS Emergency")}</strong>
                <span className="text-xs opacity-90">
                  {L("Trip")} {activeTrip.id} {L("· Get help")}
                </span>
              </span>
            </button>
          </div>
        );
      })()}

      {/* Confirmation for destructive admin actions: the first click on
          Revoke/Reject/Suspend only opens this; nothing changes until
          the admin confirms here. Cancel (or tapping outside) is safe. */}
      {adminConfirm && (
        <div
          className="fixed inset-0 z-[110] bg-slate-950/70 flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="admin-confirm-title"
          onClick={() => { if (!adminConfirmBusy) setAdminConfirm(null); }}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center text-xl">
              <i className="fa-solid fa-triangle-exclamation"></i>
            </div>
            <h2 id="admin-confirm-title" className="text-xl font-black text-slate-900">
              {adminConfirm.title}
            </h2>
            <p className="text-sm text-slate-600">{adminConfirm.message}</p>
            {adminConfirm.reasonLabel && (
              <label className="block text-sm font-bold text-slate-700">
                {adminConfirm.reasonLabel}
                <textarea
                  value={adminConfirmReason}
                  onChange={(e) => setAdminConfirmReason(e.target.value)}
                  rows={3}
                  autoFocus
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 font-normal text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-300"
                />
              </label>
            )}
            <div className="flex gap-3 justify-end">
              <button
                type="button"
                disabled={adminConfirmBusy}
                onClick={() => setAdminConfirm(null)}
                className="rounded-xl border border-slate-300 px-4 py-2.5 font-bold text-slate-700 disabled:opacity-50"
              >
                {L("Cancel")}
              </button>
              <button
                type="button"
                disabled={adminConfirmBusy || (adminConfirm.reasonRequired && !adminConfirmReason.trim())}
                onClick={runAdminConfirm}
                className="rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 px-4 py-2.5 font-bold text-white"
              >
                {adminConfirmBusy ? L("Please wait…") : adminConfirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm trip start before changing trip status. */}
      {tripStartCandidate && (
        <div
          className="fixed inset-0 z-[100] bg-slate-950/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="trip-start-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl p-6 space-y-4">
            <div className="w-12 h-12 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center text-xl">
              <i className="fa-solid fa-play"></i>
            </div>
            <h2
              id="trip-start-title"
              className="text-xl font-black text-slate-900"
            >
              {L("Confirm trip start")}
            </h2>
            <p className="text-sm text-slate-600">
              {L("Are you ready to start this trip? Once confirmed, the trip will be marked")} <strong>{L("In progress")}</strong> {L("and the SOS quick action will become available.")}
            </p>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-sm space-y-1">
              <p>
                <span className="text-slate-500">{L("Trip:")}</span>{" "}
                <strong>{tripStartCandidate.id}</strong>
              </p>
              <p>
                <span className="text-slate-500">{L("Vehicle:")}</span>{" "}
                <strong>
                  {tripStartCandidate.regNo || tripStartCandidate.vehicleModel}
                </strong>
              </p>
              <p>
                <span className="text-slate-500">{L("Departure:")}</span>{" "}
                <strong>
                  {tripStartCandidate.date || L("Date not set")} ·{" "}
                  {tripStartCandidate.departureTime || L("Time not set")}
                </strong>
              </p>
            </div>
            <div className="flex gap-3 justify-end">
              <button
                type="button"
                onClick={() => setTripStartCandidate(null)}
                className="rounded-xl border border-slate-300 px-4 py-2.5 font-bold text-slate-700"
              >
                {L("Cancel")}
              </button>
              <button
                type="button"
                onClick={confirmStartTrip}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2.5 font-bold text-white"
              >
                {L("Yes, start trip")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* v2.5: Rate your trip popup (passengers only; always dismissible). */}
      {ratingModal && (
        <RateTripModal
          key={ratingModal.booking.id}
          target={ratingModal}
          onSubmit={handleSubmitTripRating}
          onClose={closeRatingModal}
          onNeedHelp={() => {
            closeRatingModal();
            setCurrentView("SUPPORT");
          }}
          t={t}
        />
      )}

      {currentView !== "PROFILE" && (
      <AppFooter
        onNavigate={(v) => {
          if (v === "POLICIES") setLegalTab("regulations");
          setCurrentView(v);
        }}
        onLegal={openLegal}
        L={L}
      />
      )}
    </div>
    </Suspense>
  );
}

export default App;
