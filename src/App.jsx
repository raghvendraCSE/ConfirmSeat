import React, { useState, useEffect, useMemo, useRef } from "react";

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
  updateProfile,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithPhoneNumber,
  RecaptchaVerifier,
} from "firebase/auth";

import { auth, db, authReady } from "./lib/firebase.js";
import { migrateLegacyBrowserData, saveCloudRecords, subscribeCloudCollection } from "./lib/cloudData.js";
import { getFunctions, httpsCallable } from "firebase/functions";
import {
  doc,
  getDoc,
  setDoc,
  collection,
  onSnapshot,
  updateDoc,
  serverTimestamp,
  query,
  where,
} from "firebase/firestore";
import {
  getOperatorApplication,
  reviewOperatorApplication,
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
  DEMO_AADHAAR_OTP,
  calculateFare,
  doSegmentsOverlap,
  getOccupiedSeatsForSegment,
  runTests,
  isValidAadhaar,
  normalizeDl,
  isValidDl,
  normalizeReg,
  isValidReg,
  formatReg,
  isFutureDate,
  ageFromDob,
} from "./data/index.js";

import AppFooter from "./components/AppFooter.jsx";
import {
  LegalPageShell,
  TermsOfUse,
  TermsOfService,
  PrivacyPolicy,
  Disclaimer,
} from "./components/LegalPages.jsx";
import { subscribeOperatorStatus } from "./lib/operatorStatus.js";
import {
  isRazorpayConfigured,
  openRazorpayCheckout,
} from "./lib/razorpay.js";
import {
  ACTIVATION_RECHARGE_RUPEES,
  computeNewActiveUntil,
  formatActivationRemaining,
  isActivationExpired,
  isOperatorActive,
  mirrorActivationToFirestore,
} from "./lib/activation.js";
import {
  createBookingFirestore,
  cancelBookingFirestore,
  markBalanceCollectedFirestore,
} from "./lib/bookings.js";
import {
  subscribeRemoteSeatLocks,
  createRemoteSeatLock,
  releaseRemoteSeatLock,
  createBookingHoldLock,
  releaseBookingHoldLock,
} from "./lib/seatLocks.js";
import "./styles.css";

function App() {
  // Role Switcher: 'PASSENGER' | 'OPERATOR' | 'ADMIN'
  const [currentRole, setCurrentRole] = useState("PASSENGER");

  // Firebase-authenticated session state is declared before effects that depend on it.
  const [currentUser, setCurrentUser] = useState(null);
  const [authInitializing, setAuthInitializing] = useState(true);

  // Current page / view
  const [currentView, setCurrentView] = useState("HOME");
  // HOME, SEARCH, SEATS, CHECKOUT, SUCCESS, MY_BOOKINGS, SUPPORT,
  // OPERATOR_DASH, ADMIN_DASH, TESTS, POLICIES

  // Global Data State
  const [vehicles, setVehicles] = useState(INITIAL_VEHICLES);
  const [trips, setTrips] = useState(INITIAL_TRIPS);
  const [firestoreDataLoading, setFirestoreDataLoading] = useState(true);
  const [firestoreDataError, setFirestoreDataError] = useState("");
  // Prevent rapid double-submission while Firestore is saving a trip.
  const tripPublishInProgress = useRef(false);
  const [tripForm, setTripForm] = useState({
    vehicleId: "",
    originId: "LKO",
    destinationId: "GZP",
    date: "",
    departureTime: "08:00",
    estimatedArrivalTime: "13:00",
    farePerKm: "1.2",
    baseFare: "50",
    acceptedPaymentMethods: "BOTH",
  });
  const [vehicleForm, setVehicleForm] = useState({
    regNo: "",
    category: "AC Seater Coach (2x2)",
    model: "",
    year: String(new Date().getFullYear()),
    capacity: "16",
    rcOwner: "",
    permitNo: "",
    permitValidUpto: "",
    fitnessValidUpto: "",
    insuranceValidUpto: "",
  });
  const [tripStartCandidate, setTripStartCandidate] = useState(null);
  const [clockNow, setClockNow] = useState(Date.now());

  // Refresh the start-button eligibility automatically as departure approaches.
  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const [bookings, setBookings] = useState([]);
  const [seatLocks, setSeatLocks] = useState([]); // [{ tripId, seats: [], originSeq, destSeq, expiresAt, lockId }]
  const [remoteSeatLocks, setRemoteSeatLocks] = useState([]); // live locks from other users (Firestore)
  const ownRemoteLockRef = useRef(null); // lockId of this user's own remote 10-min lock
  const [auditLogs, setAuditLogs] = useState([]);
  const [supportTickets, setSupportTickets] = useState([]);
  // Operator 24h activation — ₹30 recharge. Ticking clock so the
  // remaining-time countdown on the dashboard refreshes live.
  const [activationProcessing, setActivationProcessing] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const interval = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(interval);
  }, []);
  const [supportForm, setSupportForm] = useState({
    category: "Booking problem",
    priority: "Normal",
    subject: "",
    description: "",
    bookingId: "",
  });
  const [supportFilter, setSupportFilter] = useState("ALL");
  const [sosIncidents, setSosIncidents] = useState([]);

  const [sosForm, setSosForm] = useState({
    type: "Safety concern",
    description: "",
    tripId: "",
    location: "",
  });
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

  // ==========================================
  // FIRESTORE: SHARED TRIPS AND VEHICLES
  // ==========================================
  useEffect(() => {
    if (!currentUser?.id) {
      setFirestoreDataLoading(false);
      return undefined;
    }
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

        cloudHashesRef.current.trips = JSON.stringify(firestoreTrips.filter((t) => !INITIAL_TRIPS.some((seed) => seed.id === t.id)));
        setTrips(firestoreTrips);
        tripsLoaded = true;
        checkLoading();
      },
      (error) => {
        console.error("Firestore trips loading failed:", error);
        setFirestoreDataError("Unable to load published trips.");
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
        setFirestoreDataError("Unable to load approved vehicles.");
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
    const unsubscribe = subscribeRemoteSeatLocks((locks) => {
      const mine = ownRemoteLockRef.current;
      setRemoteSeatLocks(locks.filter((l) => l.lockId !== mine));
    });
    return unsubscribe;
  }, []);

  // Effective locks = local locks + live remote locks from other users.
  const effectiveSeatLocks = useMemo(() => {
    const seen = new Set(seatLocks.map((l) => l.lockId));
    return [
      ...seatLocks,
      ...remoteSeatLocks.filter((l) => !seen.has(l.lockId)),
    ];
  }, [seatLocks, remoteSeatLocks]);

  // Cloud migration and cross-device synchronization for legacy app collections.
  const cloudReadyRef = useRef(false);
  const cloudHashesRef = useRef({});
  const cloudDataStartedRef = useRef("");
  useEffect(() => {
    if (!currentUser?.id) {
      cloudReadyRef.current = false;
      cloudDataStartedRef.current = "";
      setBookings([]); setSupportTickets([]); setSosIncidents([]);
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
          const { uid: _uid, legacyImportedAt: _legacyImportedAt, ...cloudSettings } = settingsSnapshot.data();
          setSettingsPrefs((previous) => ({ ...previous, ...cloudSettings }));
        }
        if (!active) return;
        if (result.imported || result.skipped || result.rejected) {
          console.info("ConfirmSeat cloud migration result:", result);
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
        ];
        cloudReadyRef.current = true;
        if (currentUser.role === "ADMIN") {
          unsubscribers.push(subscribe("users", () => {}));
        }
      } catch (error) {
        console.error("ConfirmSeat legacy migration failed:", error);
        if (active) setFirestoreDataError("Cloud migration failed. Check Firestore rules and your connection; local backups are preserved.");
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
    if (!currentUser?.id || !cloudReadyRef.current) return;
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
    saveCloudRecords("sosIncidents", sosIncidents, currentUser).catch((error) =>
      console.error("SOS cloud sync failed:", error));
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
  const [passengerDetails, setPassengerDetails] = useState({
    fullName: "",
    phone: "",
    email: "",
    gender: "",
    age: "",
    emergencyContact: "",
  });
  const [activeLockTimer, setActiveLockTimer] = useState(null); // remaining seconds
  const [latestBooking, setLatestBooking] = useState(null);
  const [paymentSimState, setPaymentSimState] = useState("IDLE"); // IDLE, PROCESSING, SUCCESS, FAILED
  const [paymentMethod, setPaymentMethod] = useState("UPI"); // UPI, CARD, NETBANKING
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
  // Operator activation status, read from the cloud (Phase 2 migration).
  // Passengers need every operator's activeUntil to decide trip visibility,
  // and users/{uid} docs are private — so activation lives in the public
  // operatorStatus collection (activeUntil + businessName only, readable by
  // all signed-in users). Replaces the old confirmseat_users local list.
  const [operatorStatusList, setOperatorStatusList] = useState([]);
  useEffect(() => {
    return subscribeOperatorStatus(setOperatorStatusList, () => {});
  }, []);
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
                    reason: application.rejectionReason || "Not approved",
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
  // (Phase 2 migration: the old confirmseat_users local list is gone. User
  // metadata lives in Firestore — profile in users/{uid}, operator approval
  // in operatorApplications/{uid}, activation in operatorStatus/{uid}.)
  const [authMode, setAuthMode] = useState("login");
  const [authPurpose, setAuthPurpose] = useState("PASSENGER"); // PASSENGER or OPERATOR
  const [authForm, setAuthForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",
  });
  // Combined Login / Sign Up (MakeMyTrip pattern): passenger signs in with
  // mobile OTP first, with Email and Google as options in the same modal.
  // "mobile" | "email"
  const [authMethod, setAuthMethod] = useState("email");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");
  // "number" | "otp" | "name" (name step only for a brand-new mobile account)
  const [phoneStep, setPhoneStep] = useState("number");
  const [phoneName, setPhoneName] = useState("");
  const [phoneConfirmation, setPhoneConfirmation] = useState(null);
  const recaptchaRef = useRef(null);
  const [profileForm, setProfileForm] = useState(() => {
    try {
      const u = JSON.parse(
        localStorage.getItem("confirmseat_session") || "null",
      );
      return { fullName: u?.fullName || "", phone: u?.phone || "" };
    } catch {
      return { fullName: "", phone: "" };
    }
  });
  const [profilePhoto, setProfilePhoto] = useState(() => {
    try {
      return (
        JSON.parse(localStorage.getItem("confirmseat_session") || "null")
          ?.profilePhoto || ""
      );
    } catch {
      return "";
    }
  });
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
      showToast("Please sign in before changing your profile photo.", "error");
      input.value = "";
      return;
    }

    try {
      showToast("Uploading profile photo...", "info");
      // Upload the image to Cloudinary, then save its URL to Firestore.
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
      localStorage.setItem("confirmseat_session", JSON.stringify(updatedUser));

      setCurrentUser(updatedUser);
      setProfilePhoto(photoURL);
      showToast("Profile photo uploaded and saved successfully.", "success");
    } catch (error) {
      console.error("Profile photo upload failed:", error);
      showToast(
        error?.message || "Could not upload your profile photo.",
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
        showToast("Setting saved to your ConfirmSeat account.", "success");
      } catch (error) {
        console.error("Cloud settings save failed:", error);
        showToast("Could not save this setting to your account. Please retry.", "error");
      }
    } else {
      showToast("Please sign in to save account settings.", "warning");
    }
  };
  const sendPasswordResetFromProfile = async () => {
    const email = (currentUser?.email || "").trim();
    if (!email) {
      showToast(
        "No email address is linked to this profile. Please sign in again.",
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
        "Password reset email sent to " +
          email +
          ". Check your inbox and spam folder.",
        "success",
      );
    } catch (err) {
      if (err.code === "auth/invalid-email") {
        showToast(
          "The email address on this profile is invalid. Please update your account email.",
          "error",
        );
      } else if (err.code === "auth/user-not-found") {
        showToast(
          "No Firebase account was found for this email. Sign in with the registered account.",
          "error",
        );
      } else if (err.code === "auth/too-many-requests") {
        showToast(
          "Too many reset requests. Please wait a while and try again.",
          "error",
        );
      } else if (
        err.code === "auth/unauthorized-continue-uri" ||
        err.code === "auth/invalid-continue-uri"
      ) {
        showToast(
          "Firebase is blocking the reset link domain. Add this site domain in Firebase Authentication settings.",
          "error",
        );
      } else {
        console.error("ConfirmSeat password reset email error:", err);
        showToast(
          "Could not send reset email. Check your internet connection and Firebase Authentication settings.",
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
            if (!firebaseUser.emailVerified) {
              setCurrentUser(null);
              setCurrentRole("PASSENGER");
              setAuthMode("login");
              setAuthError(
                "Please verify your email address using the link sent to your inbox, then log in.",
              );
              setCurrentView("AUTH");
              await signOut(auth);
              return;
            }

            const uid = firebaseUser.uid;
            const email = (firebaseUser.email || "").toLowerCase();

            // Admin scope comes only from the trusted Firestore record.
            const adminSnapshot = await getDoc(doc(db, "admins", uid));
            const isAdmin = adminSnapshot.exists() && adminSnapshot.data().enabled === true;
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
                "Your operator access request is pending admin approval.",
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
            };


            setCurrentUser(session);
            setCurrentRole(role);
            setProfilePhoto(session.profilePhoto);
            setProfileForm({
              fullName: session.fullName,
              phone: session.phone,
            });

            setPassengerDetails((prev) => ({
              ...prev,
              fullName: session.fullName,
              email: session.email,
              phone: session.phone,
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
      unsubscribe();
    };
  }, []);
  // Operator onboarding wizard: 1 Account, 2 Identity & licence, 3 Vehicle, 4 Review
  const [opStep, setOpStep] = useState(1);
  const [opForm, setOpForm] = useState(EMPTY_OP_FORM);
  const [aadhaarOtp, setAadhaarOtp] = useState({
    sent: false,
    code: "",
    verified: false,
  });
  useEffect(() => {
    if (currentView === "AUTH") window.scrollTo({ top: 0, behavior: "smooth" });
  }, [opStep]);

  const setOp = (key, value) => setOpForm((p) => ({ ...p, [key]: value }));

  const handleOpDoc = (key, file) => {
    if (!file) {
      setOpForm((p) => ({ ...p, docs: { ...p.docs, [key]: null } }));
      return;
    }
    if (!(file.type.startsWith("image/") || file.type === "application/pdf")) {
      setAuthError(
        "Upload a PDF or an image (JPG, PNG) for " + OP_DOC_LABELS[key] + ".",
      );
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setAuthError(
        OP_DOC_LABELS[key] + " is larger than 5 MB. Upload a smaller file.",
      );
      return;
    }
    setAuthError("");
    // Prototype: only file metadata is kept. Production should upload to private storage.
    setOpForm((p) => ({
      ...p,
      docs: { ...p.docs, [key]: { name: file.name, size: file.size } },
    }));
  };

  const sendAadhaarOtp = () => {
    if (!isValidAadhaar(opForm.aadhaar)) {
      setAuthError("Enter a valid 12-digit Aadhaar number.");
      return;
    }
    setAuthError("");
    setAadhaarOtp({ sent: true, code: "", verified: false });
    showToast(
      "Demo mode: no SMS is sent. Use OTP " + DEMO_AADHAAR_OTP + ".",
      "info",
    );
  };

  const verifyAadhaarOtp = () => {
    if (aadhaarOtp.code.trim() !== DEMO_AADHAAR_OTP) {
      setAuthError("That OTP is not correct. Try again.");
      return;
    }
    setAuthError("");
    setAadhaarOtp((p) => ({ ...p, verified: true }));
  };

  const validateOperatorStep = (step) => {
    const f = opForm;
    if (step === 1) {
      if (!f.businessName.trim())
        return "Enter your operator or business name.";
      if (!authForm.fullName.trim()) return "Enter your full name.";
      if (!/^\+?[0-9\s-]{10,15}$/.test(authForm.phone.trim()))
        return "Enter a valid phone number.";
      if (authForm.password.length < 8)
        return "Password must contain at least 8 characters.";
      if (authForm.password !== authForm.confirmPassword)
        return "Passwords do not match.";
    }
    if (step === 2) {
      if (!f.dob || ageFromDob(f.dob) < 18)
        return "Enter your date of birth. Drivers must be at least 18.";
      if (!isValidDl(f.dlNumber))
        return "Enter a valid driving licence number, for example UP3220110012345.";
      if (!f.dlName.trim())
        return "Enter the name exactly as printed on your driving licence.";
      if (!f.dlRto.trim()) return "Enter the RTO that issued your licence.";
      if (!isFutureDate(f.dlValidUpto))
        return "Your driving licence has expired or the validity date is missing.";
      if (f.psvBadge.trim().length < 3)
        return "Enter your public service vehicle (PSV) badge number.";
      if (!isValidAadhaar(f.aadhaar))
        return "Enter a valid 12-digit Aadhaar number.";
      if (!aadhaarOtp.verified)
        return "Verify your Aadhaar with the OTP before continuing.";
      if (!f.docs.dl) return "Upload a photo or PDF of your driving licence.";
    }
    if (step === 3) {
      if (!isValidReg(f.vehReg))
        return "Enter a valid registration number, for example UP 32 CZ 8920.";
      if (!f.vehModel.trim()) return "Enter the vehicle make and model.";
      const yr = Number(f.vehYear);
      if (!(yr >= 2000 && yr <= new Date().getFullYear() + 1))
        return "Enter a valid year of manufacture.";
      const cap = Number(f.vehCapacity);
      if (!(Number.isInteger(cap) && cap >= 4 && cap <= 60))
        return "Enter the seating capacity printed on the RC (4 to 60 seats).";
      if (!f.rcOwner.trim())
        return "Enter the registered owner name from the RC.";
      if (!f.permitNo.trim()) return "Enter the permit number.";
      if (!isFutureDate(f.permitValidUpto))
        return "The permit has expired or its validity date is missing.";
      if (!isFutureDate(f.fitnessValidUpto))
        return "The fitness certificate has expired or its validity date is missing.";
      if (!isFutureDate(f.insuranceValidUpto))
        return "The insurance has expired or its validity date is missing.";
      const missing = ["rc", "permit", "fitness", "insurance"].filter(
        (k) => !f.docs[k],
      );
      if (missing.length)
        return (
          "Upload: " + missing.map((k) => OP_DOC_LABELS[k]).join(", ") + "."
        );
    }
    if (step === 4 && !f.consent)
      return "Confirm that the details are accurate to submit your request.";
    return "";
  };

  const buildOperatorProfile = () => {
    const f = opForm;
    const aadhaarDigits = f.aadhaar.replace(/\s/g, "");
    return {
      businessName: f.businessName.trim(),
      status: "PENDING_REVIEW",
      submittedAt: new Date().toISOString(),
      identity: {
        dob: f.dob,
        aadhaarLast4: aadhaarDigits.slice(-4),
        aadhaarOtpVerified: true,
        aadhaarVerificationMode: "DEMO",
      },
      licence: {
        number: normalizeDl(f.dlNumber),
        nameOnLicence: f.dlName.trim(),
        type: f.dlType,
        rto: f.dlRto.trim(),
        validUpto: f.dlValidUpto,
        psvBadge: f.psvBadge.trim(),
      },
      vehicle: {
        regNo: formatReg(f.vehReg),
        category: f.vehCategory,
        model: f.vehModel.trim(),
        year: Number(f.vehYear),
        capacity: Number(f.vehCapacity),
        rcOwner: f.rcOwner.trim(),
        permitNo: f.permitNo.trim(),
        permitValidUpto: f.permitValidUpto,
        fitnessValidUpto: f.fitnessValidUpto,
        insuranceValidUpto: f.insuranceValidUpto,
      },
      documents: Object.fromEntries(
        Object.entries(f.docs).map(([k, v]) => [
          k,
          v ? { name: v.name, size: v.size } : null,
        ]),
      ),
    };
  };

  const hashPassword = async (password) => {
    // Prefer Web Crypto when served from HTTPS/localhost. Some browsers disable
    // crypto.subtle for file:// pages, so use a deterministic demo-only fallback
    // to keep this standalone prototype testable. Do not use this fallback in production.
    if (window.crypto?.subtle) {
      const bytes = new TextEncoder().encode(password);
      const digest = await window.crypto.subtle.digest("SHA-256", bytes);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < password.length; i++) {
      h1 = Math.imul(h1 ^ password.charCodeAt(i), 0x01000193);
      h2 = Math.imul(h2 ^ password.charCodeAt(i), 0x5bd1e995);
    }
    return "demo-fallback:" + (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16);
  };

  const openAuth = (mode = "login", purpose = "PASSENGER") => {
    setAuthMode(mode);
    setAuthPurpose(purpose);
    setAuthError("");
    setEmailVerificationPending(false);
    setPendingVerificationEmail("");
    setAuthMethod("email");
    setPhoneNumber("");
    setPhoneOtp("");
    setPhoneName("");
    setPhoneStep("number");
    setPhoneConfirmation(null);
    setOpStep(1);
    setCurrentView("AUTH");
  };

  const completeSignupAfterVerification = async (firebaseUser) => {
    const email = (firebaseUser.email || pendingVerificationEmail)
      .trim()
      .toLowerCase();
    // Save the cloud profile when possible; local metadata remains a demo fallback.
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
          "Operator application was saved locally but could not be submitted to Firestore:",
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
          "Your Firebase account was created, but the operator application could not be submitted to the shared database. Check Firestore rules, then log in with Operator Login to retry submission.",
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
      setAadhaarOtp({ sent: false, code: "", verified: false });
      setOpStep(1);
      setAuthMode("login");
      setAuthPurpose("OPERATOR");
      showToast(
        "Verification details submitted. An admin will review your licence, Aadhaar check and vehicle documents before approving operator access.",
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
    showToast("Account created. You are now signed in.", "success");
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
          "Your email is not verified yet. Open the verification link in your inbox, then check again.",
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
        error?.message ||
          "Could not confirm email verification. Please try again.",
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
        "A new verification email has been sent. Check your inbox and spam folder.",
        "success",
      );
    } catch (error) {
      console.error("Resending verification email failed:", error);
      setAuthError(
        error?.code === "auth/too-many-requests"
          ? "Too many verification emails were requested. Please wait before trying again."
          : error?.message || "Could not resend the verification email.",
      );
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
      setAuthError("Enter a valid email address.");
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
          "If an account exists for that email, a password-reset link has been sent. Check your inbox and spam folder.",
          "success",
        );
      } catch (err) {
        // Avoid exposing whether an email is registered.
        if (err.code === "auth/invalid-email")
          setAuthError("Enter a valid email address.");
        else if (err.code === "auth/too-many-requests")
          setAuthError("Too many attempts. Please wait a while and try again.");
        else
          setAuthError(
            "Could not send the reset email. Check your connection and Firebase Authentication settings, then try again.",
          );
      } finally {
        setAuthBusy(false);
      }
      return;
    }
    const isOperatorSignup =
      authMode === "signup" && authPurpose === "OPERATOR";
    if (isOperatorSignup && opStep < 4) {
      const stepError = validateOperatorStep(opStep);
      if (stepError) {
        setAuthError(stepError);
        return;
      }
      if (opStep === 1) {
        // Duplicate-email protection comes from Firebase Auth itself
        // (auth/email-already-in-use) at account creation — no local list.
      }
      setOpStep(opStep + 1);
      return;
    }
    if (isOperatorSignup) {
      for (const step of [1, 2, 3, 4]) {
        const stepError = validateOperatorStep(step);
        if (stepError) {
          setOpStep(step);
          setAuthError(stepError);
          return;
        }
      }
    }
    if (password.length < 8) {
      setAuthError("Password must contain at least 8 characters.");
      return;
    }

    setAuthBusy(true);
    try {
      if (authMode === "signup") {
        if (!authForm.fullName.trim()) {
          setAuthError("Enter your full name.");
          return;
        }
        if (!/^\+?[0-9\s-]{10,15}$/.test(authForm.phone.trim())) {
          setAuthError("Enter a valid phone number.");
          return;
        }
        if (password !== authForm.confirmPassword) {
          setAuthError("Passwords do not match.");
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
        setEmailVerificationPending(true);

        try {
          await sendEmailVerification(credential.user);
          setAuthError("");
          showToast(
            "Verification email sent. Open the link in your inbox, then return here and select Check verification.",
            "success",
          );
        } catch (verificationError) {
          console.error(
            "Could not send verification email:",
            verificationError,
          );
          setAuthError(
            "Your account was created, but the verification email could not be sent. Use Resend verification below.",
          );
        }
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
            "Please verify your email address using the link sent to your inbox before logging in.",
          );
          return;
        }
        const adminSnapshot = await getDoc(doc(db, "admins", credential.user.uid));
        const isAdmin = adminSnapshot.exists() && adminSnapshot.data()?.enabled === true;
        const migrationResult = await migrateLegacyBrowserData({
          id: credential.user.uid, email, role: isAdmin ? "ADMIN" : "PASSENGER",
          fullName: credential.user.displayName || email.split("@")[0],
        });
        if (migrationResult.complete === false) {
          await signOut(auth);
          throw new Error(`Legacy data migration is incomplete (${migrationResult.rejected} records failed). Your local recovery data has been retained; retry after checking Firestore rules and connectivity.`);
        }

        let user = {
          id: credential.user.uid,
          fullName: credential.user.displayName || email.split("@")[0],
          email, phone: "", role: "PASSENGER", profilePhoto: "",
        };
        let operatorApplication = null;
        try {
          operatorApplication = await getOperatorApplication(
            credential.user.uid,
          );

        } catch (applicationReadError) {
          console.error(
            "Could not verify the operator application from Firestore:",
            applicationReadError,
          );

          await signOut(auth);

          setAuthError(
            "Unable to verify your account permissions. Please check your connection and try again.",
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
        if (authPurpose === "OPERATOR" && role !== "OPERATOR") {
          await signOut(auth);
          setAuthError(
            role === "OPERATOR_PENDING"
              ? "Your operator access request is pending admin approval."
              : operatorApplication?.status === "REJECTED"
                ? "Your operator request was not approved: " +
                  (operatorApplication.rejectionReason ||
                    "Please contact support to apply again.")
                : "This account is not approved for operator access. Use Passenger Login or request operator access.",
          );
          return;
        }
        if (authPurpose === "PASSENGER" && role === "OPERATOR_PENDING") {
          await signOut(auth);
          setAuthError(
            "Your account is awaiting operator approval. Choose Operator Login to check access status.",
          );
          return;
        }
        // Firestore is the source of truth for the signed-in profile.
        let cloudProfile = null;
        try {
          cloudProfile = await loadUserProfile(credential.user.uid);
        } catch (profileError) {
          console.warn(
            "Could not load the Firestore profile:",
            profileError,
          );
        }
        const session = {
          id: credential.user.uid,
          fullName:
            cloudProfile?.fullName ||
            credential.user.displayName ||
            email.split("@")[0],
          email,
          phone: cloudProfile?.phone || "",
          profilePhoto:
            cloudProfile?.photoURL ||
            cloudProfile?.profilePhoto ||
            credential.user.photoURL ||
            "",
          businessName: operatorApplication?.operatorProfile?.businessName || "",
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
          phone: session.phone,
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
            ? "Welcome to the Operator Portal, " + session.fullName + "."
            : "Welcome back, " + session.fullName + ".",
          "success",
        );
      }
    } catch (err) {
      if (err.code === "auth/email-already-in-use") {
        setAuthError(
          "An account with this email already exists. Please log in.",
        );
        if (authMode === "signup" && authPurpose === "OPERATOR") setOpStep(1);
      } else if (err.code === "auth/weak-password")
        setAuthError("Choose a stronger password with at least 8 characters.");
      else if (
        err.code === "auth/invalid-credential" ||
        err.code === "auth/wrong-password" ||
        err.code === "auth/user-not-found"
      )
        setAuthError("Incorrect email or password.");
      else if (err.code === "auth/operation-not-allowed")
        setAuthError(
          "Email/Password sign-in is not enabled in Firebase Authentication.",
        );
      else if (err.message === "LOGIN_REQUEST_TIMED_OUT")
        setAuthError(
          "Login is taking too long. Check your phone internet connection and try again. If this keeps happening, check Firebase Authentication status and your website domain configuration.",
        );
      else if (!navigator.onLine)
        setAuthError(
          "You appear to be offline. Connect to the internet and try again.",
        );
      else setAuthError(err.message || "Unable to complete authentication.");
    } finally {
      setAuthBusy(false);
    }
  };

  // ---- Combined Login / Sign Up: mobile OTP + Google (Firebase) ----
  // Phone Auth and Google sign-in must be ENABLED in the Firebase console
  // (Authentication > Sign-in method) for project confirmseat-e39a8, and
  // the app's domain must be listed under Authorized domains. Until then
  // these buttons show a clear "not enabled yet" error instead of failing
  // silently. The email/password flow below is untouched and keeps working.
  const getRecaptcha = () => {
    if (recaptchaRef.current) return recaptchaRef.current;
    const verifier = new RecaptchaVerifier(auth, "recaptcha-container", {
      size: "invisible",
    });
    recaptchaRef.current = verifier;
    return verifier;
  };

  const resetRecaptcha = () => {
    try {
      recaptchaRef.current?.clear();
    } catch {
      // Verifier was never rendered; nothing to clear.
    }
    recaptchaRef.current = null;
  };

  const handleSendPhoneOtp = async () => {
    const digits = phoneNumber
      .replace(/\D/g, "")
      .replace(/^91/, "")
      .slice(-10);
    if (digits.length !== 10) {
      setAuthError("Enter a valid 10-digit mobile number.");
      return;
    }
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError("");
    try {
      const confirmation = await signInWithPhoneNumber(
        auth,
        "+91" + digits,
        getRecaptcha(),
      );
      setPhoneConfirmation(confirmation);
      setPhoneStep("otp");
      showToast("OTP sent to +91 " + digits + ".", "success");
    } catch (err) {
      resetRecaptcha();
      if (err.code === "auth/invalid-phone-number")
        setAuthError("Enter a valid 10-digit mobile number.");
      else if (err.code === "auth/operation-not-allowed")
        setAuthError(
          "Mobile OTP sign-in is not enabled in Firebase Authentication yet. Enable Phone sign-in in the Firebase console, then try again.",
        );
      else if (err.code === "auth/too-many-requests")
        setAuthError("Too many attempts. Please wait a while and try again.");
      else if (err.code === "auth/captcha-check-failed")
        setAuthError(
          "The security check failed. Reload the page and try again.",
        );
      else if (!navigator.onLine)
        setAuthError(
          "You appear to be offline. Connect to the internet and try again.",
        );
      else
        setAuthError(
          err.message || "Could not send the OTP. Please try again.",
        );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleVerifyPhoneOtp = async () => {
    if (!phoneConfirmation) {
      setAuthError("Send the OTP first.");
      return;
    }
    if (phoneOtp.trim().length !== 6) {
      setAuthError("Enter the 6-digit OTP.");
      return;
    }
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError("");
    try {
      const credential = await phoneConfirmation.confirm(phoneOtp.trim());
      const phone = credential.user.phoneNumber || "";
      // Existing mobile account? Check the Firestore profile, not a local
      // list. No profile (or an unreadable one) means a new account: ask
      // for a name once, then create it.
      let existingProfile = null;
      try {
        existingProfile = await loadUserProfile(credential.user.uid);
      } catch {
        existingProfile = null;
      }
      if (existingProfile?.fullName) {
        await finishExternalSignIn(credential.user, { phone });
      } else {
        // New mobile account: ask for a name once, then create it.
        setPhoneStep("name");
      }
    } catch (err) {
      if (err.code === "auth/invalid-verification-code")
        setAuthError("Incorrect OTP. Check the SMS and try again.");
      else if (err.code === "auth/code-expired")
        setAuthError("This OTP has expired. Send a new OTP and try again.");
      else if (!navigator.onLine)
        setAuthError(
          "You appear to be offline. Connect to the internet and try again.",
        );
      else
        setAuthError(
          err.message || "Could not verify the OTP. Please try again.",
        );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleFinishPhoneSignup = async () => {
    if (!phoneName.trim()) {
      setAuthError("Enter your full name.");
      return;
    }
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError("");
    try {
      const firebaseUser = auth.currentUser;
      if (!firebaseUser) {
        setAuthError("Your OTP session expired. Send a new OTP and try again.");
        setPhoneStep("number");
        return;
      }
      await finishExternalSignIn(firebaseUser, {
        fullName: phoneName.trim(),
        phone: phoneNumber,
      });
    } catch (err) {
      setAuthError(err.message || "Could not create your account.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError("");
    try {
      const provider = new GoogleAuthProvider();
      const credential = await signInWithPopup(auth, provider);
      await finishExternalSignIn(credential.user, {
        fullName: credential.user.displayName || "",
        phone: credential.user.phoneNumber || "",
      });
    } catch (err) {
      if (
        err.code === "auth/popup-closed-by-user" ||
        err.code === "auth/cancelled-popup-request"
      ) {
        setAuthError("");
      } else if (err.code === "auth/operation-not-allowed")
        setAuthError(
          "Google sign-in is not enabled in Firebase Authentication yet. Enable the Google provider in the Firebase console, then try again.",
        );
      else if (err.code === "auth/popup-blocked")
        setAuthError(
          "The Google sign-in popup was blocked. Allow popups for this site and try again.",
        );
      else if (!navigator.onLine)
        setAuthError(
          "You appear to be offline. Connect to the internet and try again.",
        );
      else
        setAuthError(
          err.message || "Google sign-in failed. Please try again.",
        );
    } finally {
      setAuthBusy(false);
    }
  };

  // Shared finish step for mobile-OTP and Google sign-in: load the Firestore
  // profile (users/{uid}) or create a PASSENGER profile for a first-time
  // user, then resolve the role exactly like the email login does (admin
  // doc, then operator application status) and build the session. Operators
  // cannot sign up through this path — they must use the operator
  // application flow.
  const finishExternalSignIn = async (firebaseUser, details = {}) => {
    // Role comes from Firestore (admin doc, then operator application).
    // The profile comes from the Firestore users doc, loaded below.
    let user = null;
    try {
      const existingProfile = await loadUserProfile(firebaseUser.uid);
      if (existingProfile) {
        user = {
          id: firebaseUser.uid,
          fullName: existingProfile.fullName || "",
          email: (firebaseUser.email || "").toLowerCase(),
          phone: existingProfile.phone || "",
          role: "PASSENGER",
          profilePhoto:
            existingProfile.photoURL || existingProfile.profilePhoto || "",
        };
      }
    } catch (profileReadError) {
      console.warn(
        "Could not load Firestore profile for external sign-in:",
        profileReadError,
      );
    }
    let operatorApplication = null;
    try {
      operatorApplication = await getOperatorApplication(firebaseUser.uid);
    } catch (applicationReadError) {
      console.warn(
        "Could not verify the operator application from Firestore:",
        applicationReadError,
      );
    }
    const adminSnapshot = await getDoc(
      doc(db, "admins", firebaseUser.uid),
    ).catch(() => null);
    const isAdmin =
      !!adminSnapshot?.exists() && adminSnapshot.data()?.enabled === true;
    const role = isAdmin
      ? "ADMIN"
      : operatorApplication?.status === "APPROVED"
        ? "OPERATOR"
        : operatorApplication?.status === "PENDING"
          ? "OPERATOR_PENDING"
          : "PASSENGER";
    if (!user) {
      const name = (
        details.fullName ||
        firebaseUser.displayName ||
        (firebaseUser.email || "").split("@")[0] ||
        "Passenger"
      ).trim();
      user = {
        id: firebaseUser.uid,
        fullName: name,
        email: (firebaseUser.email || "").toLowerCase(),
        phone: details.phone || firebaseUser.phoneNumber || "",
        role: "PASSENGER",
        profilePhoto: firebaseUser.photoURL || "",
        createdAt: new Date().toISOString(),
      };
      try {
        await saveUserProfile(firebaseUser.uid, {
          fullName: user.fullName,
          phone: user.phone,
          photoURL: user.profilePhoto,
        });
      } catch (profileSaveError) {
        console.warn(
          "Firebase account created, but Firestore profile save failed:",
          profileSaveError,
        );
      }
    }
    if (authPurpose === "OPERATOR" && role !== "OPERATOR") {
      await signOut(auth).catch(() => {});
      setAuthError(
        role === "OPERATOR_PENDING"
          ? "Your operator access request is pending admin approval."
          : "This account is not approved for operator access. Use Passenger Login or request operator access.",
      );
      return;
    }
    if (authPurpose === "PASSENGER" && role === "OPERATOR_PENDING") {
      await signOut(auth).catch(() => {});
      setAuthError(
        "Your account is awaiting operator approval. Choose Operator Login to check access status.",
      );
      return;
    }
    let cloudProfile = null;
    try {
      cloudProfile = await loadUserProfile(firebaseUser.uid);
    } catch (profileError) {
      console.warn(
        "Could not load Firestore profile; using account fallback:",
        profileError,
      );
    }
    const session = {
      id: firebaseUser.uid,
      fullName:
        cloudProfile?.fullName ||
        user?.fullName ||
        firebaseUser.displayName ||
        (firebaseUser.email || "").split("@")[0] ||
        "Passenger",
      email: user.email || firebaseUser.email || "",
      phone: cloudProfile?.phone || user?.phone || "",
      profilePhoto:
        cloudProfile?.photoURL ||
        cloudProfile?.profilePhoto ||
        user?.profilePhoto ||
        firebaseUser.photoURL ||
        "",
      businessName:
        operatorApplication?.operatorProfile?.businessName || "",
      role,
    };
    localStorage.setItem("confirmseat_session", JSON.stringify(session));
    setCurrentUser(session);
    setProfilePhoto(session.profilePhoto || "");
    setProfileForm({
      fullName: session.fullName || "",
      phone: session.phone || "",
    });
    setCurrentRole(role);
    setPassengerDetails((prev) => ({
      ...prev,
      fullName: session.fullName,
      email: session.email,
      phone: session.phone,
    }));
    setPhoneStep("number");
    setPhoneOtp("");
    setPhoneName("");
    setPhoneConfirmation(null);
    setCurrentView(
      role === "OPERATOR"
        ? "OPERATOR_DASH"
        : role === "ADMIN"
          ? "ADMIN_DASH"
          : "HOME",
    );
    showToast(
      role === "OPERATOR"
        ? "Welcome to the Operator Portal, " + session.fullName + "."
        : "Welcome, " + session.fullName + ".",
      "success",
    );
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
    showToast("You have been logged out.", "success");
  };

  const saveProfile = async () => {
    if (!currentUser) {
      openAuth("login");
      return;
    }

    const fullName = profileForm.fullName.trim();
    const phone = profileForm.phone.trim();

    if (!fullName) {
      showToast("Please enter your full name.", "error");
      return;
    }

    if (phone && !/^\+?[0-9\s-]{10,15}$/.test(phone)) {
      showToast("Please enter a valid phone number.", "error");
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

      // Update the existing local session only after Firestore succeeds.
      localStorage.setItem("confirmseat_session", JSON.stringify(updatedUser));

      setCurrentUser(updatedUser);
      setPassengerDetails((prev) => ({
        ...prev,
        fullName,
        phone,
      }));

      showToast("Profile saved successfully.", "success");
    } catch (error) {
      console.error("Profile save failed:", error);
      showToast(
        error?.message || "Could not save your profile. Please try again.",
        "error",
      );
    }
  };

  // Flash Toast Helper
  const showToast = (msg, type = "info") => {
    setToastMsg({ text: msg, type });
    setTimeout(() => setToastMsg(null), 4000);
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
          "Temporary seat reservation timeout expired. Seats released back to inventory.",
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
    }
  }, [currentView]);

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
            "Your 10-minute seat lock has expired. Please select seats again.",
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

  // Computed stops sequence
  const fromStop =
    AUTHORIZED_STOPS.find((s) => s.id === searchQuery.fromStopId) ||
    AUTHORIZED_STOPS[0];
  const toStop =
    AUTHORIZED_STOPS.find((s) => s.id === searchQuery.toStopId) ||
    AUTHORIZED_STOPS[8];
  const isReverseTrip = fromStop.sequence >= toStop.sequence;

  // Filter Available Trips with Segment-Based Availability & Group Size Criteria
  // OPERATOR 24H ACTIVATION — a trip is visible to passengers only while
  // its operator is active. Trips whose operator record is unknown
  // (seed/demo trips) stay visible. Defined before searchResults because
  // the useMemo below calls it during render.
  const isTripOperatorActive = (trip) => {
    if (!trip?.operatorId) return true;
    const operator = operatorStatusList.find(
      (u) => u.operatorId === trip.operatorId || u.id === trip.operatorId,
    );
    if (!operator) return true;
    return isOperatorActive(operator, nowTick);
  };

  const searchResults = useMemo(() => {
    if (isReverseTrip) return [];

    // Collapse duplicate schedules (same vehicle, route, date and departure).
    // This prevents duplicate cards if older writes created duplicate trip docs.
    const seenSchedules = new Set();

    return trips
      .filter((t) => t.status === "SCHEDULED")
      .filter((t) => !t.date || t.date >= new Date().toISOString().slice(0, 10)) // hide past trips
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
      // Journey date: only trips running on the date the passenger picked.
      // Trips without a date (legacy/seed) still show; a cleared date
      // input also falls back to showing all upcoming trips.
      .filter(
        (t) =>
          !searchQuery.date || !t.date || t.date === searchQuery.date,
      )
      // Operator activation: only trips of currently-active operators are
      // shown to passengers. Expired/inactive operators are hidden here;
      // existing confirmed bookings are NOT affected (they stand).
      .filter((t) => isTripOperatorActive(t))
      .map((t) => {
        const vehicle = vehicles.find((v) => v.id === t.vehicleId);
        const capacity = vehicle ? vehicle.approvedCapacity : 12;
        const occupied = getOccupiedSeatsForSegment(
          t.id,
          fromStop.sequence,
          toStop.sequence,
          bookings,
          effectiveSeatLocks,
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
    seatLocks,
    searchQuery,
    fromStop,
    toStop,
    isReverseTrip,
    operatorStatusList,
    nowTick,
  ]);

  // Handle Initiating Seat Selection
  const startSeatSelection = (tripResult) => {
    if (!currentUser) {
      openAuth("login");
      showToast("Please log in to reserve seats.", "info");
      return;
    }
    setSelectedTrip(tripResult);
    setSelectedSeats([]);
    setActiveLockTimer(null);
    setCurrentView("SEATS");
  };

  // Seat Click Handler
  const toggleSeatSelection = (seatNum) => {
    const occupied = getOccupiedSeatsForSegment(
      selectedTrip.id,
      fromStop.sequence,
      toStop.sequence,
      bookings,
      effectiveSeatLocks,
    );
    if (occupied.includes(seatNum)) {
      showToast(
        `Seat #${seatNum} is already reserved for this segment of the expressway.`,
        "error",
      );
      return;
    }

    if (selectedSeats.includes(seatNum)) {
      setSelectedSeats((prev) => prev.filter((s) => s !== seatNum));
    } else {
      if (selectedSeats.length >= searchQuery.passengersCount) {
        showToast(
          `You searched for ${searchQuery.passengersCount} passenger(s). Deselect a seat first.`,
          "info",
        );
        return;
      }
      setSelectedSeats((prev) => [...prev, seatNum].sort((a, b) => a - b));
    }
  };

  // Lock Seats and Proceed to Checkout
  const proceedToCheckout = () => {
    if (selectedSeats.length !== searchQuery.passengersCount) {
      showToast(
        `Please select exactly ${searchQuery.passengersCount} seat(s) for your group.`,
        "warning",
      );
      return;
    }

    // Concurrency Check: re-verify no seat was snatched in the background
    const occupied = getOccupiedSeatsForSegment(
      selectedTrip.id,
      fromStop.sequence,
      toStop.sequence,
      bookings,
      effectiveSeatLocks,
    );
    const collision = selectedSeats.some((s) => occupied.includes(s));
    if (collision) {
      showToast(
        "One or more selected seats were just locked by another passenger. Please pick again.",
        "error",
      );
      return;
    }

    // Create 10-minute lock
    const lockObj = {
      lockId: "LOCK-" + Date.now(),
      tripId: selectedTrip.id,
      seats: selectedSeats,
      originSeq: fromStop.sequence,
      destSeq: toStop.sequence,
      expiresAt: Date.now() + 10 * 60 * 1000, // 10 minutes
    };

    setSeatLocks((prev) => [...prev, lockObj]);
    // Mirror the lock to Firestore so other users see the seats live.
    // Failure is safe: the local lock still holds this user's seats.
    createRemoteSeatLock({
      tripId: lockObj.tripId,
      seats: lockObj.seats,
      originSeq: lockObj.originSeq,
      destSeq: lockObj.destSeq,
      userId: currentUser?.id,
    })
      .then((remoteLockId) => {
        ownRemoteLockRef.current = remoteLockId;
      })
      .catch((err) => {
        console.warn("Remote seat lock failed, local lock still active:", err);
      });
    setActiveLockTimer(600); // 600 seconds
    setCurrentView("CHECKOUT");
    showToast(
      "Seats temporarily locked for 10:00 minutes. Please complete advance payment.",
      "info",
    );
  };

  // OPERATOR 24H ACTIVATION (₹30 recharge) — see src/lib/activation.js.
  // The activation is published to the cloud (operatorStatus + users mirror).
  // If the cloud write fails, the operator is NOT active — the failure is
  // shown instead of pretending the recharge worked.
  const completeOperatorActivation = async (paymentId) => {
    if (!currentUser) return;
    // Countdown starts exactly at this recharge moment (restarts even if
    // the operator is still active from a previous recharge).
    const newActiveUntil = computeNewActiveUntil(Date.now());
    setActivationProcessing(true);
    const published = await mirrorActivationToFirestore(
      currentUser.id,
      newActiveUntil,
      currentUser.businessName || "",
    );
    setActivationProcessing(false);
    if (!published) {
      showToast(
        "Recharge received, but activation could not be saved to the cloud. Check your connection and try again — your trips stay hidden until it saves.",
        "error",
      );
      return;
    }
    setCurrentUser({ ...currentUser, activeUntil: newActiveUntil });
    const expiryLabel = new Date(newActiveUntil).toLocaleString(
      "en-IN",
      { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
    );
    showToast(`Activation successful! You are active until ${expiryLabel}.`, "success");
  };

  // ₹30 recharge for 24h operator activation — same Razorpay test-mode /
  // simulated pattern as the passenger advance (the passenger advance).
  const handleOperatorRecharge = async () => {
    if (!currentUser || activationProcessing) return;
    if (!isRazorpayConfigured()) {
      setActivationProcessing(true);
      completeOperatorActivation(null);
      return;
    }
    setActivationProcessing(true);
    try {
      await openRazorpayCheckout({
        amountRupees: ACTIVATION_RECHARGE_RUPEES,
        description: "ConfirmSeat operator activation — 24 hours",
        prefill: {
          name: currentUser.businessName || currentUser.fullName || "",
          email: currentUser.email || "",
          phone: currentUser.phone || "",
        },
        onSuccess: (response) => {
          completeOperatorActivation(response?.razorpay_payment_id || null);
        },
        onDismiss: () => {
          setActivationProcessing(false);
          showToast("Payment was not completed. Your activation is unchanged.", "warning");
        },
      });
    } catch (err) {
      console.warn(
        "Razorpay checkout failed, falling back to demo recharge:",
        err,
      );
      showToast(
        "Razorpay could not be opened — continuing with demo recharge.",
        "warning",
      );
      completeOperatorActivation(null);
    }
  };
  // Execute ₹20 Advance Payment (Sandbox Verification Engine)
  const executeAdvancePayment = (simulateFailure = false) => {
    setPaymentSimState("PROCESSING");

    setTimeout(async () => {
      if (simulateFailure) {
        setPaymentSimState("FAILED");
        showToast(
          "Sandbox Payment failed: Bank authorization declined. Seats remain locked until timer ends.",
          "error",
        );
        return;
      }

      // Atomic Booking Creation
      const bookingId = "CS-" + Math.floor(100000 + Math.random() * 900000);
      const totalFare = selectedTrip.farePerPassenger * selectedSeats.length;
      const advancePaid = 20 * selectedSeats.length;
      const balanceDue = totalFare - advancePaid;

      const newBooking = {
        id: bookingId,
        passengerId: currentUser.id,
        operatorId: selectedTrip.operatorId || "",
        tripId: selectedTrip.id,
        vehicleId: selectedTrip.vehicleId,
        passengerName: passengerDetails.fullName,
        passengerPhone: passengerDetails.phone,
        passengerEmail: passengerDetails.email,
        seats: selectedSeats,
        originId: fromStop.id,
        destinationId: toStop.id,
        originSeq: fromStop.sequence,
        destSeq: toStop.sequence,
        totalFare,
        advancePaid, // Strict rule: ₹20 belongs strictly to operator
        balanceDue,
        paymentStatus: "ADVANCE_PAID",
        balanceStatus: "PENDING",
        balanceMethod:
          selectedTrip.acceptedPaymentMethods === "APP" ? "APP" : "ON_BOARD",
        operatorReportedCollected: false,
        bookingTime: new Date()
          .toISOString()
          .replace("T", " ")
          .substring(0, 16),
        groupSize: selectedSeats.length,
        status: "CONFIRMED",
      };

      // Cloud commit (Phase 1 migration). Hold the seats for other passengers
      // first, then write the booking doc. If either step fails the booking
      // is aborted — the user stays on checkout with their 10-minute lock
      // intact and sees an error. The bookings listener adds the confirmed
      // booking to state; nothing is committed locally.
      try {
        const departureMillis = Date.parse(
          `${selectedTrip.date || ""}T${selectedTrip.departureTime || "00:00"}:00`,
        );
        await createBookingHoldLock({
          tripId: selectedTrip.id,
          seats: selectedSeats,
          originSeq: fromStop.sequence,
          destSeq: toStop.sequence,
          userId: currentUser.id,
          bookingId,
          expiresAtMillis: departureMillis,
        });
        await createBookingFirestore(newBooking);
      } catch (error) {
        console.error("Could not save booking to Firestore:", error);
        await releaseBookingHoldLock(bookingId);
        setPaymentSimState("FAILED");
        showToast(
          "Booking could not be saved — check your connection and try again. No seat was confirmed.",
          "error",
        );
        return;
      }

      // Release the 10-minute remote lock — the long-lived hold now blocks
      // these seats for other passengers until departure.
      releaseRemoteSeatLock(ownRemoteLockRef.current);
      ownRemoteLockRef.current = null;
      setSeatLocks((prev) =>
        prev.filter(
          (l) =>
            !(
              l.tripId === selectedTrip.id &&
              l.seats.some((s) => selectedSeats.includes(s))
            ),
        ),
      );

      // Log audit
      const logEntry = {
        id: "LOG-" + Date.now(),
        time: new Date().toLocaleTimeString(),
        role: "PASSENGER",
        message: `Booking ${bookingId} confirmed: ₹${advancePaid} advance paid for seats [${selectedSeats.join(", ")}] on route ${fromStop.id}->${toStop.id}.`,
      };
      setAuditLogs((prev) => [logEntry, ...prev]);

      setLatestBooking(newBooking);
      setPaymentSimState("SUCCESS");
      setActiveLockTimer(null);
      setCurrentView("SUCCESS");
      showToast(
        `Seat confirmed! ₹${advancePaid} operator advance authorized.`,
        "success",
      );
    }, 1200);
  };

  // Cancel a Booking with Refund Policy Rules (Firestore, Phase 1).
  const handleCancelBooking = async (bookingId) => {
    const bkg = bookings.find((b) => b.id === bookingId);
    if (!bkg) return;

    // Refund policy: Advance of ₹20 has operator processing terms
    const refundAmt = Math.max(0, bkg.advancePaid - 10 * bkg.groupSize); // ₹10 convenience retention per policy demo

    try {
      await cancelBookingFirestore(bookingId, refundAmt);
    } catch (error) {
      console.error("Could not cancel booking in Firestore:", error);
      showToast(
        "Cancellation could not be saved — check your connection and try again.",
        "error",
      );
      return;
    }
    // Release the seat hold so the seats free up for other passengers.
    await releaseBookingHoldLock(bookingId);

    const logEntry = {
      id: "LOG-" + Date.now(),
      time: new Date().toLocaleTimeString(),
      role: "PASSENGER",
      message: `Booking ${bookingId} cancelled. Refund of ₹${refundAmt} queued to original mode. Seats released to segment inventory.`,
    };
    setAuditLogs((prev) => [logEntry, ...prev]);
    showToast(
      `Booking cancelled. ₹${refundAmt} operator advance refund processed under pilot policy.`,
      "info",
    );
  };

  // Support Center: Firestore (Phase 3 migration).
  const handleSupportSubmit = async (event) => {
    event.preventDefault();
    if (!currentUser) {
      openAuth("login");
      showToast("Please log in to contact support.", "info");
      return;
    }
    const subject = supportForm.subject.trim();
    const description = supportForm.description.trim();
    if (!subject || !description) {
      showToast("Enter a subject and describe the problem.", "error");
      return;
    }
    const ticket = {
      id: "CS-HELP-" + Date.now().toString().slice(-8),
      userId: currentUser.id,
      userName:
        currentUser.fullName || currentUser.businessName || "ConfirmSeat user",
      userEmail: currentUser.email || "",
      userPhone: currentUser.phone || "",
      userRole:
        currentUser.role === "OPERATOR"
          ? "OPERATOR"
          : currentUser.email?.toLowerCase() === ADMIN_EMAIL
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
    const next = [ticket, ...supportTickets];
    setSupportTickets(next);
    setSupportForm({
      category: "Booking problem",
      priority: "Normal",
      subject: "",
      description: "",
      bookingId: "",
    });
    showToast("Support request submitted: " + ticket.id, "success");
  };

  const handleSupportTicketUpdate = async (ticketId, status) => {
    const existing = supportTickets.find((t) => t.id === ticketId);
    if (!existing) return;
    const reply = (
      window.prompt(
        "Add a response for the user (optional):",
        existing.adminReply || "",
      ) || ""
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
    setAuditLogs((prev) => [
      {
        id: "LOG-" + Date.now(),
        time: new Date().toLocaleTimeString(),
        role: "ADMIN",
        message: "Updated support ticket " + ticketId + " to " + status + ".",
      },
      ...prev,
    ]);
    showToast("Support ticket updated.", "success");
  };

  // SOS / emergency incident reporting. Firestore (Phase 3 migration).
  const handleSosSubmit = async (event) => {
    event.preventDefault();
    if (!currentUser) {
      openAuth("login");
      showToast("Please log in to report an incident.", "info");
      return;
    }
    const description = sosForm.description.trim();
    if (description.length < 8) {
      showToast("Please describe the emergency briefly.", "error");
      return;
    }
    const incident = {
      id: "CS-SOS-" + Date.now().toString().slice(-8),
      userId: currentUser.id,
      userName:
        currentUser.fullName || currentUser.businessName || "ConfirmSeat user",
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
    setAuditLogs((prev) => [
      {
        id: "LOG-" + Date.now(),
        time: new Date().toLocaleTimeString(),
        role: "SOS",
        message: "Emergency report submitted: " + incident.id + ".",
      },
      ...prev,
    ]);
    showToast(
      "SOS report saved: " +
        incident.id +
        ". If anyone is in immediate danger, call 112 now.",
      "success",
    );
  };

  const handleSosStatusUpdate = (incidentId, status) => {
    const next = sosIncidents.map((item) =>
      item.id === incidentId
        ? { ...item, status, updatedAt: new Date().toISOString() }
        : item,
    );
    setSosIncidents(next);
    setAuditLogs((prev) => [
      {
        id: "LOG-" + Date.now(),
        time: new Date().toLocaleTimeString(),
        role: "ADMIN",
        message: "Updated SOS incident " + incidentId + " to " + status + ".",
      },
      ...prev,
    ]);
    showToast("SOS incident status updated.", "success");
  };

  const getTripStartEligibility = (trip) => {
    if (!trip?.date || !trip?.departureTime) {
      return { eligible: false, departureAt: null, message: "Departure date/time is missing." };
    }
    // Trip date/time are interpreted in the operator's device local timezone.
    const departureAt = new Date(`${trip.date}T${trip.departureTime}`);
    if (Number.isNaN(departureAt.getTime())) {
      return { eligible: false, departureAt: null, message: "Departure date/time is invalid." };
    }
    const startAt = departureAt.getTime() - 60 * 60 * 1000;
    return {
      eligible: clockNow >= startAt,
      departureAt,
      startAt,
      message: clockNow < startAt
        ? `Available from ${new Date(startAt).toLocaleString()}`
        : "You can start this trip now.",
    };
  };

  const handleStartTrip = (tripId) => {
    const target = trips.find(
      (t) => t.id === tripId && t.operatorId === currentUser?.id,
    );
    if (!currentUser || currentUser.role !== "OPERATOR" || !target) {
      showToast("Only the assigned operator can start this trip.", "error");
      return;
    }
    const eligibility = getTripStartEligibility(target);
    if (!eligibility.eligible) {
      showToast(
        eligibility.message || "You can start this trip only one hour before departure.",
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
      showToast("Only the assigned operator can complete this trip.", "error");
      return;
    }

    const target = trips.find(
      (trip) => trip.id === tripId && trip.operatorId === currentUser.id,
    );
    if (!target || target.status !== "AWAITING_COMPLETION") {
      showToast("This trip is not yet awaiting completion confirmation.", "error");
      return;
    }

    if (!window.confirm("Confirm that this trip has reached its destination and is completed?")) {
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

      setAuditLogs((previous) => [
        {
          id: "LOG-" + Date.now(),
          time: new Date().toLocaleTimeString(),
          role: "OPERATOR",
          message: "Operator confirmed trip " + tripId + " as completed.",
        },
        ...previous,
      ]);
      showToast("Trip marked as completed. It is now in Past Trips.", "success");
    } catch (error) {
      console.error("Could not complete trip:", error);
      showToast(error?.message || "Could not confirm trip completion.", "error");
    }
  };


  const confirmStartTrip = async () => {
    const tripId = tripStartCandidate?.id;
    if (!tripId) return;

    if (!currentUser || currentUser.role !== "OPERATOR") {
      showToast("Only the assigned operator can start this trip.", "error");
      return;
    }
    const target = trips.find(
      (t) => t.id === tripId && t.operatorId === currentUser.id,
    );
    if (!target) {
      showToast("Trip not found for this operator.", "error");
      return;
    }

    // Recheck eligibility at confirmation time; never trust the button state.
    const eligibility = getTripStartEligibility(target);
    if (!eligibility.eligible) {
      showToast(
        eligibility.message || "You can start this trip only one hour before departure.",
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
        throw new Error(latestEligibility.message || "Trip start is not yet available.");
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
      setAuditLogs((prev) => [
        {
          id: "LOG-" + Date.now(),
          time: new Date().toLocaleTimeString(),
          role: "OPERATOR",
          message: "Trip " + tripId + " started.",
        },
        ...prev,
      ]);
      showToast(
        "Trip started. SOS quick access is now available in the lower corner.",
        "success",
      );
      setTripStartCandidate(null);
    } catch (error) {
      console.error("Could not start trip:", error);
      showToast(error?.message || "Could not start trip. Check your connection and Firestore rules.", "error");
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
        "Location is not supported by this browser. Enter a landmark manually.",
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
          "Could not access location. Allow location permission or enter a landmark.",
          "error",
        ),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  };

  // Operator Action: Report Balance Payment Collected On-Board (Firestore, Phase 1).
  const handleOperatorCollectBalance = async (bookingId) => {
    try {
      await markBalanceCollectedFirestore(bookingId);
    } catch (error) {
      console.error("Could not record balance collection in Firestore:", error);
      showToast(
        "Balance could not be recorded — check your connection and try again.",
        "error",
      );
      return;
    }

    const logEntry = {
      id: "LOG-" + Date.now(),
      time: new Date().toLocaleTimeString(),
      role: "OPERATOR",
      message: `Balance for ${bookingId} recorded as 'Operator Reported' (Cash/Direct UPI).`,
    };
    setAuditLogs((prev) => [logEntry, ...prev]);
    showToast(
      'Balance marked as collected. Stamped as "Operator Reported".',
      "success",
    );
  };

  // Admin Action: approve or reject an operator request (identity, licence and vehicle documents)
  const handleOperatorDecision = async (u, approved) => {
    let reason = "";
    if (!approved) {
      reason = (
        window.prompt(
          "Reason for rejecting this request (shown to the applicant):",
        ) || ""
      ).trim();
      if (!reason) return;
    }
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
          "Could not save the decision to Firestore. Check admin authorization and rules.",
          "error",
        );
        return;
      }
    }
    // Operator approval is stored in operatorApplications/{uid}; do not mutate a browser user list.

    if (approved && u.operatorProfile?.vehicle) {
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
        layoutType: type ? type.layout : "2x2",
        documents: {
          rc: "VERIFIED",
          fitness: "VERIFIED",
          permit: "VERIFIED",
          insurance: "VERIFIED",
        },
        status: "APPROVED",
        rating: 0,
      };
      setVehicles((prev) => [
        ...prev.filter((x) => x.id !== newVeh.id),
        newVeh,
      ]);

    }

    setAuditLogs((prev) => [
      {
        id: "LOG-" + Date.now(),
        time: new Date().toLocaleTimeString(),
        role: "ADMIN",
        message:
          (approved ? "Approved" : "Rejected") +
          " operator request for " +
          u.email +
          (approved
            ? ". Registered vehicle automatically approved for trip publishing."
            : ": " + reason),
      },
      ...prev,
    ]);
    setToastMsg({
      text: approved
        ? u.fullName +
          " approved as operator. Their registered vehicle is also approved; they can publish trips now."
        : "Request rejected. The applicant will see your reason when they log in.",
      type: approved ? "success" : "info",
    });
    setCurrentView("ADMIN_DASH");
  };

  // Admin Action: Verify Vehicle Document & Approve Vehicle (Firestore, Phase 4).
  const handleAdminVehicleDecision = async (vehId, approved) => {
    const docState = approved ? "VERIFIED" : "REJECTED";
    try {
      await updateDoc(doc(db, "vehicles", vehId), {
        status: approved ? "APPROVED" : "REJECTED",
        documents: {
          rc: docState,
          fitness: docState,
          permit: docState,
          insurance: docState,
        },
      });
    } catch (error) {
      console.error("Could not save vehicle decision to Firestore:", error);
      showToast(
        "Vehicle decision could not be saved — check your connection and admin access, then try again.",
        "error",
      );
      return;
    }
    setVehicles((prev) =>
      prev.map((v) => {
        if (v.id === vehId) {
          return {
            ...v,
            status: approved ? "APPROVED" : "REJECTED",
            documents: {
              rc: approved ? "VERIFIED" : "REJECTED",
              fitness: approved ? "VERIFIED" : "REJECTED",
              permit: approved ? "VERIFIED" : "REJECTED",
              insurance: approved ? "VERIFIED" : "REJECTED",
            },
          };
        }
        return v;
      }),
    );

    const logEntry = {
      id: "LOG-" + Date.now(),
      time: new Date().toLocaleTimeString(),
      role: "ADMIN",
      message: `Vehicle ${vehId} ${approved ? "APPROVED for passenger transit" : "REJECTED by Transport Officer"}.`,
    };
    setAuditLogs((prev) => [logEntry, ...prev]);
    showToast(
      `Vehicle ${vehId} marked as ${approved ? "APPROVED" : "REJECTED"}.`,
      approved ? "success" : "error",
    );
  };

  const renderOperatorSignupForm = () => {
    const f = opForm;
    const OP_INPUT =
      "w-full border border-slate-300 rounded-xl px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-teal";
    const OP_LABEL = "block text-xs font-bold text-slate-600 mb-1.5";
    const steps = ["Account", "Identity", "Vehicle", "Review"];
    const heading = [
      "",
      "Your account",
      "Driver identity and licence",
      "Vehicle details",
      "Review and submit",
    ][opStep];
    const intro = [
      "",
      "Create the login you will use for the operator portal.",
      "We check that the person driving or running the vehicle is licensed and identified.",
      "Enter the vehicle exactly as it appears on its RC, permit, fitness certificate and insurance.",
      "Check everything. An admin verifies these details before you get access.",
    ][opStep];
    const field = (label, key, o = {}) => (
      <div className={o.span2 ? "sm:col-span-2" : ""}>
        <label className={OP_LABEL}>{label}</label>
        <input
          type={o.type || "text"}
          inputMode={o.inputMode}
          maxLength={o.maxLength}
          placeholder={o.placeholder || ""}
          autoComplete="off"
          value={f[key]}
          className={OP_INPUT}
          onChange={(e) =>
            setOp(key, o.upper ? e.target.value.toUpperCase() : e.target.value)
          }
        />
        {o.hint && <p className="text-[11px] text-slate-400 mt-1">{o.hint}</p>}
      </div>
    );
    const fileField = (key) => (
      <div>
        <label className={OP_LABEL}>{OP_DOC_LABELS[key]}</label>
        <input
          type="file"
          accept="image/*,application/pdf"
          onChange={(e) =>
            handleOpDoc(key, e.target.files && e.target.files[0])
          }
          className="w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-bold file:text-slate-700"
        />
        {f.docs[key] ? (
          <p className="text-[11px] text-emerald-700 mt-1 break-all">
            <i className="fa-solid fa-circle-check mr-1"></i>
            {f.docs[key].name}
          </p>
        ) : (
          <p className="text-[11px] text-slate-400 mt-1">
            PDF, JPG or PNG, up to 5 MB
          </p>
        )}
      </div>
    );
    const row = (k, v) => (
      <div className="flex justify-between gap-4 text-xs py-1.5 border-b border-slate-100 last:border-0">
        <span className="text-slate-500 shrink-0">{k}</span>
        <span className="font-bold text-slate-800 text-right break-all">
          {v || "—"}
        </span>
      </div>
    );
    const review = (title, step, rows) => (
      <div className="rounded-xl border border-slate-200 p-4">
        <div className="flex justify-between items-center mb-1">
          <h3 className="text-sm font-extrabold text-brand-navy">{title}</h3>
          <button
            type="button"
            onClick={() => {
              setAuthError("");
              setOpStep(step);
            }}
            className="text-xs font-bold text-brand-teal hover:underline"
          >
            Edit
          </button>
        </div>
        {rows}
      </div>
    );
    const dlType = OP_DL_TYPES.find((t) => t.id === f.dlType);
    const aadhaarDigits = f.aadhaar.replace(/\s/g, "");

    return (
      <form onSubmit={handleAuthSubmit} className="space-y-5" noValidate>
        <ol className="flex gap-2">
          {steps.map((label, i) => (
            <li
              key={label}
              className="flex-1"
              aria-current={opStep === i + 1 ? "step" : undefined}
            >
              <div
                className={`h-1.5 rounded-full ${opStep >= i + 1 ? "bg-brand-teal" : "bg-slate-200"}`}
              ></div>
              <div
                className={`mt-1.5 text-[11px] font-bold ${opStep === i + 1 ? "text-brand-navy" : "text-slate-400"}`}
              >
                {label}
              </div>
            </li>
          ))}
        </ol>

        <div>
          <h2 className="text-lg font-extrabold text-brand-navy">{heading}</h2>
          <p className="text-xs text-slate-500 mt-0.5">{intro}</p>
        </div>

        {opStep === 1 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {field("Operator or business name", "businessName", {
              span2: true,
              placeholder: "For example, Awadh Royal Express",
            })}
            <div>
              <label className={OP_LABEL}>Full name</label>
              <input
                autoComplete="name"
                value={authForm.fullName}
                onChange={(e) =>
                  setAuthForm((p) => ({ ...p, fullName: e.target.value }))
                }
                className={OP_INPUT}
                placeholder="Your full name"
              />
            </div>
            <div>
              <label className={OP_LABEL}>Phone number</label>
              <input
                type="tel"
                autoComplete="tel"
                value={authForm.phone}
                onChange={(e) =>
                  setAuthForm((p) => ({ ...p, phone: e.target.value }))
                }
                className={OP_INPUT}
                placeholder="+91 98765 43210"
              />
            </div>
            <div className="sm:col-span-2">
              <label className={OP_LABEL}>Email address</label>
              <input
                type="email"
                autoComplete="email"
                value={authForm.email}
                onChange={(e) =>
                  setAuthForm((p) => ({ ...p, email: e.target.value }))
                }
                className={OP_INPUT}
                placeholder="you@example.com"
              />
            </div>
            <div>
              <label className={OP_LABEL}>Password</label>
              <input
                type="password"
                autoComplete="new-password"
                value={authForm.password}
                onChange={(e) =>
                  setAuthForm((p) => ({ ...p, password: e.target.value }))
                }
                className={OP_INPUT}
                placeholder="At least 8 characters"
              />
            </div>
            <div>
              <label className={OP_LABEL}>Confirm password</label>
              <input
                type="password"
                autoComplete="new-password"
                value={authForm.confirmPassword}
                onChange={(e) =>
                  setAuthForm((p) => ({
                    ...p,
                    confirmPassword: e.target.value,
                  }))
                }
                className={OP_INPUT}
                placeholder="Re-enter password"
              />
            </div>
          </div>
        )}

        {opStep === 2 && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {field("Date of birth", "dob", { type: "date" })}
              {field("Name on driving licence", "dlName", {
                placeholder: "As printed on the licence",
              })}
              {field("Driving licence number", "dlNumber", {
                upper: true,
                placeholder: "UP3220110012345",
                hint: "State code, RTO code, year and serial number. Spaces are fine.",
              })}
              {field("Issuing RTO", "dlRto", {
                placeholder: "For example, RTO Lucknow",
              })}
              <div>
                <label className={OP_LABEL}>Licence class</label>
                <select
                  value={f.dlType}
                  onChange={(e) => setOp("dlType", e.target.value)}
                  className={OP_INPUT}
                >
                  {OP_DL_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              {field("Licence valid until", "dlValidUpto", { type: "date" })}
              {field("PSV badge number", "psvBadge", {
                upper: true,
                placeholder: "Public service vehicle badge",
                hint: "Required to carry paying passengers.",
              })}
              {fileField("dl")}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div>
                <label className={OP_LABEL}>Aadhaar number</label>
                <div className="flex gap-2">
                  <input
                    inputMode="numeric"
                    maxLength={12}
                    autoComplete="off"
                    value={f.aadhaar}
                    disabled={aadhaarOtp.verified}
                    onChange={(e) => {
                      setOp(
                        "aadhaar",
                        e.target.value.replace(/\D/g, "").slice(0, 12),
                      );
                      setAadhaarOtp({ sent: false, code: "", verified: false });
                    }}
                    className={OP_INPUT + " disabled:bg-slate-100"}
                    placeholder="12-digit Aadhaar number"
                  />
                  <button
                    type="button"
                    onClick={sendAadhaarOtp}
                    disabled={aadhaarOtp.verified}
                    className="shrink-0 rounded-xl bg-brand-navy hover:bg-brand-slate disabled:opacity-40 text-white text-xs font-bold px-4"
                  >
                    Send OTP
                  </button>
                </div>
              </div>
              {aadhaarOtp.sent && !aadhaarOtp.verified && (
                <div>
                  <label className={OP_LABEL}>
                    OTP sent to the mobile number linked with Aadhaar
                  </label>
                  <div className="flex gap-2">
                    <input
                      inputMode="numeric"
                      maxLength={6}
                      value={aadhaarOtp.code}
                      onChange={(e) =>
                        setAadhaarOtp((p) => ({
                          ...p,
                          code: e.target.value.replace(/\D/g, ""),
                        }))
                      }
                      className={OP_INPUT}
                      placeholder="6-digit OTP"
                    />
                    <button
                      type="button"
                      onClick={verifyAadhaarOtp}
                      className="shrink-0 rounded-xl bg-brand-teal hover:bg-brand-tealDark text-white text-xs font-bold px-4"
                    >
                      Verify
                    </button>
                  </div>
                </div>
              )}
              {aadhaarOtp.verified && (
                <p className="text-xs font-bold text-emerald-700">
                  <i className="fa-solid fa-circle-check mr-1"></i>Aadhaar
                  verified: XXXX XXXX {aadhaarDigits.slice(-4)}
                </p>
              )}
              <p className="text-[11px] leading-relaxed text-slate-500">
                Only the last 4 digits are saved. Demo mode: no SMS is sent and
                the OTP is {DEMO_AADHAAR_OTP}. A live version must verify
                through a UIDAI-licensed e-KYC provider or DigiLocker.
              </p>
            </div>
          </div>
        )}

        {opStep === 3 && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {field("Registration number", "vehReg", {
                upper: true,
                placeholder: "UP 32 CZ 8920",
              })}
              <div>
                <label className={OP_LABEL}>Vehicle type</label>
                <select
                  value={f.vehCategory}
                  onChange={(e) => setOp("vehCategory", e.target.value)}
                  className={OP_INPUT}
                >
                  {OP_VEHICLE_TYPES.map((t) => (
                    <option key={t.label} value={t.label}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              {field("Make and model", "vehModel", {
                placeholder: "For example, Force Traveller 3700",
              })}
              {field("Year of manufacture", "vehYear", {
                inputMode: "numeric",
                maxLength: 4,
                placeholder: "2022",
              })}
              {field("Seating capacity on RC", "vehCapacity", {
                inputMode: "numeric",
                maxLength: 2,
                placeholder: "12",
                hint: "Passengers only, excluding the driver. You cannot publish more seats than this.",
              })}
              {field("Registered owner (as on RC)", "rcOwner", {
                placeholder: "Owner name on the RC",
              })}
              {field("Permit number", "permitNo", { upper: true })}
              {field("Permit valid until", "permitValidUpto", { type: "date" })}
              {field("Fitness certificate valid until", "fitnessValidUpto", {
                type: "date",
              })}
              {field("Insurance valid until", "insuranceValidUpto", {
                type: "date",
              })}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              {fileField("rc")}
              {fileField("permit")}
              {fileField("fitness")}
              {fileField("insurance")}
            </div>
          </div>
        )}

        {opStep === 4 && (
          <div className="space-y-4">
            {review(
              "Account",
              1,
              <>
                {row("Business", f.businessName)}
                {row("Name", authForm.fullName)}
                {row("Phone", authForm.phone)}
                {row("Email", authForm.email)}
              </>,
            )}
            {review(
              "Identity and licence",
              2,
              <>
                {row("Date of birth", f.dob)}
                {row("Driving licence", normalizeDl(f.dlNumber))}
                {row("Name on licence", f.dlName)}
                {row("Class", dlType ? dlType.label : f.dlType)}
                {row("Issuing RTO", f.dlRto)}
                {row("Valid until", f.dlValidUpto)}
                {row("PSV badge", f.psvBadge)}
                {row(
                  "Aadhaar",
                  aadhaarOtp.verified
                    ? "XXXX XXXX " + aadhaarDigits.slice(-4) + " (OTP verified)"
                    : "Not verified",
                )}
                {row("Licence file", f.docs.dl && f.docs.dl.name)}
              </>,
            )}
            {review(
              "Vehicle",
              3,
              <>
                {row("Registration", formatReg(f.vehReg))}
                {row("Type", f.vehCategory)}
                {row(
                  "Make and model",
                  f.vehModel + (f.vehYear ? " (" + f.vehYear + ")" : ""),
                )}
                {row("Seats on RC", f.vehCapacity)}
                {row("Registered owner", f.rcOwner)}
                {row("Permit", f.permitNo + " until " + f.permitValidUpto)}
                {row("Fitness valid until", f.fitnessValidUpto)}
                {row("Insurance valid until", f.insuranceValidUpto)}
                {row(
                  "Documents",
                  ["rc", "permit", "fitness", "insurance"].filter(
                    (k) => f.docs[k],
                  ).length + " of 4 uploaded",
                )}
              </>,
            )}
            <label className="flex items-start gap-3 text-xs text-slate-600 leading-relaxed cursor-pointer">
              <input
                type="checkbox"
                checked={f.consent}
                onChange={(e) => setOp("consent", e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-teal-600"
              />
              <span>
                I confirm these details and documents are mine and accurate.
                Confirm Seat may verify them with the transport authorities, and
                I understand that false details lead to rejection.
              </span>
            </label>
          </div>
        )}

        {authError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs p-3"
          >
            <i className="fa-solid fa-circle-exclamation mr-1.5"></i>
            {authError}
          </div>
        )}

        <div className="flex gap-3">
          {opStep > 1 && (
            <button
              type="button"
              onClick={() => {
                setAuthError("");
                setOpStep(opStep - 1);
              }}
              className="rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 font-bold py-3.5 px-5 text-sm"
            >
              Back
            </button>
          )}
          <button
            disabled={authBusy}
            type="submit"
            className="flex-1 rounded-xl bg-brand-teal hover:bg-brand-tealDark disabled:opacity-60 text-white font-extrabold py-3.5 text-sm shadow-md"
          >
            {authBusy
              ? "Please wait…"
              : opStep < 4
                ? "Continue"
                : "Submit for admin review"}
          </button>
        </div>
      </form>
    );
  };
  if (authInitializing) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-brand-surface">
        <div className="text-center">
          <div className="text-lg font-bold text-brand-navy">ConfirmSeat</div>
          <p className="mt-2 text-sm text-slate-500">
            Restoring your session...
          </p>
        </div>
      </div>
    );
  }
  return (
    <div className="min-h-screen flex flex-col bg-brand-surface text-brand-navy">
      {/* TOP ANNOUNCEMENT & PILOT BANNER */}
      <div className="bg-brand-navy text-slate-200 text-xs py-1.5 px-4 border-b border-brand-slate flex flex-wrap justify-between items-center gap-2">
        <div className="flex items-center space-x-2">
          <span className="bg-teal-500/20 text-teal-400 font-bold px-2 py-0.5 rounded text-[10px] tracking-wide border border-teal-500/30">
            PURVANCHAL EXPRESSWAY PILOT
          </span>
          <span className="hidden sm:inline">
            Approved Interchanges & Toll Plazas Only • Zero Unlawful Ramp
            Boarding
          </span>
        </div>
        <div className="flex items-center space-x-3 text-[11px]">
          <span className="text-amber-400 font-medium flex items-center">
            <i className="fa-solid fa-coins mr-1"></i> ₹20 Direct Operator
            Advance Mode Active
          </span>
          <span className="text-slate-400">|</span>
          <span className="text-teal-300">
            Demo build · data stays in this browser
          </span>
        </div>
      </div>

      {/* MAIN APP HEADER */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          {/* Brand Logo & Tagline */}
          <div
            className="flex items-center space-x-3 cursor-pointer group"
            onClick={() => setCurrentView("HOME")}
          >
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-brand-navy to-brand-teal flex items-center justify-center text-white shadow-md shadow-teal-900/10 group-hover:scale-105 transition-transform">
              <i className="fa-solid fa-chair text-lg relative">
                <span className="absolute -bottom-1 -right-1 bg-teal-400 text-brand-navy rounded-full w-3.5 h-3.5 flex items-center justify-center text-[8px] font-black">
                  ✓
                </span>
              </i>
            </div>
            <div>
              <div className="font-extrabold text-lg sm:text-xl tracking-tight text-brand-navy flex items-center">
                Confirm<span className="text-brand-teal ml-0.5">Seat</span>
                <span className="ml-2 text-[10px] uppercase font-semibold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                  UP Purvanchal
                </span>
              </div>
              <div className="text-[10px] text-slate-500 font-medium -mt-0.5 tracking-wide hidden sm:block">
                Your Journey. Your Seat. Confirmed.
              </div>
            </div>
          </div>

          {/* Navigation Links for Desktop */}
          <nav className="hidden md:flex items-center space-x-6 text-sm font-semibold text-slate-600">
            <button
              onClick={() => setCurrentView("HOME")}
              className={`hover:text-brand-teal transition-colors ${currentView === "HOME" || currentView === "SEARCH" ? "text-brand-teal" : ""}`}
            >
              <i className="fa-solid fa-compass mr-1.5"></i> Find Trips
            </button>
            <button
              onClick={() => {
                if (!currentUser) openAuth("login");
                else setCurrentView("MY_BOOKINGS");
              }}
              className={`hover:text-brand-teal transition-colors ${currentView === "MY_BOOKINGS" ? "text-brand-teal" : ""}`}
            >
              <i className="fa-solid fa-ticket mr-1.5"></i> My Bookings (
              {currentUser
                ? bookings.filter(
                    (b) =>
                      b.passengerEmail?.toLowerCase() === currentUser.email ||
                      b.passengerPhone === currentUser.phone,
                  ).length
                : 0}
              )
            </button>
            <button
              onClick={() => {
                if (!currentUser) {
                  openAuth("login");
                  showToast("Please log in to access emergency help.", "info");
                } else setCurrentView("SOS");
              }}
              className={`font-bold transition-colors ${currentView === "SOS" ? "text-rose-600" : "text-rose-500 hover:text-rose-700"}`}
            >
              <i className="fa-solid fa-triangle-exclamation mr-1.5"></i> SOS
            </button>
            <button
              onClick={() => {
                if (!currentUser) {
                  openAuth("login");
                  showToast("Please log in to contact support.", "info");
                } else setCurrentView("SUPPORT");
              }}
              className={`hover:text-brand-teal transition-colors ${currentView === "SUPPORT" ? "text-brand-teal" : ""}`}
            >
              <i className="fa-solid fa-circle-question mr-1.5"></i> Help &
              Support
            </button>
          </nav>

          {/* Role Switcher Sandbox Toolbar */}
          <div className="flex items-center space-x-2 bg-slate-100 p-1 rounded-xl border border-slate-200">
            <span className="text-[11px] font-bold text-slate-500 px-2 uppercase tracking-wider hidden lg:inline">
              Active Role:
            </span>

            <button
              onClick={() => {
                setCurrentRole("PASSENGER");
                if (
                  currentView === "OPERATOR_DASH" ||
                  currentView === "ADMIN_DASH"
                )
                  setCurrentView("HOME");
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center space-x-1 ${
                currentRole === "PASSENGER"
                  ? "bg-brand-navy text-white shadow-sm"
                  : "text-slate-600 hover:text-brand-navy hover:bg-slate-200"
              }`}
              title="Switch to Passenger View"
            >
              <i className="fa-solid fa-user text-[11px]"></i>
              <span>Passenger</span>
            </button>

            {currentUser?.role === "OPERATOR" && (
              <button
                onClick={() => {
                  setCurrentRole("OPERATOR");
                  setCurrentView("OPERATOR_DASH");
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center space-x-1 ${
                  currentRole === "OPERATOR"
                    ? "bg-brand-teal text-white shadow-sm"
                    : "text-slate-600 hover:text-brand-teal hover:bg-slate-200"
                }`}
                title="Switch to Bus/Van Operator Portal"
              >
                <i className="fa-solid fa-bus text-[11px]"></i>
                <span>Operator</span>
              </button>
            )}

            {isAdminVerified && !adminCheckLoading && (
              <button
                onClick={() => {
                  setCurrentRole("ADMIN");
                  setCurrentView("ADMIN_DASH");
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center space-x-1 ${
                  currentRole === "ADMIN"
                    ? "bg-amber-600 text-white shadow-sm"
                    : "text-slate-600 hover:text-amber-600 hover:bg-slate-200"
                }`}
                title="Switch to Transport Admin Console"
              >
                <i className="fa-solid fa-shield-check text-[11px]"></i>
                <span>Admin</span>
              </button>
            )}
          </div>

          <div className="hidden sm:flex items-center gap-2 ml-2">
            {currentUser ? (
              <>
                <button
                  onClick={() => {
                    setProfileForm({
                      fullName: currentUser.fullName || "",
                      phone: currentUser.phone || "",
                    });
                    setCurrentView("PROFILE");
                  }}
                  className="text-xs font-bold text-brand-teal border border-teal-200 rounded-lg px-3 py-2 hover:bg-teal-50"
                >
                  <i className="fa-solid fa-user mr-1"></i>Profile
                </button>
                <span
                  className="text-xs text-slate-600 max-w-28 truncate"
                  title={currentUser.email}
                >
                  {currentUser.fullName}
                </span>
                <button
                  onClick={handleLogout}
                  className="text-xs font-bold border border-slate-300 rounded-lg px-3 py-2 hover:bg-slate-100"
                >
                  Log out
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => openAuth("login", "PASSENGER")}
                  className="text-xs font-bold text-brand-navy px-2 py-2 hover:text-brand-teal"
                >
                  Passenger Login
                </button>
                <button
                  onClick={() => openAuth("login", "OPERATOR")}
                  className="text-xs font-bold text-teal-800 px-2 py-2 hover:text-brand-teal"
                >
                  Operator Login
                </button>
                <button
                  onClick={() => openAuth("signup", "PASSENGER")}
                  className="text-xs font-bold bg-brand-teal text-white rounded-lg px-3 py-2 hover:bg-brand-tealDark"
                >
                  Sign up
                </button>
              </>
            )}
          </div>
        </div>

        {/* Temporary Lock Active Banner if seats locked */}
        {activeLockTimer && activeLockTimer > 0 && (
          <div className="bg-amber-500 text-brand-navy px-4 py-1.5 text-xs font-bold flex items-center justify-between border-t border-amber-600">
            <div className="flex items-center space-x-2">
              <i className="fa-solid fa-stopwatch animate-bounce"></i>
              <span>
                Seat Reservation Lock Active for Seats: [
                {selectedSeats.join(", ")}]
              </span>
            </div>
            <div className="flex items-center space-x-2">
              <span>Expires in:</span>
              <span className="bg-brand-navy text-white px-2 py-0.5 rounded font-mono text-sm">
                {Math.floor(activeLockTimer / 60)}:
                {(activeLockTimer % 60).toString().padStart(2, "0")}
              </span>
            </div>
          </div>
        )}
      </header>

      {/* TOAST ALERTS */}
      {toastMsg && (
        <div className="fixed bottom-20 right-4 z-50 max-w-md animate-fade-in">
          <div
            className={`p-4 rounded-xl shadow-2xl text-white text-sm font-medium flex items-start space-x-3 border ${
              toastMsg.type === "error"
                ? "bg-rose-700 border-rose-500"
                : toastMsg.type === "warning"
                  ? "bg-amber-600 border-amber-400"
                  : toastMsg.type === "success"
                    ? "bg-emerald-700 border-emerald-500"
                    : "bg-brand-navy border-slate-700"
            }`}
          >
            <i
              className={`text-base mt-0.5 ${
                toastMsg.type === "error"
                  ? "fa-solid fa-circle-exclamation"
                  : toastMsg.type === "warning"
                    ? "fa-solid fa-triangle-exclamation"
                    : toastMsg.type === "success"
                      ? "fa-solid fa-circle-check"
                      : "fa-solid fa-bell"
              }`}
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
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {currentView === "AUTH" && (
          <div
            className={`${authMode === "signup" && authPurpose === "OPERATOR" ? "max-w-2xl" : "max-w-md"} mx-auto py-6 sm:py-12`}
          >
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden">
              <div className="bg-gradient-to-r from-brand-navy to-teal-800 text-white p-7">
                <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center mb-4">
                  <i className="fa-solid fa-chair text-2xl"></i>
                </div>
                <h1 className="text-2xl font-extrabold">
                  {authMode === "forgot"
                    ? "Reset your password"
                    : authMode === "signup" && authPurpose === "OPERATOR"
                      ? "Request Operator Access"
                      : authPurpose === "OPERATOR"
                        ? "Operator Login"
                        : "Login / Sign Up"}
                </h1>
                <p className="text-sm text-slate-200 mt-1">
                  {authMode === "forgot"
                    ? "Enter your registered email and we’ll send you a secure password-reset link."
                    : authMode === "signup" && authPurpose === "OPERATOR"
                      ? "Submit an operator access request. Admin approval is required."
                      : authPurpose === "OPERATOR"
                        ? "Sign in with an approved operator account to manage trips and bookings."
                        : "Book bus seats with your mobile number, Google, or email. New here? Your account is created automatically."}
                </p>
              </div>
              <div className="p-6 sm:p-7">
                {emailVerificationPending ? (
                  <section className="space-y-4" aria-live="polite">
                    <div className="w-14 h-14 rounded-2xl bg-teal-50 text-brand-teal flex items-center justify-center mx-auto">
                      <i className="fa-solid fa-envelope-circle-check text-3xl"></i>
                    </div>
                    <h2 className="text-xl font-extrabold text-center text-brand-navy">
                      Verify your email address
                    </h2>
                    <p className="text-sm text-slate-600 text-center">
                      We sent a verification link to{" "}
                      <strong>{pendingVerificationEmail}</strong>. Open that
                      email, click the link, then return to this page.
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
                      {authBusy ? "Checking…" : "I've verified — Check again"}
                    </button>
                    <button
                      type="button"
                      onClick={handleResendVerificationEmail}
                      disabled={authBusy}
                      className="w-full rounded-xl border border-slate-300 text-brand-navy font-bold py-3 text-sm disabled:opacity-60"
                    >
                      Resend verification email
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
                      Cancel and return to login
                    </button>
                    <p className="text-[11px] text-slate-400 text-center">
                      Keep this page open until verification is complete. Do not
                      share the verification link with anyone.
                    </p>
                  </section>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl mb-4">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthPurpose("PASSENGER");
                          setAuthError("");
                        }}
                        className={`py-2.5 rounded-lg text-sm font-bold ${authPurpose === "PASSENGER" ? "bg-white text-brand-navy shadow-sm" : "text-slate-500"}`}
                      >
                        Passenger
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthPurpose("OPERATOR");
                          setAuthError("");
                        }}
                        className={`py-2.5 rounded-lg text-sm font-bold ${authPurpose === "OPERATOR" ? "bg-white text-brand-teal shadow-sm" : "text-slate-500"}`}
                      >
                        Operator
                      </button>
                    </div>
                    {authMode !== "forgot" &&
                      (authPurpose === "OPERATOR" ||
                        authMethod === "email") && (
                      <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl mb-6">
                        <button
                          type="button"
                          onClick={() => {
                            setAuthMode("login");
                            setAuthError("");
                          }}
                          className={`py-2.5 rounded-lg text-sm font-bold ${authMode === "login" ? "bg-white text-brand-navy shadow-sm" : "text-slate-500"}`}
                        >
                          Log in
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAuthMode("signup");
                            setAuthError("");
                          }}
                          className={`py-2.5 rounded-lg text-sm font-bold ${authMode === "signup" ? "bg-white text-brand-navy shadow-sm" : "text-slate-500"}`}
                        >
                          Sign up
                        </button>
                      </div>
                    )}
                    {authMode === "signup" && authPurpose === "OPERATOR" ? (
                      renderOperatorSignupForm()
                    ) : authPurpose === "PASSENGER" &&
                      authMethod === "mobile" &&
                      authMode !== "forgot" ? (
                      <div className="space-y-4">
                        {phoneStep === "number" && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              handleSendPhoneOtp();
                            }}
                            className="space-y-4"
                          >
                            <div>
                              <label className="block text-xs font-bold text-slate-600 mb-1.5">
                                Mobile Number
                              </label>
                              <div className="flex gap-2">
                                <span className="shrink-0 border border-slate-300 rounded-xl px-3 py-3 text-sm font-bold text-slate-700 bg-slate-50">
                                  +91
                                </span>
                                <input
                                  required
                                  type="tel"
                                  inputMode="numeric"
                                  autoComplete="tel"
                                  value={phoneNumber}
                                  onChange={(e) =>
                                    setPhoneNumber(e.target.value)
                                  }
                                  className="w-full border border-slate-300 rounded-xl px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-teal"
                                  placeholder="98765 43210"
                                />
                              </div>
                            </div>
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
                              className="w-full rounded-xl bg-brand-teal hover:bg-brand-tealDark disabled:opacity-60 text-white font-extrabold py-3.5 text-sm shadow-md"
                            >
                              {authBusy ? "Please wait…" : "Continue"}
                            </button>
                          </form>
                        )}
                        {phoneStep === "otp" && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              handleVerifyPhoneOtp();
                            }}
                            className="space-y-4"
                          >
                            <p className="text-sm text-slate-600">
                              We sent a 6-digit OTP to{" "}
                              <strong>
                                +91{" "}
                                {phoneNumber
                                  .replace(/\D/g, "")
                                  .replace(/^91/, "")
                                  .slice(-10)}
                              </strong>
                              . Enter it below.
                            </p>
                            <div>
                              <label className="block text-xs font-bold text-slate-600 mb-1.5">
                                OTP
                              </label>
                              <input
                                required
                                type="text"
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                maxLength={6}
                                value={phoneOtp}
                                onChange={(e) =>
                                  setPhoneOtp(
                                    e.target.value.replace(/\D/g, ""),
                                  )
                                }
                                className="w-full border border-slate-300 rounded-xl px-3.5 py-3 text-sm tracking-[0.5em] text-center focus:outline-none focus:ring-2 focus:ring-brand-teal"
                                placeholder="••••••"
                              />
                            </div>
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
                              className="w-full rounded-xl bg-brand-teal hover:bg-brand-tealDark disabled:opacity-60 text-white font-extrabold py-3.5 text-sm shadow-md"
                            >
                              {authBusy ? "Please wait…" : "Verify OTP"}
                            </button>
                            <div className="flex justify-between">
                              <button
                                type="button"
                                onClick={() => {
                                  setPhoneStep("number");
                                  setPhoneOtp("");
                                  setAuthError("");
                                }}
                                className="text-xs font-bold text-slate-500 hover:text-brand-teal"
                              >
                                Change number
                              </button>
                              <button
                                type="button"
                                disabled={authBusy}
                                onClick={handleSendPhoneOtp}
                                className="text-xs font-bold text-brand-teal hover:underline disabled:opacity-60"
                              >
                                Resend OTP
                              </button>
                            </div>
                          </form>
                        )}
                        {phoneStep === "name" && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              handleFinishPhoneSignup();
                            }}
                            className="space-y-4"
                          >
                            <p className="text-sm text-slate-600">
                              Your number is verified. Tell us your name to
                              create your account.
                            </p>
                            <div>
                              <label className="block text-xs font-bold text-slate-600 mb-1.5">
                                Full name
                              </label>
                              <input
                                required
                                autoComplete="name"
                                value={phoneName}
                                onChange={(e) =>
                                  setPhoneName(e.target.value)
                                }
                                className="w-full border border-slate-300 rounded-xl px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-teal"
                                placeholder="Your full name"
                              />
                            </div>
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
                              className="w-full rounded-xl bg-brand-teal hover:bg-brand-tealDark disabled:opacity-60 text-white font-extrabold py-3.5 text-sm shadow-md"
                            >
                              {authBusy ? "Please wait…" : "Create account"}
                            </button>
                          </form>
                        )}
                      </div>
                    ) : (
                      <form onSubmit={handleAuthSubmit} className="space-y-4">
                        {authMode === "signup" && (
                          <>
                            <div>
                              <label className="block text-xs font-bold text-slate-600 mb-1.5">
                                Full name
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
                                className="w-full border border-slate-300 rounded-xl px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-teal"
                                placeholder="Your full name"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-600 mb-1.5">
                                Phone number
                              </label>
                              <input
                                required
                                type="tel"
                                autoComplete="tel"
                                value={authForm.phone}
                                onChange={(e) =>
                                  setAuthForm((p) => ({
                                    ...p,
                                    phone: e.target.value,
                                  }))
                                }
                                className="w-full border border-slate-300 rounded-xl px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-teal"
                                placeholder="+91 98765 43210"
                              />
                            </div>
                          </>
                        )}
                        <div>
                          <label className="block text-xs font-bold text-slate-600 mb-1.5">
                            Email address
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
                            className="w-full border border-slate-300 rounded-xl px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-teal"
                            placeholder="you@example.com"
                          />
                        </div>
                        {authMode !== "forgot" && (
                          <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1.5">
                              Password
                            </label>
                            <input
                              required
                              type="password"
                              autoComplete={
                                authMode === "signup"
                                  ? "new-password"
                                  : "current-password"
                              }
                              minLength={8}
                              value={authForm.password}
                              onChange={(e) =>
                                setAuthForm((p) => ({
                                  ...p,
                                  password: e.target.value,
                                }))
                              }
                              className="w-full border border-slate-300 rounded-xl px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-teal"
                              placeholder="At least 8 characters"
                            />
                          </div>
                        )}
                        {authMode === "signup" && (
                          <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1.5">
                              Confirm password
                            </label>
                            <input
                              required
                              type="password"
                              autoComplete="new-password"
                              minLength={8}
                              value={authForm.confirmPassword}
                              onChange={(e) =>
                                setAuthForm((p) => ({
                                  ...p,
                                  confirmPassword: e.target.value,
                                }))
                              }
                              className="w-full border border-slate-300 rounded-xl px-3.5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-teal"
                              placeholder="Re-enter password"
                            />
                          </div>
                        )}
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
                          className="w-full rounded-xl bg-brand-teal hover:bg-brand-tealDark disabled:opacity-60 text-white font-extrabold py-3.5 text-sm shadow-md"
                        >
                          {authBusy
                            ? "Please wait…"
                            : authMode === "signup"
                              ? authPurpose === "OPERATOR"
                                ? "Request operator access"
                                : "Create account"
                              : authMode === "forgot"
                                ? "Reset password"
                                : "Log in"}
                        </button>
                      </form>
                    )}
                    <p className="text-[10px] sm:whitespace-nowrap leading-snug text-slate-400 mt-4 text-center">
                      By proceeding, you agree to ConfirmSeat&rsquo;s{" "}
                      <button
                        type="button"
                        onClick={() => setCurrentView("TERMS_OF_USE")}
                        className="text-brand-teal font-bold hover:underline"
                      >
                        Terms of use
                      </button>
                      ,{" "}
                      <button
                        type="button"
                        onClick={() => setCurrentView("TERMS_OF_SERVICE")}
                        className="text-brand-teal font-bold hover:underline"
                      >
                        Terms of services
                      </button>{" "}
                      and{" "}
                      <button
                        type="button"
                        onClick={() => setCurrentView("PRIVACY_POLICY")}
                        className="text-brand-teal font-bold hover:underline"
                      >
                        Privacy
                      </button>
                      .
                    </p>
                    {authMode !== "forgot" && (
                      <p className="text-center text-xs text-slate-500 mt-2">
                        or{" "}
                        <button
                          type="button"
                          onClick={handleGoogleSignIn}
                          disabled={authBusy}
                          className="font-bold text-brand-teal hover:underline disabled:opacity-60"
                        >
                          {authMode === "signup"
                            ? "sign up with Google"
                            : "sign in with Google"}
                        </button>
                      </p>
                    )}
                    {authMode === "login" &&
                      (authPurpose === "OPERATOR" ||
                        authMethod === "email") && (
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
                        className="w-full mt-3 text-xs font-bold text-brand-teal hover:underline"
                      >
                        Forgot password?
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
                        className="w-full mt-3 text-xs font-bold text-slate-500 hover:text-brand-teal"
                      >
                        Back to login
                      </button>
                    )}
                    <button
                      onClick={() => setCurrentView("HOME")}
                      className="w-full mt-4 text-xs font-bold text-slate-500 hover:text-brand-teal"
                    >
                      Continue browsing trips
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
                VIEW 1: HOME & SEARCH VIEW
            ========================================================================== */}
        {(currentView === "HOME" || currentView === "SEARCH") && (
          <div className="space-y-8">
            {/* Hero Banner with Purvanchal Route Info */}
            <div className="relative rounded-3xl overflow-hidden bg-gradient-to-r from-brand-navy via-brand-slate to-teal-900 text-white p-6 sm:p-10 shadow-xl border border-slate-700">
              <div className="absolute top-0 right-0 w-96 h-96 bg-brand-teal/10 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20"></div>

              <div className="relative z-10 max-w-3xl space-y-4">
                <div className="inline-flex items-center space-x-2 bg-white/10 backdrop-blur-md px-3 py-1 rounded-full text-xs font-semibold text-teal-300 border border-white/10">
                  <i className="fa-solid fa-road"></i>
                  <span>340.8 km Lucknow to Ghazipur Expressway Network</span>
                </div>

                <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight">
                  Reserve Legitimate Seats on{" "}
                  <span className="text-teal-400">Purvanchal Express</span>{" "}
                  Buses & Vans
                </h1>

                <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
                  Instant seat confirmation with segment-based availability. Pay
                  just
                  <strong className="text-amber-400 mx-1">
                    ₹20 advance
                  </strong>{" "}
                  directly to verified operators. Board only at authorized
                  interchanges with complete legal passenger manifests.
                </p>
              </div>

              {/* Route Quick Summary Pills */}
              <div className="mt-8 pt-6 border-t border-white/10 flex flex-wrap gap-2 text-xs">
                <span className="text-slate-400 self-center mr-1">
                  Major Hubs:
                </span>
                {AUTHORIZED_STOPS.map((s, idx) => (
                  <span
                    key={s.id}
                    className="bg-white/10 hover:bg-white/20 px-2.5 py-1 rounded-md text-slate-200"
                  >
                    {s.name.split("(")[0]}{" "}
                    <span className="text-teal-400 text-[10px]">
                      ({s.km}km)
                    </span>
                    {idx < AUTHORIZED_STOPS.length - 1 && (
                      <i className="fa-solid fa-angle-right ml-1 text-slate-500 text-[9px]"></i>
                    )}
                  </span>
                ))}
              </div>
            </div>

            {/* TRIP SEARCH CARD */}
            <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-6 sm:p-8 -mt-6 sm:-mt-12 relative z-20">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-brand-navy flex items-center">
                  <i className="fa-solid fa-magnifying-glass text-brand-teal mr-2"></i>
                  Find Scheduled Passenger Vehicles
                </h2>
                <span className="text-xs bg-teal-50 text-brand-teal font-semibold px-2.5 py-1 rounded-full border border-teal-200">
                  Real-time Segment Inventory
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* Origin Stop */}
                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
                    Boarding Authorized Hub
                  </label>
                  <div className="relative">
                    <select
                      value={searchQuery.fromStopId}
                      onChange={(e) =>
                        setSearchQuery((prev) => ({
                          ...prev,
                          fromStopId: e.target.value,
                        }))
                      }
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-semibold text-brand-navy focus:ring-2 focus:ring-brand-teal focus:outline-none"
                    >
                      {AUTHORIZED_STOPS.map((stop) => (
                        <option key={"from-" + stop.id} value={stop.id}>
                          {stop.sequence}. {stop.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Destination Stop */}
                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
                    Destination Interchange
                  </label>
                  <div className="relative">
                    <select
                      value={searchQuery.toStopId}
                      onChange={(e) =>
                        setSearchQuery((prev) => ({
                          ...prev,
                          toStopId: e.target.value,
                        }))
                      }
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-semibold text-brand-navy focus:ring-2 focus:ring-brand-teal focus:outline-none"
                    >
                      {AUTHORIZED_STOPS.map((stop) => (
                        <option key={"to-" + stop.id} value={stop.id}>
                          {stop.sequence}. {stop.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Travel Date */}
                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
                    Journey Date
                  </label>
                  <input
                    type="date"
                    value={searchQuery.date}
                    onChange={(e) =>
                      setSearchQuery((prev) => ({
                        ...prev,
                        date: e.target.value,
                      }))
                    }
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-semibold text-brand-navy focus:ring-2 focus:ring-brand-teal focus:outline-none"
                  />
                </div>

                {/* Group Size Selector */}
                <div>
                  <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
                    Passengers (Group Size)
                  </label>
                  <div className="flex items-center space-x-2">
                    <div className="relative flex-1">
                      <select
                        value={searchQuery.passengersCount}
                        onChange={(e) =>
                          setSearchQuery((prev) => ({
                            ...prev,
                            passengersCount: parseInt(e.target.value),
                          }))
                        }
                        className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-semibold text-brand-navy focus:ring-2 focus:ring-brand-teal focus:outline-none"
                      >
                        {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((num) => (
                          <option key={num} value={num}>
                            {num}{" "}
                            {num === 1
                              ? "Solo Passenger"
                              : `Passengers (Group)`}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      onClick={() => setCurrentView("SEARCH")}
                      className="bg-brand-teal hover:bg-brand-tealDark text-white font-bold px-6 py-2.5 rounded-xl shadow-md transition-colors flex items-center justify-center"
                    >
                      <i className="fa-solid fa-arrow-right"></i>
                    </button>
                  </div>
                </div>
              </div>

              {isReverseTrip && (
                <div className="mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center space-x-2">
                  <i className="fa-solid fa-triangle-exclamation text-rose-600 text-sm"></i>
                  <span>
                    Destination sequence ({toStop.sequence}) must come after
                    Boarding sequence ({fromStop.sequence}) on this scheduled
                    Eastbound corridor. Please select valid sequential stops.
                  </span>
                </div>
              )}

              {/* Safety & Compliance Assurance */}
              <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between text-xs text-slate-500 gap-2">
                <div className="flex items-center space-x-3">
                  <span className="flex items-center text-emerald-700 font-medium">
                    <i className="fa-solid fa-circle-check text-emerald-500 mr-1"></i>{" "}
                    Authorized Plazas Only
                  </span>
                  <span className="flex items-center text-emerald-700 font-medium">
                    <i className="fa-solid fa-circle-check text-emerald-500 mr-1"></i>{" "}
                    Atomic Concurrency Locking
                  </span>
                  <span className="flex items-center text-emerald-700 font-medium">
                    <i className="fa-solid fa-circle-check text-emerald-500 mr-1"></i>{" "}
                    ₹20 Flat Advance
                  </span>
                </div>
                <div className="text-slate-400">
                  Segment Distance:{" "}
                  <strong>{Math.abs(toStop.km - fromStop.km)} km</strong>{" "}
                  approx.
                </div>
              </div>
            </div>

            {/* TRIP RESULTS LIST */}
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2">
                <div>
                  <h3 className="text-xl font-black text-brand-navy">
                    Available Vehicles for {fromStop.name.split("(")[0]}{" "}
                    <i className="fa-solid fa-arrow-right-long text-brand-teal mx-1 text-sm"></i>{" "}
                    {toStop.name.split("(")[0]}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {searchResults.length} vehicle(s) verified with at least{" "}
                    <strong className="text-brand-navy">
                      {searchQuery.passengersCount} seats
                    </strong>{" "}
                    available along this exact segment.
                  </p>
                </div>

                {/* Informational Group Badge */}
                {searchQuery.passengersCount > 1 && (
                  <span className="bg-amber-50 text-amber-800 border border-amber-300 px-3 py-1 rounded-full text-xs font-bold inline-flex items-center w-fit">
                    <i className="fa-solid fa-users mr-1.5"></i> Group Booking
                    Mode: {searchQuery.passengersCount} Seats
                  </span>
                )}
              </div>

              {searchResults.length === 0 ? (
                <div className="bg-white rounded-2xl p-10 text-center border border-dashed border-slate-300">
                  <div className="w-16 h-16 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mx-auto mb-3 text-2xl">
                    <i className="fa-solid fa-bus"></i>
                  </div>
                  <h4 className="font-bold text-slate-800 text-base">
                    No vehicle available for your group size
                  </h4>
                  <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                    There are currently no scheduled vehicles on this segment
                    with {searchQuery.passengersCount} contiguous seats. Try
                    reducing group size or choosing an alternative time.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4">
                  {searchResults.map((trip) => (
                    <div
                      key={trip.id}
                      className="bg-white rounded-2xl border border-slate-200 hover:border-brand-teal p-5 sm:p-6 transition-all hover:shadow-md flex flex-col md:flex-row md:items-center justify-between gap-6"
                    >
                      {/* Left Column: Operator & Timing */}
                      <div className="space-y-3 flex-1">
                        <div className="flex items-center space-x-3">
                          <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wider bg-teal-50 text-brand-teal border border-teal-200">
                            {trip.vehicle.category}
                          </span>
                          <span className="text-xs font-semibold text-slate-500 flex items-center">
                            <i className="fa-solid fa-star text-amber-400 mr-1"></i>{" "}
                            {trip.vehicle.rating}
                          </span>
                          <span className="text-[11px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded font-mono">
                            {trip.regNo}
                          </span>
                        </div>

                        <div>
                          <h4 className="text-lg font-extrabold text-brand-navy flex items-center">
                            {trip.operatorName}
                          </h4>
                          <p className="text-xs text-slate-500">
                            {trip.vehicleModel}
                          </p>
                        </div>

                        {/* Departure - Arrival Visualizer */}
                        <div className="flex items-center space-x-4 pt-1">
                          <div>
                            <div className="text-base font-extrabold text-slate-900">
                              {trip.departureTime}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[140px]">
                              {fromStop.name.split("(")[0]}
                            </div>
                          </div>
                          <div className="flex-1 max-w-[120px] flex flex-col items-center">
                            <div className="text-[10px] text-slate-400 font-semibold mb-1">
                              {Math.abs(toStop.km - fromStop.km)} km
                            </div>
                            <div className="w-full bg-slate-200 h-1 rounded-full relative">
                              <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-brand-teal -translate-y-1/2"></div>
                              <div className="w-2 h-2 rounded-full bg-brand-teal absolute left-0 top-1/2 -translate-y-1/2"></div>
                              <div className="w-2 h-2 rounded-full bg-brand-navy absolute right-0 top-1/2 -translate-y-1/2"></div>
                            </div>
                            <div className="text-[9px] text-teal-700 font-bold mt-1">
                              Express Service
                            </div>
                          </div>
                          <div>
                            <div className="text-base font-extrabold text-slate-900">
                              {trip.estimatedArrivalTime}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[140px]">
                              {toStop.name.split("(")[0]}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Middle: Availability Breakdown */}
                      <div className="border-t md:border-t-0 md:border-l border-slate-100 pt-3 md:pt-0 md:pl-6 space-y-2">
                        <div className="text-xs text-slate-500 font-medium">
                          Segment Availability:
                        </div>
                        <div className="flex items-center space-x-2">
                          <span className="text-2xl font-black text-emerald-600">
                            {trip.availableCount}
                          </span>
                          <span className="text-xs text-slate-500 leading-tight">
                            seats left on <br />
                            this segment
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Total Verified Capacity: {trip.totalCapacity}
                        </div>
                      </div>

                      {/* Right Column: Transparent Fares & Action */}
                      <div className="border-t md:border-t-0 md:border-l border-slate-100 pt-3 md:pt-0 md:pl-6 flex flex-col justify-between items-start md:items-end min-w-[200px]">
                        <div className="text-left md:text-right space-y-0.5">
                          <div className="text-xs text-slate-500 font-medium">
                            Total Fare ({searchQuery.passengersCount}{" "}
                            {searchQuery.passengersCount === 1
                              ? "Seat"
                              : "Seats"}
                            ):
                          </div>
                          <div className="text-2xl font-black text-brand-navy">
                            ₹{trip.totalGroupFare}
                          </div>
                          <div className="text-xs text-amber-700 font-semibold bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                            Pay only ₹{trip.groupAdvance} Advance Now
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Balance ₹{trip.groupBalance} payable to operator on
                            board
                          </div>
                        </div>

                        <button
                          onClick={() => startSeatSelection(trip)}
                          className="w-full mt-4 bg-brand-navy hover:bg-brand-slate text-white text-sm font-bold py-2.5 px-4 rounded-xl shadow-md transition-all flex items-center justify-center space-x-2"
                        >
                          <span>Select Seats</span>
                          <i className="fa-solid fa-arrow-right text-xs"></i>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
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
                <i className="fa-solid fa-chevron-left mr-1"></i> Back to Trip
                Results
              </button>
              <div className="text-xs font-bold text-slate-500">
                Segment:{" "}
                <span className="text-brand-navy">
                  {fromStop.name.split("(")[0]} → {toStop.name.split("(")[0]}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Left: Seat Map Layout Visualizer */}
              <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 gap-3">
                  <div>
                    <h3 className="text-lg font-bold text-brand-navy flex items-center">
                      <i className="fa-solid fa-couch text-brand-teal mr-2"></i>
                      Interactive Vehicle Seat Layout
                    </h3>
                    <p className="text-xs text-slate-500">
                      {selectedTrip.vehicle.model} • Registration:{" "}
                      {selectedTrip.regNo}
                    </p>
                  </div>

                  {/* Legend */}
                  <div className="flex items-center space-x-3 text-xs">
                    <span className="flex items-center">
                      <span className="w-3.5 h-3.5 rounded bg-slate-100 border border-slate-300 mr-1.5 inline-block"></span>{" "}
                      Available
                    </span>
                    <span className="flex items-center">
                      <span className="w-3.5 h-3.5 rounded bg-brand-teal text-white mr-1.5 inline-block"></span>{" "}
                      Selected
                    </span>
                    <span className="flex items-center">
                      <span className="w-3.5 h-3.5 rounded bg-slate-300 border border-slate-400 mr-1.5 inline-block"></span>{" "}
                      Reserved
                    </span>
                  </div>
                </div>

                {/* Bus Blueprint Enclosure */}
                <div className="py-8 max-w-sm mx-auto">
                  <div className="border-4 border-slate-300 rounded-3xl p-4 bg-slate-50 relative shadow-inner">
                    {/* Front Windshield & Driver Cabin */}
                    <div className="border-b-2 border-dashed border-slate-300 pb-3 mb-6 flex justify-between items-center text-xs text-slate-400 font-bold uppercase">
                      <span>Front / Windshield</span>
                      <span className="bg-slate-200 text-slate-700 px-2 py-1 rounded flex items-center">
                        <i className="fa-solid fa-steering-wheel mr-1"></i>{" "}
                        Driver Seat
                      </span>
                    </div>

                    {/* Seat Grid Generator based on Vehicle Capacity */}
                    <div className="grid grid-cols-4 gap-3">
                      {Array.from(
                        { length: selectedTrip.totalCapacity },
                        (_, i) => i + 1,
                      ).map((seatNum) => {
                        const isOccupied = getOccupiedSeatsForSegment(
                          selectedTrip.id,
                          fromStop.sequence,
                          toStop.sequence,
                          bookings,
                          effectiveSeatLocks,
                        ).includes(seatNum);
                        const isSelected = selectedSeats.includes(seatNum);

                        // Format as 2x2 layout with aisle in column 2
                        const isAisleSpacer = seatNum % 4 === 2;

                        return (
                          <React.Fragment key={seatNum}>
                            <button
                              disabled={isOccupied}
                              onClick={() => toggleSeatSelection(seatNum)}
                              className={`h-12 rounded-xl font-bold text-sm transition-all flex flex-col items-center justify-center relative ${
                                isOccupied
                                  ? "bg-slate-200 text-slate-400 cursor-not-allowed border border-slate-300 line-through"
                                  : isSelected
                                    ? "bg-brand-teal text-white shadow-md ring-2 ring-teal-400 scale-105"
                                    : "bg-white hover:bg-teal-50 text-slate-700 border border-slate-300 hover:border-brand-teal shadow-sm"
                              }`}
                            >
                              <i className="fa-solid fa-chair text-xs mb-0.5"></i>
                              <span>{seatNum}</span>
                              {isSelected && (
                                <span className="absolute -top-1 -right-1 w-3 h-3 bg-white text-brand-teal rounded-full text-[8px] flex items-center justify-center">
                                  ✓
                                </span>
                              )}
                            </button>
                            {isAisleSpacer && (
                              <div className="hidden sm:block"></div>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </div>

                    {/* Rear Emergency Exit */}
                    <div className="mt-8 pt-3 border-t-2 border-dashed border-slate-300 text-center text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                      Rear Passenger Compartment
                    </div>
                  </div>
                </div>

                <div className="bg-teal-50 border border-teal-200 rounded-xl p-3 text-xs text-teal-800 flex items-start space-x-2">
                  <i className="fa-solid fa-circle-info text-teal-600 mt-0.5"></i>
                  <span>
                    <strong>Dynamic Expressway Allocation:</strong> A seat shown
                    as reserved for an overlapping segment might be bookable
                    from subsequent stops. Our algorithm guarantees no duplicate
                    boarding.
                  </span>
                </div>
              </div>

              {/* Right: Booking Summary & Passenger Details Panel */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
                <h4 className="font-extrabold text-base text-brand-navy border-b border-slate-100 pb-3">
                  Passenger & Fare Summary
                </h4>

                {/* Selected Seats Badge */}
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-500">
                    Selected Seat(s):
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedSeats.length === 0 ? (
                      <span className="text-xs text-rose-500 italic">
                        No seats selected yet (Choose{" "}
                        {searchQuery.passengersCount})
                      </span>
                    ) : (
                      selectedSeats.map((s) => (
                        <span
                          key={s}
                          className="bg-brand-navy text-white text-xs font-bold px-2.5 py-1 rounded-lg"
                        >
                          Seat #{s}
                        </span>
                      ))
                    )}
                  </div>
                </div>

                {/* Passenger Contact Input Form */}
                <div className="space-y-3 pt-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      Lead Passenger Full Name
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
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-teal"
                      placeholder="e.g. Ramesh Kumar"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        Phone (Required)
                      </label>
                      <input
                        type="text"
                        value={passengerDetails.phone}
                        onChange={(e) =>
                          setPassengerDetails((prev) => ({
                            ...prev,
                            phone: e.target.value,
                          }))
                        }
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-teal"
                        placeholder="+91 98390..."
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        Email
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
                        className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-semibold text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-teal"
                        placeholder="user@mail.com"
                      />
                    </div>
                  </div>
                </div>

                {/* Accurate Fare Matrix Breakdown */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>
                      Segment Fare (
                      {selectedSeats.length || searchQuery.passengersCount} × ₹
                      {selectedTrip.farePerPassenger}):
                    </span>
                    <span className="font-bold">
                      ₹
                      {selectedTrip.farePerPassenger *
                        (selectedSeats.length || searchQuery.passengersCount)}
                    </span>
                  </div>
                  <div className="flex justify-between text-amber-700 font-semibold">
                    <span>Online Advance (₹20/passenger to operator):</span>
                    <span>
                      ₹
                      {20 *
                        (selectedSeats.length || searchQuery.passengersCount)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <span>Balance Payable On-Board:</span>
                    <span>
                      ₹
                      {selectedTrip.farePerPassenger *
                        (selectedSeats.length || searchQuery.passengersCount) -
                        20 *
                          (selectedSeats.length || searchQuery.passengersCount)}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-slate-200 flex justify-between font-extrabold text-sm text-brand-navy">
                    <span>Total Journey Fare:</span>
                    <span>
                      ₹
                      {selectedTrip.farePerPassenger *
                        (selectedSeats.length || searchQuery.passengersCount)}
                    </span>
                  </div>
                </div>

                {/* Action Button */}
                <button
                  onClick={proceedToCheckout}
                  disabled={
                    selectedSeats.length !== searchQuery.passengersCount
                  }
                  className={`w-full py-3 px-4 rounded-xl font-bold text-sm shadow-md transition-all flex items-center justify-center space-x-2 ${
                    selectedSeats.length === searchQuery.passengersCount
                      ? "bg-brand-teal hover:bg-brand-tealDark text-white"
                      : "bg-slate-200 text-slate-400 cursor-not-allowed"
                  }`}
                >
                  <i className="fa-solid fa-lock"></i>
                  <span>
                    Lock Seats & Pay ₹
                    {20 * (selectedSeats.length || searchQuery.passengersCount)}{" "}
                    Advance
                  </span>
                </button>

                <p className="text-[10px] text-center text-slate-400">
                  Seats are temporarily reserved for 10 minutes once you
                  proceed.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
                VIEW 3: CHECKOUT & ₹20 ADVANCE PAYMENT GATEWAY (SANDBOX ENGINE)
            ========================================================================== */}
        {currentView === "CHECKOUT" && selectedTrip && (
          <div className="max-w-2xl mx-auto space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-lg space-y-6">
              <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider bg-amber-100 text-amber-800 px-2 py-0.5 rounded">
                    SECURE SANDBOX PAYMENT GATEWAY
                  </span>
                  <h3 className="text-xl font-extrabold text-brand-navy mt-1">
                    Confirm Seat Advance Authorization
                  </h3>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-400">
                    Amount to Pay Now
                  </div>
                  <div className="text-2xl font-black text-brand-teal">
                    ₹{20 * selectedSeats.length}
                  </div>
                </div>
              </div>

              {/* Booking Summary Box */}
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500">Trip & Vehicle:</span>
                  <span className="font-bold text-slate-800">
                    {selectedTrip.operatorName} ({selectedTrip.regNo})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Route Segment:</span>
                  <span className="font-bold text-slate-800">
                    {fromStop.name.split("(")[0]} → {toStop.name.split("(")[0]}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Selected Seats:</span>
                  <span className="font-bold text-brand-navy">
                    [{selectedSeats.join(", ")}] ({selectedSeats.length}{" "}
                    passenger{selectedSeats.length > 1 ? "s" : ""})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Lead Passenger:</span>
                  <span className="font-bold text-slate-800">
                    {passengerDetails.fullName} ({passengerDetails.phone})
                  </span>
                </div>
              </div>

              {/* Payment Method Selector */}
              <div className="space-y-3">
                <label className="block text-xs font-bold text-slate-600 uppercase">
                  Select Advance Payment Method
                </label>
                <div className="grid grid-cols-3 gap-3">
                  {[
                    {
                      id: "UPI",
                      label: "UPI / QR",
                      icon: "fa-solid fa-mobile-screen",
                    },
                    {
                      id: "CARD",
                      label: "Debit / Credit",
                      icon: "fa-solid fa-credit-card",
                    },
                    {
                      id: "NETBANKING",
                      label: "Net Banking",
                      icon: "fa-solid fa-building-columns",
                    },
                  ].map((method) => (
                    <button
                      key={method.id}
                      onClick={() => setPaymentMethod(method.id)}
                      className={`p-3 rounded-xl border text-xs font-bold flex flex-col items-center justify-center space-y-1 transition-all ${
                        paymentMethod === method.id
                          ? "border-brand-teal bg-teal-50/50 text-brand-teal shadow-sm"
                          : "border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <i className={`${method.icon} text-base mb-1`}></i>
                      <span>{method.label}</span>
                    </button>
                  ))}
                </div>

                {paymentMethod === "UPI" && (
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <i className="fa-brands fa-google-pay text-2xl text-slate-700"></i>
                      <i className="fa-brands fa-amazon-pay text-2xl text-slate-700"></i>
                      <span className="font-medium text-slate-600">
                        Simulated UP UPI VPA:{" "}
                        <code className="font-mono text-brand-navy font-bold">
                          confirmseat.purvanchal@icici
                        </code>
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Operational Policy Disclosures */}
              <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-xl text-[11px] text-amber-900 space-y-1">
                <p className="font-bold">
                  <i className="fa-solid fa-shield-halved mr-1"></i> Operator
                  Revenue Escrow Notice:
                </p>
                <p>
                  The <strong>₹20 advance</strong> per seat is part of your
                  total journey fare (not an app surcharge) and is credited
                  directly to <strong>{selectedTrip.operatorName}</strong> upon
                  boarding validation. The balance of
                  <strong>
                    {" "}
                    ₹
                    {selectedTrip.farePerPassenger * selectedSeats.length -
                      20 * selectedSeats.length}
                  </strong>{" "}
                  will be payable on board.
                </p>
              </div>

              {/* Simulated Actions: Success vs Failure */}
              <div className="space-y-3 pt-2">
                <button
                  onClick={() => executeAdvancePayment(false)}
                  disabled={paymentSimState === "PROCESSING"}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3.5 px-4 rounded-xl shadow-md transition-all flex items-center justify-center space-x-2"
                >
                  {paymentSimState === "PROCESSING" ? (
                    <>
                      <i className="fa-solid fa-circle-notch fa-spin"></i>
                      <span>
                        Authorizing Sandbox ₹{20 * selectedSeats.length}...
                      </span>
                    </>
                  ) : (
                    <>
                      <i className="fa-solid fa-circle-check"></i>
                      <span>Complete Advance Payment & Confirm Ticket</span>
                    </>
                  )}
                </button>

                <div className="flex justify-between items-center text-xs pt-1">
                  <button
                    onClick={() => executeAdvancePayment(true)}
                    disabled={paymentSimState === "PROCESSING"}
                    className="text-rose-600 hover:text-rose-800 underline font-medium"
                  >
                    [Demo: Simulate Payment Failure]
                  </button>
                  <button
                    onClick={() => setCurrentView("SEATS")}
                    className="text-slate-500 hover:text-slate-700"
                  >
                    Cancel & Return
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
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden">
              {/* Top Success Banner */}
              <div className="bg-emerald-600 text-white p-6 text-center space-y-2">
                <div className="w-12 h-12 bg-white text-emerald-600 rounded-full flex items-center justify-center mx-auto text-xl shadow-md">
                  <i className="fa-solid fa-check"></i>
                </div>
                <h3 className="text-2xl font-black">Your Seat is Confirmed!</h3>
                <p className="text-xs text-emerald-100">
                  Booking Reference:{" "}
                  <strong className="font-mono text-white text-sm">
                    {latestBooking.id}
                  </strong>
                </p>
              </div>

              <div className="p-6 sm:p-8 space-y-6">
                {/* QR Code and Manifest Details */}
                <div className="flex flex-col sm:flex-row items-center justify-between border-b border-slate-200 pb-6 gap-6">
                  <div className="space-y-1 text-center sm:text-left">
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-teal-50 text-brand-teal px-2 py-0.5 rounded border border-teal-200">
                      Authorized Expressway Manifest Entry
                    </span>
                    <h4 className="text-xl font-extrabold text-brand-navy">
                      {selectedTrip?.operatorName || "Awadh Express"}
                    </h4>
                    <div className="text-xs text-slate-500 font-mono">
                      Vehicle Reg: {selectedTrip?.regNo}
                    </div>
                  </div>

                  {/* SVG Mock QR Code */}
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex flex-col items-center">
                    <div className="w-24 h-24 bg-white border border-slate-300 p-1 flex items-center justify-center">
                      <i className="fa-solid fa-qrcode text-6xl text-brand-navy"></i>
                    </div>
                    <span className="text-[9px] font-mono text-slate-400 mt-1">
                      Conductor Scan
                    </span>
                  </div>
                </div>

                {/* Route Details Box */}
                <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
                  <div>
                    <div className="text-slate-400 font-medium">
                      Boarding Point:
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
                      Drop-off Interchange:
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
                      Passenger Name:
                    </div>
                    <div className="font-bold text-slate-800">
                      {latestBooking.passengerName}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400 font-medium">
                      Confirmed Seat Numbers:
                    </div>
                    <div className="font-extrabold text-brand-teal text-base">
                      {latestBooking.seats.join(", ")}
                    </div>
                  </div>
                </div>

                {/* Financial Accounting */}
                <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-4 text-xs space-y-1.5">
                  <div className="flex justify-between font-medium text-amber-900">
                    <span>Advance Paid Online (to Operator):</span>
                    <span className="font-bold text-emerald-700">
                      ₹{latestBooking.advancePaid} (VERIFIED)
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-brand-navy text-sm pt-1 border-t border-amber-200/60">
                    <span>Balance Due on Boarding:</span>
                    <span className="text-amber-800">
                      ₹{latestBooking.balanceDue}
                    </span>
                  </div>
                  <p className="text-[10px] text-amber-800 mt-1">
                    * Please tender exact cash or direct UPI to the vehicle
                    conductor upon boarding at the authorized toll hub.
                  </p>
                </div>

                {/* Actions */}
                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <button
                    onClick={() => window.print()}
                    className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold py-2.5 px-4 rounded-xl text-xs flex items-center justify-center space-x-2"
                  >
                    <i className="fa-solid fa-print"></i>
                    <span>Print Ticket / Save PDF</span>
                  </button>

                  <button
                    onClick={() => {
                      if (!currentUser) openAuth("login");
                      else setCurrentView("MY_BOOKINGS");
                    }}
                    className="flex-1 bg-brand-navy hover:bg-brand-slate text-white font-bold py-2.5 px-4 rounded-xl text-xs flex items-center justify-center space-x-2"
                  >
                    <i className="fa-solid fa-ticket"></i>
                    <span>View All Bookings</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SOS / EMERGENCY HELP VIEW */}
        {currentView === "SOS" && currentUser && (
          <section className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
            <div className="rounded-2xl bg-rose-700 text-white p-6 sm:p-8 shadow-lg">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center text-2xl">
                  <i className="fa-solid fa-triangle-exclamation"></i>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-widest text-rose-100 font-bold">
                    ConfirmSeat Emergency Help
                  </p>
                  <h1 className="text-2xl sm:text-3xl font-black">
                    Need urgent help?
                  </h1>
                </div>
              </div>
              <p className="text-sm text-rose-50 mt-3">
                If you are in immediate danger, do not wait for this website.
                Call India's emergency number now.
              </p>
              <a
                href="tel:112"
                className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl bg-white text-rose-700 px-6 py-3 font-black shadow"
              >
                <i className="fa-solid fa-phone"></i> Call 112 — Emergency
              </a>
            </div>
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
              <strong>Important:</strong> Sending this form does not call
              emergency services or guarantee that an admin will see it
              immediately. For immediate danger, call 112 and move to a safe,
              public place if possible.
            </div>
            <form
              onSubmit={handleSosSubmit}
              className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4"
            >
              <div>
                <h2 className="text-lg font-extrabold text-brand-navy">
                  Report a safety incident
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  Your report will be saved in this prototype and shown in the
                  admin dashboard on this same browser.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="text-sm font-bold text-slate-700">
                  Incident type
                  <select
                    value={sosForm.type}
                    onChange={(e) =>
                      setSosForm((p) => ({ ...p, type: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal"
                  >
                    <option>Safety concern</option>
                    <option>Medical emergency</option>
                    <option>Vehicle breakdown</option>
                    <option>Harassment / threat</option>
                    <option>Accident</option>
                    <option>Operator or passenger misconduct</option>
                    <option>Other</option>
                  </select>
                </label>
                <label className="text-sm font-bold text-slate-700">
                  Trip / booking ID (optional)
                  <input
                    value={sosForm.tripId}
                    onChange={(e) =>
                      setSosForm((p) => ({ ...p, tripId: e.target.value }))
                    }
                    maxLength={80}
                    placeholder="e.g. CS-BKG-1234"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal"
                  />
                </label>
              </div>
              <label className="block text-sm font-bold text-slate-700">
                Location or nearby landmark (optional)
                <div className="flex flex-col sm:flex-row gap-2 mt-1">
                  <input
                    value={sosForm.location}
                    onChange={(e) =>
                      setSosForm((p) => ({ ...p, location: e.target.value }))
                    }
                    maxLength={180}
                    placeholder="Enter a landmark or coordinates"
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-3 font-normal"
                  />
                  <button
                    type="button"
                    onClick={captureSosLocation}
                    className="rounded-xl border border-slate-300 px-4 py-3 font-bold hover:bg-slate-50"
                  >
                    <i className="fa-solid fa-location-crosshairs mr-2"></i>Use
                    my location
                  </button>
                </div>
              </label>
              <label className="block text-sm font-bold text-slate-700">
                What happened?
                <textarea
                  required
                  minLength={8}
                  maxLength={1500}
                  rows={4}
                  value={sosForm.description}
                  onChange={(e) =>
                    setSosForm((p) => ({ ...p, description: e.target.value }))
                  }
                  placeholder="Describe the issue and what help is needed. Do not include passwords or OTPs."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal resize-y"
                />
              </label>
              <button
                type="submit"
                className="w-full rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold py-3"
              >
                <i className="fa-solid fa-bell mr-2"></i>Send SOS report to
                admin
              </button>
            </form>
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h2 className="font-extrabold text-brand-navy">My SOS reports</h2>
              {sosIncidents.filter((item) => item.userId === currentUser.id)
                .length === 0 ? (
                <p className="text-sm text-slate-500">
                  No SOS reports submitted from this browser.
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
                          {item.id} · {item.type}
                        </strong>
                        <span className="text-xs font-bold">
                          {item.status.replace("_", " ")}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        {new Date(item.createdAt).toLocaleString()}{" "}
                        {item.tripId ? "· Trip: " + item.tripId : ""}
                      </p>
                      <p className="text-sm mt-2 whitespace-pre-wrap">
                        {item.description}
                      </p>
                      {item.location && (
                        <p className="text-xs text-slate-600 mt-1">
                          Location: {item.location}
                        </p>
                      )}
                    </article>
                  ))
              )}
            </div>
            <p className="text-xs text-slate-500">
              SOS reports are stored in your ConfirmSeat Firestore account.
              automatically reach the admin on another device. Production
              requires Firestore, authenticated server-side authorization, and
              an operational monitoring/response process.
            </p>
          </section>
        )}

        {/* PROFILE VIEW */}
        {currentView === "SUPPORT" && currentUser && (
          <section className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
            <div className="bg-slate-900 text-white rounded-2xl p-6 sm:p-8">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-teal-400/15 text-teal-300 flex items-center justify-center text-xl">
                  <i className="fa-solid fa-headset"></i>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-widest text-teal-300 font-bold">
                    ConfirmSeat Support Center
                  </p>
                  <h1 className="text-2xl sm:text-3xl font-black">
                    How can we help?
                  </h1>
                </div>
              </div>
              <p className="text-sm text-slate-300 mt-3">
                Tell us what went wrong. The admin can review your request and
                reply here.
              </p>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
              <form
                onSubmit={handleSupportSubmit}
                className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm"
              >
                <h2 className="font-extrabold text-brand-navy text-lg">
                  Create a support request
                </h2>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">
                    Problem type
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
                    <option>Booking problem</option>
                    <option>Payment problem</option>
                    <option>Login / account</option>
                    <option>Operator verification</option>
                    <option>Vehicle or trip publishing</option>
                    <option>Trip / passenger issue</option>
                    <option>Refund request</option>
                    <option>Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">
                    Priority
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
                    <option>Normal</option>
                    <option>High</option>
                    <option>Urgent</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">
                    Subject
                  </label>
                  <input
                    value={supportForm.subject}
                    onChange={(e) =>
                      setSupportForm((p) => ({ ...p, subject: e.target.value }))
                    }
                    maxLength={120}
                    required
                    placeholder="Briefly describe the issue"
                    className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">
                    Booking / Trip ID (optional)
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
                    placeholder="e.g. CS-BKG-1234"
                    className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">
                    Describe the problem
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
                    placeholder="Include what happened and what you expected."
                    className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm resize-y"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-xl bg-brand-teal hover:bg-brand-tealDark text-white font-extrabold py-3"
                >
                  <i className="fa-solid fa-paper-plane mr-2"></i>Submit request
                </button>
                <p className="text-[11px] text-slate-500">
                  Do not include passwords, OTPs, full Aadhaar numbers or
                  payment card details.
                </p>
              </form>
              <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-extrabold text-brand-navy text-lg">
                    My support requests
                  </h2>
                  <span className="text-xs text-slate-500">
                    {
                      supportTickets.filter((t) => t.userId === currentUser.id)
                        .length
                    }{" "}
                    total
                  </span>
                </div>
                {supportTickets.filter((t) => t.userId === currentUser.id)
                  .length === 0 ? (
                  <div className="text-center py-10 text-slate-500">
                    <i className="fa-regular fa-message text-3xl mb-3"></i>
                    <p className="font-bold">No support requests yet</p>
                    <p className="text-sm mt-1">
                      Your submitted requests and admin replies will appear
                      here.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {supportTickets
                      .filter((t) => t.userId === currentUser.id)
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
                              <p className="text-[11px] text-slate-500">
                                {t.id} ·{" "}
                                {new Date(t.createdAt).toLocaleString()}
                              </p>
                            </div>
                            <span
                              className={`text-[10px] font-extrabold rounded-full px-2.5 py-1 ${t.status === "RESOLVED" ? "bg-emerald-100 text-emerald-800" : t.status === "IN_PROGRESS" ? "bg-blue-100 text-blue-800" : "bg-amber-100 text-amber-800"}`}
                            >
                              {t.status.replace("_", " ")}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">
                            {t.category} · {t.priority} priority
                          </p>
                          <p className="text-sm text-slate-700 whitespace-pre-wrap">
                            {t.description}
                          </p>
                          {t.adminReply && (
                            <div className="bg-teal-50 border border-teal-100 rounded-lg p-3">
                              <p className="text-xs font-extrabold text-teal-800 mb-1">
                                Admin response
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
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <strong>Prototype storage notice:</strong> Support requests are
              currently saved in this browser only. To share tickets between
              users' phones and the admin dashboard, connect this feature to
              Firestore with role-based security rules.
            </div>
          </section>
        )}

        {currentView === "PROFILE" && currentUser && (
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="rounded-3xl bg-gradient-to-r from-brand-navy to-teal-800 text-white p-6 sm:p-8 shadow-lg">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="relative w-20 h-20 shrink-0 group">
                    <div className="w-20 h-20 rounded-2xl overflow-hidden bg-white/15 border border-white/25 flex items-center justify-center text-3xl font-black">
                      {profilePhoto || currentUser.profilePhoto ? (
                        <img
                          src={profilePhoto || currentUser.profilePhoto}
                          alt="Profile photo"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <i className="fa-solid fa-user"></i>
                      )}
                    </div>
                    <label
                      htmlFor="confirmseat-profile-photo"
                      title="Upload profile photo"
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
                      aria-label="Upload profile photo"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs uppercase tracking-widest text-teal-200 font-bold">
                      Your account
                    </p>
                    <h1 className="text-2xl sm:text-3xl font-extrabold break-words">
                      {currentUser.fullName || "ConfirmSeat User"}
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
                    showProfileSettings ? "Close settings" : "Open settings"
                  }
                  title={showProfileSettings ? "Close settings" : "Settings"}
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
                    Settings
                  </h2>
                  <p className="text-sm text-slate-500">
                    Manage your account preferences.
                  </p>
                </div>
                <div className="divide-y divide-slate-100">
                  <label className="flex items-center justify-between gap-4 py-4 cursor-pointer">
                    <span>
                      <span className="block font-bold text-slate-800">
                        Booking updates
                      </span>
                      <span className="block text-xs text-slate-500 mt-1">
                        Preference for booking-related updates.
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
                        Product announcements
                      </span>
                      <span className="block text-xs text-slate-500 mt-1">
                        Preference for new features and announcements.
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
                    Account &amp; security
                  </h3>
                  <p className="text-sm text-slate-500 mt-1">
                    Reset the password for {currentUser.email}.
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
                      ? "Sending email…"
                      : "Send password reset email"}
                  </button>
                </div>
                <p className="text-xs text-slate-400">
                  Preferences are saved in this browser. These switches do not
                  send notifications yet.
                </p>
              </div>
            )}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-7 shadow-sm space-y-5">
              <div>
                <h2 className="text-lg font-extrabold">Personal information</h2>
                <p className="text-sm text-slate-500">
                  Update the details used for your bookings.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1.5">
                    Full name
                  </label>
                  <input
                    value={profileForm.fullName}
                    onChange={(e) =>
                      setProfileForm((p) => ({
                        ...p,
                        fullName: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-brand-teal"
                    autoComplete="name"
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1.5">
                    Phone number
                  </label>
                  <input
                    value={profileForm.phone}
                    onChange={(e) =>
                      setProfileForm((p) => ({ ...p, phone: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-brand-teal"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="Enter phone number"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-bold text-slate-700 mb-1.5">
                    Email address
                  </label>
                  <input
                    value={currentUser.email || ""}
                    readOnly
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 text-slate-500 px-4 py-3"
                  />
                  <p className="text-xs text-slate-400 mt-1">
                    Email is managed by your sign-in account.
                  </p>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  onClick={saveProfile}
                  className="rounded-xl bg-brand-teal hover:bg-brand-tealDark text-white font-extrabold px-5 py-3"
                >
                  <i className="fa-solid fa-floppy-disk mr-2"></i>Save changes
                </button>
                <button
                  onClick={() => setCurrentView("MY_BOOKINGS")}
                  className="rounded-xl border border-slate-300 hover:bg-slate-50 font-bold px-5 py-3"
                >
                  My bookings
                </button>
                <button
                  onClick={handleLogout}
                  className="rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 font-bold px-5 py-3"
                >
                  Log out
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <p className="text-sm text-slate-500">Account role</p>
                <p className="text-lg font-extrabold mt-1">
                  {String(currentUser.role || "PASSENGER").replace("_", " ")}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <p className="text-sm text-slate-500">
                  Bookings on this account (cloud)
                </p>
                <p className="text-lg font-extrabold mt-1">
                  {
                    bookings.filter(
                      (b) =>
                        b.passengerEmail?.toLowerCase() ===
                          currentUser.email?.toLowerCase() ||
                        (currentUser.phone &&
                          b.passengerPhone === currentUser.phone),
                    ).length
                  }
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-400">
              Prototype note: profile changes are currently stored in this
              browser only. They are not yet synchronized to Firestore.
            </p>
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
                  My Journey Reservations
                </h2>
                <p className="text-xs text-slate-500">
                  Manage confirmed seats and review refund settlements
                </p>
              </div>
              <button
                onClick={() => setCurrentView("HOME")}
                className="bg-brand-teal text-white px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-brand-tealDark"
              >
                + Book Another Trip
              </button>
            </div>

            {bookings.filter(
              (b) =>
                b.passengerEmail?.toLowerCase() === currentUser.email ||
                b.passengerPhone === currentUser.phone,
            ).length === 0 ? (
              <div className="bg-white rounded-2xl p-8 text-center border border-slate-200">
                <p className="text-slate-500 text-sm">
                  No reservations found for {currentUser.email}.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {bookings
                  .filter(
                    (b) =>
                      b.passengerEmail?.toLowerCase() === currentUser.email ||
                      b.passengerPhone === currentUser.phone,
                  )
                  .map((bkg) => {
                    const orig = AUTHORIZED_STOPS.find(
                      (s) => s.id === bkg.originId,
                    );
                    const dest = AUTHORIZED_STOPS.find(
                      (s) => s.id === bkg.destinationId,
                    );
                    const trip = trips.find((t) => t.id === bkg.tripId);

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
                              className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                                bkg.status === "CONFIRMED"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-rose-100 text-rose-800"
                              }`}
                            >
                              {bkg.status}
                            </span>
                          </div>
                          <div className="text-xs text-slate-400">
                            Booked on: {bkg.bookingTime}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                          <div>
                            <div className="text-slate-400">Route:</div>
                            <div className="font-bold text-slate-800">
                              {orig?.name.split("(")[0]} →{" "}
                              {dest?.name.split("(")[0]}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {trip?.operatorName}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-400">
                              Seats Reserved:
                            </div>
                            <div className="font-bold text-brand-teal text-sm">
                              {bkg.seats.join(", ")} ({bkg.groupSize} seat
                              {bkg.groupSize > 1 ? "s" : ""})
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Passenger: {bkg.passengerName}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-400">
                              Financial Summary:
                            </div>
                            <div className="font-semibold text-slate-800">
                              Total: ₹{bkg.totalFare}
                            </div>
                            <div className="text-emerald-700 font-medium">
                              Advance Paid: ₹{bkg.advancePaid}
                            </div>
                            <div className="text-amber-800 font-medium">
                              Balance Due: ₹{bkg.balanceDue}
                              {bkg.operatorReportedCollected && (
                                <span className="ml-1 text-[9px] bg-slate-200 px-1.5 py-0.5 rounded text-slate-700">
                                  Operator Reported
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Cancellation Button if confirmed */}
                        {bkg.status === "CONFIRMED" && (
                          <div className="pt-2 border-t border-slate-100 flex justify-end">
                            <button
                              onClick={() => handleCancelBooking(bkg.id)}
                              className="text-rose-600 hover:text-rose-800 text-xs font-bold hover:underline flex items-center space-x-1"
                            >
                              <i className="fa-solid fa-ban"></i>
                              <span>
                                Cancel Ticket & Request Pilot Advance Refund
                              </span>
                            </button>
                          </div>
                        )}

                        {bkg.status === "CANCELLED" && (
                          <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 flex justify-between">
                            <span>
                              Ticket Cancelled. Seats released to inventory.
                            </span>
                            <span className="font-bold">
                              Refund: ₹{bkg.refundAmount || 0}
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
        {currentUser?.role === "OPERATOR" &&
          (currentView === "OPERATOR_DASH" || currentRole === "OPERATOR") && (
            <div className="space-y-6">
              {/* Operator Activation — ₹30 recharge for 24h visibility.
                  Status is read from the live operatorStatus listener
                  (myStatus), so it is correct right after sign-in — the
                  session's optimistic activeUntil is only a fallback. */}
              {(() => {
                const myStatus =
                  operatorStatusList.find(
                    (u) =>
                      u.operatorId === currentUser.id || u.id === currentUser.id,
                  ) || null;
                const statusSource =
                  myStatus ||
                  (currentUser.activeUntil
                    ? { activeUntil: currentUser.activeUntil }
                    : null);
                const operatorActive = isOperatorActive(statusSource, nowTick);
                const operatorExpired = isActivationExpired(statusSource, nowTick);
                const expiryLabel = statusSource?.activeUntil
                  ? new Date(statusSource.activeUntil).toLocaleString("en-IN", {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : null;
                return (
                  <div
                    className={`rounded-2xl border p-5 shadow-sm flex flex-col md:flex-row md:items-center gap-4 ${
                      operatorActive
                        ? "bg-emerald-50/70 border-emerald-200"
                        : "bg-amber-50/70 border-amber-200"
                    }`}
                  >
                    <div className="flex items-start gap-3 flex-1">
                      <div
                        className={`w-11 h-11 shrink-0 rounded-xl flex items-center justify-center text-white shadow-md ${
                          operatorActive
                            ? "bg-emerald-600 shadow-emerald-500/30"
                            : "bg-amber-500 shadow-amber-500/30"
                        }`}
                      >
                        <i
                          className={`fa-solid ${
                            operatorActive ? "fa-circle-check" : "fa-bolt"
                          } text-lg`}
                        ></i>
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-extrabold text-brand-navy text-base">
                            Operator Activation
                          </h3>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wide ${
                              operatorActive
                                ? "bg-emerald-600 text-white"
                                : "bg-amber-500 text-white"
                            }`}
                          >
                            {operatorActive
                              ? "Active"
                              : operatorExpired
                                ? "Activation Expired"
                                : "Inactive"}
                          </span>
                        </div>
                        {operatorActive && expiryLabel && (
                          <p className="text-sm text-slate-700 mt-1">
                            Active until:{" "}
                            <strong>{expiryLabel}</strong>
                            {" • "}
                            Time remaining:{" "}
                            <strong>
                              {formatActivationRemaining(statusSource, nowTick)}
                            </strong>
                          </p>
                        )}
                        {operatorExpired && expiryLabel && (
                          <p className="text-sm text-slate-700 mt-1">
                            Active until:{" "}
                            <strong>{expiryLabel}</strong>
                          </p>
                        )}
                        <p className="text-xs text-slate-600 mt-1">
                          {operatorActive
                            ? "Your trips are visible to passengers. Recharging again restarts the 24-hour countdown from that moment."
                            : operatorExpired
                              ? "Your 24-hour activation has expired. Recharge ₹30 to go live again."
                              : "Your trips are hidden from passengers right now. Recharge ₹30 to stay active for 24 hours and receive bookings."}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col items-stretch md:items-end gap-2 shrink-0">
                      <button
                        onClick={handleOperatorRecharge}
                        disabled={activationProcessing}
                        className="bg-[#008CFF] hover:bg-[#0066CC] disabled:opacity-60 text-white font-bold text-sm px-5 py-3 rounded-xl shadow-md shadow-blue-500/30 whitespace-nowrap"
                      >
                        {activationProcessing
                          ? "Processing payment…"
                          : "₹30 Recharge — Stay Active 24 Hours"}
                      </button>
                      {operatorActive && (
                        <span className="text-[11px] text-slate-500 md:text-right">
                          Already active? Recharging restarts the 24-hour countdown from the new recharge time.
                        </span>
                      )}
                      {!isRazorpayConfigured() && (
                        <span className="text-[11px] text-slate-500 md:text-right">
                          Demo payment — no Razorpay key configured. Recharge is simulated for this demo.
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Operator Overview Header */}
              <div className="bg-brand-navy rounded-2xl text-white p-6 shadow-md flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                  <span className="text-[10px] bg-teal-500/20 text-teal-300 font-bold px-2 py-0.5 rounded uppercase border border-teal-500/30">
                    Operator Console
                  </span>
                  <h2 className="text-2xl font-black mt-1">
                    Purvanchal Fleet Management
                  </h2>
                  <p className="text-xs text-slate-300">
                    Logged in:{" "}
                    <strong className="text-white">
                      {currentUser?.businessName ||
                        "Awadh Royal Express (UP-32)"}
                    </strong>{" "}
                    • Pilot Subscription:{" "}
                    <span className="text-teal-400 font-bold">
                      Free 30-Day Pilot Active
                    </span>
                  </p>
                </div>

                {/* Subscription Pill */}
                <div className="bg-white/10 backdrop-blur-md px-4 py-2 rounded-xl border border-white/10 text-xs text-right">
                  <div className="text-slate-400">
                    Proposed Commercial Plan:
                  </div>
                  <div className="font-extrabold text-amber-400">
                    ₹299 / vehicle / month
                  </div>
                  <div className="text-[10px] text-teal-300">
                    Zero Commission on ₹20 Passenger Advances
                  </div>
                </div>
              </div>

              {/* Operator Stats Cards */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                  <div className="text-xs text-slate-500">Active Vehicles</div>
                  <div className="text-2xl font-black text-brand-navy">
                    {vehicles.length}
                  </div>
                  <div className="text-[10px] text-emerald-600 font-semibold mt-1">
                    Strict Legal Capacity Checked
                  </div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                  <div className="text-xs text-slate-500">
                    Confirmed Passengers
                  </div>
                  <div className="text-2xl font-black text-brand-teal">
                    {bookings
                      .filter((b) => b.status === "CONFIRMED")
                      .reduce((acc, b) => acc + b.groupSize, 0)}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-1">
                    Across all expressway segments
                  </div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                  <div className="text-xs text-slate-500">
                    ₹20 Advance Earned
                  </div>
                  <div className="text-2xl font-black text-emerald-700">
                    ₹
                    {bookings
                      .filter((b) => b.status === "CONFIRMED")
                      .reduce((acc, b) => acc + b.advancePaid, 0)}
                  </div>
                  <div className="text-[10px] text-emerald-600 font-semibold mt-1">
                    Directly Credited to Operator
                  </div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                  <div className="text-xs text-slate-500">
                    Uncollected Balance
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
                  <div className="text-[10px] text-amber-600 font-semibold mt-1">
                    Payable on Boarding
                  </div>
                </div>
              </div>

              {/* Multiple-vehicle registration: each submission enters the admin review queue. */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
                <div>
                  <h3 className="text-lg font-bold text-brand-navy">
                    <i className="fa-solid fa-van-shuttle text-brand-teal mr-2"></i>
                    My Vehicles
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Register more than one vehicle under this operator account.
                    Newly added vehicles remain pending until admin review.
                  </p>
                </div>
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
                          {v.approvedCapacity || v.capacity} seats
                        </div>
                        <span
                          className={
                            "inline-block mt-2 rounded-full px-2 py-1 text-[10px] font-bold " +
                            (v.status === "APPROVED"
                              ? "bg-emerald-100 text-emerald-800"
                              : v.status === "REJECTED"
                                ? "bg-rose-100 text-rose-800"
                                : "bg-amber-100 text-amber-800")
                          }
                        >
                          {v.status || "PENDING"}
                        </span>
                      </div>
                    ))}
                  {vehicles.filter((v) => v.operatorId === currentUser?.id)
                    .length === 0 && (
                    <p className="text-sm text-slate-500">
                      No vehicles are linked to this operator account yet.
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
                        "Enter a valid registration number, for example UP 32 CZ 8920.",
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
                        "This registration number is already listed.",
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
                        "Complete the vehicle model, RC owner and permit number.",
                        "error",
                      );
                      return;
                    }
                    if (
                      !(year >= 2000 && year <= new Date().getFullYear() + 1) ||
                      !(
                        Number.isInteger(capacity) &&
                        capacity >= 4 &&
                        capacity <= 60
                      )
                    ) {
                      showToast(
                        "Check the manufacture year and seating capacity.",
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
                        "Permit, fitness and insurance validity dates must be in the future.",
                        "error",
                      );
                      return;
                    }
                    const item = {
                      id: "VEH-" + Date.now().toString().slice(-8),
                      operatorId: currentUser.id,
                      operatorName:
                        currentUser.businessName ||
                        currentUser.operatorName ||
                        currentUser.fullName,
                      regNo,
                      category: vehicleForm.category,
                      model: vehicleForm.model.trim(),
                      year,
                      approvedCapacity: capacity,
                      capacity,
                      layoutType:
                        (
                          OP_VEHICLE_TYPES.find(
                            (x) => x.label === vehicleForm.category,
                          ) || {}
                        ).layout || "2x2",
                      rcOwner: vehicleForm.rcOwner.trim(),
                      permitNo: vehicleForm.permitNo.trim(),
                      permitValidUpto: vehicleForm.permitValidUpto,
                      fitnessValidUpto: vehicleForm.fitnessValidUpto,
                      insuranceValidUpto: vehicleForm.insuranceValidUpto,
                      documents: {
                        rc: "PENDING_REVIEW",
                        fitness: "PENDING_REVIEW",
                        permit: "PENDING_REVIEW",
                        insurance: "PENDING_REVIEW",
                      },
                      status: "PENDING",
                      rating: 0,
                      submittedAt: new Date().toISOString(),
                    };
                    // Save to Firestore first (Phase 4) — the vehicles
                    // listener adds it to state. A failed write shows an
                    // error and submits nothing.
                    try {
                      await setDoc(doc(db, "vehicles", item.id), item);
                    } catch (error) {
                      console.error(
                        "Could not submit vehicle to Firestore:",
                        error,
                      );
                      showToast(
                        "Vehicle could not be submitted — check your connection and operator approval, then try again.",
                        "error",
                      );
                      return;
                    }
                    setVehicles((prev) => [...prev, item]);
                    setAuditLogs((prev) => [
                      {
                        id: "LOG-" + Date.now(),
                        time: new Date().toLocaleTimeString(),
                        role: "OPERATOR",
                        message:
                          "Submitted additional vehicle " +
                          regNo +
                          " for admin review.",
                      },
                      ...prev,
                    ]);
                    setVehicleForm({
                      regNo: "",
                      category: "AC Seater Coach (2x2)",
                      model: "",
                      year: String(new Date().getFullYear()),
                      capacity: "16",
                      rcOwner: "",
                      permitNo: "",
                      permitValidUpto: "",
                      fitnessValidUpto: "",
                      insuranceValidUpto: "",
                    });
                    showToast(
                      "Vehicle submitted for admin review. It cannot publish trips until approved.",
                      "success",
                    );
                  }}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 border-t border-slate-100 pt-4"
                >
                  <label className="text-xs font-bold text-slate-600">
                    Registration number
                    <input
                      required
                      value={vehicleForm.regNo}
                      onChange={(e) =>
                        setVehicleForm((p) => ({
                          ...p,
                          regNo: e.target.value.toUpperCase(),
                        }))
                      }
                      placeholder="UP 32 CZ 8920"
                      className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-2.5 text-sm"
                    />
                  </label>
                  <label className="text-xs font-bold text-slate-600">
                    Vehicle type
                    <select
                      className="w-full mt-1 border border-slate-300 rounded-xl px-3 py-2.5 text-sm"
                      value={vehicleForm.category}
                      onChange={(e) =>
                        setVehicleForm((p) => ({
                          ...p,
                          category: e.target.value,
                        }))
                      }
                    >
                      {OP_VEHICLE_TYPES.map((v) => (
                        <option key={v.label}>{v.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs font-bold text-slate-600">
                    Make / model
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
                    Manufacture year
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
                    Seating capacity
                    <input
                      required
                      type="number"
                      min="4"
                      max="60"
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
                    Registered RC owner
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
                    Permit number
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
                    Permit valid until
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
                    Fitness valid until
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
                    Insurance valid until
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
                  <div className="sm:col-span-2 lg:col-span-3">
                    <p className="text-[11px] text-amber-700 bg-amber-50 rounded-lg p-3 mb-3">
                      Prototype note: this form records vehicle details and
                      dates, not the actual RC/permit/fitness/insurance files.
                      Upload securely to private storage before production.
                    </p>
                    <button
                      type="submit"
                      className="rounded-xl bg-brand-teal hover:bg-brand-tealDark text-white font-bold px-5 py-3"
                    >
                      <i className="fa-solid fa-plus mr-2"></i>Submit additional
                      vehicle
                    </button>
                  </div>
                </form>
              </div>

              {/* Publish a trip: only vehicles approved for this operator are selectable */}
              {(() => {
                const myApprovedVehicles = vehicles.filter(
                  (v) =>
                    v.operatorId === currentUser?.id && v.status === "APPROVED",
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
                        "Your vehicle must be approved by the admin before publishing a trip.",
                        "error",
                      );
                      return;
                    }

                    if (!from || !to || from.sequence >= to.sequence) {
                      showToast(
                        "Choose a valid forward route: destination must be after the origin.",
                        "error",
                      );
                      return;
                    }

                    if (
                      !tripForm.date ||
                      new Date(tripForm.date + "T23:59:59") < new Date()
                    ) {
                      showToast(
                        "Choose today or a future departure date.",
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
                        "This vehicle already has a trip for the same route, date and departure time.",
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
                      vehicleModel: vehicle.model || vehicle.category,
                      regNo: vehicle.regNo,
                      originId: from.id,
                      destinationId: to.id,
                      departureTime: tripForm.departureTime,
                      estimatedArrivalTime: tripForm.estimatedArrivalTime,
                      date: tripForm.date,
                      farePerKm: Number(tripForm.farePerKm),
                      baseFare: Number(tripForm.baseFare),
                      acceptedPaymentMethods: tripForm.acceptedPaymentMethods,
                      status: "SCHEDULED",
                      safetyInspectionCompleted: true,
                    };

                    // Save to Firestore first.
                    const tripRef = doc(db, "trips", newTrip.id);
                    await setDoc(tripRef, newTrip);

                    // Do not append to React state here; Firestore is authoritative.
                    // The Firestore onSnapshot listener is the single source of
                    // truth and will add this trip exactly once when it arrives.

                    setTripForm((previous) => ({
                      ...previous,
                      date: "",
                    }));

                    showToast(
                      "Trip published successfully to the shared database.",
                      "success",
                    );
                  } catch (error) {
                    console.error("Firestore trip publishing failed:", error);

                    showToast(
                      error?.code === "permission-denied"
                        ? "Permission denied. Check operator approval and Firestore rules."
                        : error?.message ||
                            "Could not publish trip. Please try again.",
                      "error",
                    );
                  } finally {
                    tripPublishInProgress.current = false;
                  }
                };

                const fieldClass =
                  "w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm bg-white";
                return (
                  <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
                    <div>
                      <h3 className="text-lg font-bold text-brand-navy">
                        <i className="fa-solid fa-route text-brand-teal mr-2"></i>
                        Add Trip / Publish Availability
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">
                        Publish a schedule for customers. Only admin-approved
                        vehicles can be listed.
                      </p>
                    </div>
                    {myApprovedVehicles.length === 0 ? (
                      <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900">
                        <strong>No approved vehicle yet.</strong>
                        <p className="mt-1 text-xs">
                          Your vehicle becomes approved automatically when the
                          admin approves your operator request.
                        </p>
                      </div>
                    ) : (
                      <form
                        onSubmit={publishTrip}
                        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
                      >
                        <label className="text-xs font-bold text-slate-600">
                          Approved vehicle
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
                                seats
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-xs font-bold text-slate-600">
                          From
                          <select
                            className={fieldClass + " mt-1"}
                            value={tripForm.originId}
                            onChange={(e) =>
                              setTripForm((p) => ({
                                ...p,
                                originId: e.target.value,
                              }))
                            }
                          >
                            {AUTHORIZED_STOPS.slice(0, -1).map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-xs font-bold text-slate-600">
                          To
                          <select
                            className={fieldClass + " mt-1"}
                            value={tripForm.destinationId}
                            onChange={(e) =>
                              setTripForm((p) => ({
                                ...p,
                                destinationId: e.target.value,
                              }))
                            }
                          >
                            {AUTHORIZED_STOPS.slice(1).map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-xs font-bold text-slate-600">
                          Departure date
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
                          Departure time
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
                          Estimated arrival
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
                          Fare per km (₹)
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
                          Base fare (₹)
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
                          Payment method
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
                            <option value="BOTH">App + On board</option>
                            <option value="APP">App only</option>
                            <option value="ON_BOARD">On board only</option>
                          </select>
                        </label>
                        <div className="sm:col-span-2 lg:col-span-3">
                          <button
                            type="submit"
                            className="bg-brand-teal hover:bg-brand-tealDark text-white font-bold rounded-xl px-5 py-3"
                          >
                            <i className="fa-solid fa-plus mr-2"></i>Publish
                            Trip
                          </button>
                        </div>
                      </form>
                    )}
                    <div className="border-t border-slate-100 pt-3 space-y-4">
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
                        const pastTrips = operatorTrips.filter(
                          (trip) =>
                            ["AWAITING_COMPLETION", "COMPLETED", "EXPIRED"].includes(
                              trip.status,
                            ),
                        );

                        const renderSection = (title, items, key) => (
                          <section key={key} className="space-y-2">
                            <h4 className="text-sm font-bold text-slate-700">
                              {title} ({items.length})
                            </h4>
                            {items.length === 0 ? (
                              <p className="text-xs text-slate-500">No {key.toLowerCase()} trips.</p>
                            ) : (
                              <div className="space-y-2">
                                {items.map((trip) => {
                                  const awaiting = trip.status === "AWAITING_COMPLETION";
                                  return (
                                    <div
                                      key={trip.id}
                                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50 rounded-lg p-3 text-xs"
                                    >
                                      <div className="space-y-1">
                                        <div className="font-bold text-slate-800">
                                          {trip.id} ·{" "}
                                          {AUTHORIZED_STOPS.find((stop) => stop.id === trip.originId)?.name.split("(")[0]}
                                          {" → "}
                                          {AUTHORIZED_STOPS.find((stop) => stop.id === trip.destinationId)?.name.split("(")[0]}
                                        </div>
                                        <div className="text-slate-600">
                                          {trip.date} · {trip.departureTime} · Arrival: {trip.estimatedArrivalTime || "Not specified"}
                                        </div>
                                        <div className="text-slate-600">
                                          {awaiting
                                            ? "Awaiting operator completion confirmation"
                                            : trip.status === "IN_PROGRESS"
                                              ? "In progress"
                                              : trip.status === "COMPLETED"
                                                ? "Completed"
                                                : trip.status === "EXPIRED"
                                                  ? "Expired · Never started"
                                                  : "Scheduled"}
                                        </div>
                                      </div>

                                      {trip.status === "SCHEDULED" && (() => {
                                        const eligibility = getTripStartEligibility(trip);
                                        return (
                                          <div className="flex flex-col items-end gap-1">
                                            <button
                                              type="button"
                                              onClick={() => handleStartTrip(trip.id)}
                                              disabled={!eligibility.eligible}
                                              title={eligibility.eligible ? "Start trip" : eligibility.message}
                                              className={`rounded-lg font-bold px-3 py-2 ${eligibility.eligible ? "bg-emerald-600 hover:bg-emerald-700 text-white" : "bg-slate-200 text-slate-500 cursor-not-allowed"}`}
                                            >
                                              <i className="fa-solid fa-play mr-1"></i>
                                              Start trip
                                            </button>
                                            {!eligibility.eligible && (
                                              <span className="text-[10px] text-slate-500">{eligibility.message}</span>
                                            )}
                                          </div>
                                        );
                                      })()}

                                      {awaiting && (
                                        <button
                                          type="button"
                                          onClick={() => handleConfirmTripCompleted(trip.id)}
                                          className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold px-3 py-2"
                                        >
                                          Confirm Trip Completed
                                        </button>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </section>
                        );

                        if (!operatorTrips.length) {
                          return <p className="text-xs text-slate-500">You have not published any trips yet.</p>;
                        }

                        return (
                          <>
                            {renderSection("Upcoming Trips", upcomingTrips, "Upcoming")}
                            {renderSection("Active Trips", activeTrips, "Active")}
                            {renderSection("Past Trips", pastTrips, "Past")}
                          </>
                        );
                      })()}
                    </div>
                  </div>
                );
              })()}

              {/* Operational Passenger Manifest (With On-Board Cash Logging) */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
                <div className="flex justify-between items-center">
                  <div>
                    <h3 className="text-lg font-bold text-brand-navy">
                      Live Passenger Manifest & On-Board Check-In
                    </h3>
                    <p className="text-xs text-slate-500">
                      Record cash / direct UPI collections for outstanding
                      balances
                    </p>
                  </div>
                  <span className="text-xs bg-slate-100 text-slate-600 px-2.5 py-1 rounded font-mono">
                    Trip ID: TRIP-301 (Scheduled 06:30 AM)
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-bold border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">Booking ID</th>
                        <th className="py-2.5 px-3">Passenger</th>
                        <th className="py-2.5 px-3">Segment (Board → Drop)</th>
                        <th className="py-2.5 px-3">Seats</th>
                        <th className="py-2.5 px-3">Advance</th>
                        <th className="py-2.5 px-3">Balance Status</th>
                        <th className="py-2.5 px-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bookings.map((bkg) => (
                        <tr key={bkg.id} className="hover:bg-slate-50/80">
                          <td className="py-3 px-3 font-mono font-bold text-brand-navy">
                            {bkg.id}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-bold text-slate-800">
                              {bkg.passengerName}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {bkg.passengerPhone}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            {bkg.originId} ({bkg.originSeq}) →{" "}
                            {bkg.destinationId} ({bkg.destSeq})
                          </td>
                          <td className="py-3 px-3 font-bold text-brand-teal">
                            {bkg.seats.join(", ")}
                          </td>
                          <td className="py-3 px-3 text-emerald-700 font-bold">
                            ₹{bkg.advancePaid}
                          </td>
                          <td className="py-3 px-3">
                            {bkg.operatorReportedCollected ? (
                              <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded">
                                Operator Reported (₹{bkg.balanceDue})
                              </span>
                            ) : (
                              <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5 rounded">
                                Pending ₹{bkg.balanceDue}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right">
                            {!bkg.operatorReportedCollected &&
                            bkg.status === "CONFIRMED" ? (
                              <button
                                onClick={() =>
                                  handleOperatorCollectBalance(bkg.id)
                                }
                                className="bg-brand-navy hover:bg-brand-slate text-white text-[11px] font-bold px-3 py-1.5 rounded shadow-sm"
                              >
                                Mark Collected
                              </button>
                            ) : (
                              <span className="text-slate-400 text-[11px]">
                                ✓ Settled
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-[11px] text-slate-500 flex items-center justify-between">
                  <span>
                    <i className="fa-solid fa-lock mr-1 text-slate-400"></i>{" "}
                    Automatic Inventory Rule: Operators cannot manually type
                    available seats. The backend auto-calculates free seats from
                    confirmed manifests.
                  </span>
                </div>
              </div>
            </div>
          )}

        {/* =========================================================================
                VIEW 7: ADMINISTRATOR CONTROL DASHBOARD
            ========================================================================== */}
        {isAdminVerified &&
          !adminCheckLoading &&
          (currentView === "ADMIN_DASH" || currentRole === "ADMIN") && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Total bookings</p>
                  <p className="text-2xl font-black text-slate-900">
                    {bookings.length}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">
                    Vehicles pending review
                  </p>
                  <p className="text-2xl font-black text-amber-700">
                    {vehicles.filter((v) => v.status === "PENDING").length}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Open SOS incidents</p>
                  <p className="text-2xl font-black text-rose-700">
                    {sosIncidents.filter((i) => i.status !== "RESOLVED").length}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Open support tickets</p>
                  <p className="text-2xl font-black text-teal-700">
                    {
                      supportTickets.filter((t) => t.status !== "RESOLVED")
                        .length
                    }
                  </p>
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <h3 className="text-lg font-extrabold text-brand-navy">
                  Operator Access Requests
                </h3>
                <p className="text-xs text-slate-500 mt-1 mb-4">
                  Review operator applications stored in your ConfirmSeat cloud database.
                </p>
                {(() => {
                  const mergedRequests = firestoreOperatorRequests;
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
                    iso ? (isFutureDate(iso) ? iso : iso + " (expired)") : "—";
                  return pending.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      No pending operator requests.
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {pending.map((u) => {
                        const p = u.operatorProfile;
                        const dl = OP_DL_TYPES.find(
                          (t) => t.id === (p && p.licence.type),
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
                              <span className="self-start text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded">
                                PENDING REVIEW
                              </span>
                            </div>
                            {p ? (
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                                <div className="space-y-1.5">
                                  <div className="font-extrabold text-brand-navy text-[11px]">
                                    Identity and licence
                                  </div>
                                  {kv("Driving licence", p.licence.number)}
                                  {kv(
                                    "Name on licence",
                                    p.licence.nameOnLicence,
                                  )}
                                  {kv("Class", dl ? dl.id : p.licence.type)}
                                  {kv("RTO", p.licence.rto)}
                                  {kv(
                                    "Valid until",
                                    expiry(p.licence.validUpto),
                                  )}
                                  {kv("PSV badge", p.licence.psvBadge)}
                                  {kv("Date of birth", p.identity.dob)}
                                  {kv(
                                    "Aadhaar",
                                    "XXXX XXXX " +
                                      p.identity.aadhaarLast4 +
                                      (p.identity.aadhaarVerificationMode ===
                                      "DEMO"
                                        ? " (demo OTP)"
                                        : " (verified)"),
                                  )}
                                </div>
                                <div className="space-y-1.5">
                                  <div className="font-extrabold text-brand-navy text-[11px]">
                                    Vehicle
                                  </div>
                                  {kv("Registration", p.vehicle.regNo)}
                                  {kv("Type", p.vehicle.category)}
                                  {kv(
                                    "Model",
                                    p.vehicle.model +
                                      " (" +
                                      p.vehicle.year +
                                      ")",
                                  )}
                                  {kv("Seats on RC", p.vehicle.capacity)}
                                  {kv("RC owner", p.vehicle.rcOwner)}
                                  {kv("Permit", p.vehicle.permitNo)}
                                  {kv(
                                    "Permit until",
                                    expiry(p.vehicle.permitValidUpto),
                                  )}
                                  {kv(
                                    "Fitness until",
                                    expiry(p.vehicle.fitnessValidUpto),
                                  )}
                                  {kv(
                                    "Insurance until",
                                    expiry(p.vehicle.insuranceValidUpto),
                                  )}
                                </div>
                                <div className="space-y-1.5">
                                  <div className="font-extrabold text-brand-navy text-[11px]">
                                    Documents uploaded
                                  </div>
                                  {Object.keys(OP_DOC_LABELS).map((k) =>
                                    kv(
                                      OP_DOC_LABELS[k],
                                      p.documents[k]
                                        ? p.documents[k].name
                                        : "Missing",
                                    ),
                                  )}
                                </div>
                              </div>
                            ) : (
                              <p className="text-xs text-amber-700">
                                This request was made before verification was
                                required. No licence, Aadhaar or vehicle details
                                were submitted. Reject it and ask the applicant
                                to apply again.
                              </p>
                            )}
                            <div className="flex gap-2">
                              <button
                                onClick={() => handleOperatorDecision(u, true)}
                                className="rounded-lg bg-brand-teal hover:bg-brand-tealDark text-white font-bold text-xs px-4 py-2.5"
                              >
                                Approve operator
                              </button>
                              <button
                                onClick={() => handleOperatorDecision(u, false)}
                                className="rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 font-bold text-xs px-4 py-2.5"
                              >
                                Reject
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {/* Admin Header */}
              <div className="bg-slate-900 text-white rounded-2xl p-6 shadow-md flex justify-between items-center">
                <div>
                  <span className="bg-amber-500/20 text-amber-400 font-bold px-2 py-0.5 rounded text-[10px] uppercase border border-amber-500/30">
                    Regulatory & Enforcement Console
                  </span>
                  <h2 className="text-2xl font-black mt-1">
                    UP State Transport Safety Authority
                  </h2>
                  <p className="text-xs text-slate-400">
                    Verifying commercial vehicles, permits, and enforcing zero
                    illegal carriageway pickup points.
                  </p>
                </div>
                <span className="text-xs bg-slate-800 text-slate-300 px-3 py-1 rounded font-mono">
                  Admin: RTO_LKO_SEC_4
                </span>
              </div>

              {/* Vehicle Verification Queue */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
                <div className="flex justify-between items-center">
                  <div>
                    <h3 className="text-lg font-bold text-brand-navy">
                      Vehicle Fleet Document Verification Queue
                    </h3>
                    <p className="text-xs text-slate-500">
                      Only vehicles with verified RC, Fitness, and Permit may be
                      published.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {vehicles.map((veh) => (
                    <div
                      key={veh.id}
                      className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-3"
                    >
                      <div className="flex justify-between items-start">
                        <div>
                          <div className="font-extrabold text-sm text-brand-navy">
                            {veh.regNo}
                          </div>
                          <div className="text-xs text-slate-600">
                            {veh.operatorName}
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                            veh.status === "APPROVED"
                              ? "bg-emerald-100 text-emerald-800"
                              : veh.status === "PENDING"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {veh.status}
                        </span>
                      </div>

                      <div className="text-xs text-slate-500 space-y-1">
                        <div>
                          Model: <strong>{veh.model}</strong>
                        </div>
                        <div>
                          Legal Approved Seating Capacity:{" "}
                          <strong className="text-brand-navy">
                            {veh.approvedCapacity} Seats
                          </strong>
                        </div>
                      </div>

                      {/* Document Badges */}
                      <div className="pt-2 border-t border-slate-200 grid grid-cols-2 gap-1 text-[10px]">
                        <span className="text-slate-600">
                          RC:{" "}
                          <strong className="text-emerald-700">
                            {veh.documents.rc}
                          </strong>
                        </span>
                        <span className="text-slate-600">
                          Fitness:{" "}
                          <strong className="text-emerald-700">
                            {veh.documents.fitness}
                          </strong>
                        </span>
                        <span className="text-slate-600">
                          Permit:{" "}
                          <strong
                            className={
                              veh.documents.permit === "VERIFIED"
                                ? "text-emerald-700"
                                : "text-amber-700"
                            }
                          >
                            {veh.documents.permit}
                          </strong>
                        </span>
                        <span className="text-slate-600">
                          Insurance:{" "}
                          <strong className="text-emerald-700">
                            {veh.documents.insurance}
                          </strong>
                        </span>
                      </div>

                      {/* Decision Buttons */}
                      <div className="pt-2 flex space-x-2">
                        <button
                          onClick={() =>
                            handleAdminVehicleDecision(veh.id, true)
                          }
                          className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-1.5 rounded text-xs"
                        >
                          Approve
                        </button>
                        <button
                          onClick={() =>
                            handleAdminVehicleDecision(veh.id, false)
                          }
                          className="flex-1 bg-rose-600 hover:bg-rose-700 text-white font-bold py-1.5 rounded text-xs"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Booking overview for support and reconciliation; payment status is still demo-only. */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-3">
                <div>
                  <h3 className="text-lg font-extrabold text-brand-navy">
                    <i className="fa-solid fa-ticket text-brand-teal mr-2"></i>
                    Booking Overview
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Bookings stored in Firestore — a shared live database.
                  </p>
                </div>
                {bookings.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No bookings recorded.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-500">
                        <tr>
                          <th className="p-2">Booking ID</th>
                          <th className="p-2">Passenger</th>
                          <th className="p-2">Trip</th>
                          <th className="p-2">Seats</th>
                          <th className="p-2">Fare</th>
                          <th className="p-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {bookings.map((b) => (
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
                              {(b.seats || []).join(", ")}
                            </td>
                            <td className="p-2">₹{b.totalFare}</td>
                            <td className="p-2">{b.status}</td>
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
                      SOS &amp; Safety Incidents
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      Review incident reports and update their status. This demo
                      stores reports in this browser only.
                    </p>
                  </div>
                  <span className="rounded-full bg-rose-50 text-rose-700 px-3 py-1 text-xs font-extrabold">
                    {sosIncidents.filter((i) => i.status !== "RESOLVED").length}{" "}
                    open
                  </span>
                </div>
                {sosIncidents.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
                    No SOS reports in this browser.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {sosIncidents.map((item) => (
                      <article
                        key={item.id}
                        className="border border-rose-100 rounded-xl p-4 space-y-2"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div>
                            <p className="font-extrabold text-slate-800">
                              {item.id} · {item.type}
                            </p>
                            <p className="text-xs text-slate-500">
                              {item.userRole} · {item.userName} ·{" "}
                              {item.userPhone || item.userEmail} ·{" "}
                              {new Date(item.createdAt).toLocaleString()}
                            </p>
                            {item.tripId && (
                              <p className="text-xs text-slate-600">
                                Trip/booking: {item.tripId}
                              </p>
                            )}
                            {item.location && (
                              <p className="text-xs text-slate-600">
                                Location: {item.location}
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
                            Mark in progress
                          </button>
                          <button
                            onClick={() =>
                              handleSosStatusUpdate(item.id, "RESOLVED")
                            }
                            className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white"
                          >
                            Mark resolved
                          </button>
                          {item.userPhone && (
                            <a
                              href={
                                "tel:" + item.userPhone.replace(/[^+0-9]/g, "")
                              }
                              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700"
                            >
                              Call reporter
                            </a>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
                <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
                  Production requirement: connect SOS reports to Firestore with
                  strict security rules and create an actual admin
                  alert/response process. This prototype does not dispatch
                  emergency services.
                </p>
              </div>

              {/* Support Ticket Management */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-extrabold text-brand-navy">
                      <i className="fa-solid fa-headset text-brand-teal mr-2"></i>
                      Passenger &amp; Operator Support
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      Review requests, update their status and send a response
                      to the user.
                    </p>
                  </div>
                  <select
                    value={supportFilter}
                    onChange={(e) => setSupportFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="ALL">All requests</option>
                    <option value="OPEN">Open</option>
                    <option value="IN_PROGRESS">In progress</option>
                    <option value="RESOLVED">Resolved</option>
                  </select>
                </div>
                {supportTickets.filter(
                  (t) => supportFilter === "ALL" || t.status === supportFilter,
                ).length === 0 ? (
                  <div className="rounded-xl bg-slate-50 p-8 text-center text-sm text-slate-500">
                    <i className="fa-regular fa-circle-check text-2xl mb-2"></i>
                    <p className="font-bold">
                      No support requests in this view
                    </p>
                    <p className="text-xs mt-1">
                      New passenger and operator requests will appear here.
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
                                  className={`text-[10px] font-extrabold rounded-full px-2 py-1 ${t.status === "RESOLVED" ? "bg-emerald-100 text-emerald-800" : t.status === "IN_PROGRESS" ? "bg-blue-100 text-blue-800" : "bg-amber-100 text-amber-800"}`}
                                >
                                  {t.status.replace("_", " ")}
                                </span>
                                <span className="text-[10px] font-bold uppercase rounded bg-slate-100 px-2 py-1 text-slate-600">
                                  {t.userRole}
                                </span>
                              </div>
                              <p className="text-xs text-slate-500 mt-1">
                                {t.id} · {t.userName} · {t.userEmail} ·{" "}
                                {new Date(t.createdAt).toLocaleString()}
                              </p>
                              <p className="text-xs text-slate-500 mt-1">
                                {t.category} · {t.priority} priority{" "}
                                {t.bookingId
                                  ? "· Reference: " + t.bookingId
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
                                Previous response:{" "}
                              </span>
                              <span className="text-teal-900 whitespace-pre-wrap">
                                {t.adminReply}
                              </span>
                            </div>
                          )}
                          <div className="flex flex-wrap gap-2">
                            <button
                              onClick={() =>
                                handleSupportTicketUpdate(t.id, "OPEN")
                              }
                              className="rounded-lg border border-amber-300 px-3 py-2 text-xs font-bold text-amber-800 hover:bg-amber-50"
                            >
                              Mark open
                            </button>
                            <button
                              onClick={() =>
                                handleSupportTicketUpdate(t.id, "IN_PROGRESS")
                              }
                              className="rounded-lg border border-blue-300 px-3 py-2 text-xs font-bold text-blue-800 hover:bg-blue-50"
                            >
                              In progress / Reply
                            </button>
                            <button
                              onClick={() =>
                                handleSupportTicketUpdate(t.id, "RESOLVED")
                              }
                              className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                            >
                              Resolve / Reply
                            </button>
                          </div>
                        </article>
                      ))}
                  </div>
                )}
                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
                  Tickets are stored in Firestore and sync between phones and
                  browsers. Replies from the admin appear here.
                </p>
              </div>

              {/* Audit Log Stream */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-3">
                <h3 className="text-base font-bold text-brand-navy">
                  Platform Concurrency & Security Audit Trail
                </h3>
                <div className="bg-slate-900 text-slate-200 rounded-xl p-4 font-mono text-xs max-h-60 overflow-y-auto space-y-2">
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
                          &lt;{log.role}&gt;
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
                Admin access is not enabled for this account
              </h2>
              <p className="mt-2 text-sm">
                Sign in with the configured administrator account. In a
                production deployment, admin access must be granted using
                trusted server-side authorization and Firebase security
                rules—not an email check in browser code.
              </p>
            </div>
          )}

        {/* =========================================================================
                VIEW 8: TEST SUITE RUNNER (15 PLATFORM SCENARIOS)
            ========================================================================== */}
        {currentView === "TESTS" && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 border-b border-slate-200 pb-4">
                <div>
                  <h2 className="text-xl font-extrabold text-brand-navy flex items-center">
                    <i className="fa-solid fa-vial-circle-check text-emerald-600 mr-2"></i>
                    Automated Architecture Test Runner
                  </h2>
                  <p className="text-xs text-slate-500">
                    Live checks of the core booking, fare and validation logic.
                  </p>
                </div>
                <span className="bg-emerald-100 text-emerald-800 font-bold text-xs px-3 py-1 rounded-full border border-emerald-300">
                  {(() => {
                    const r = runTests();
                    return (
                      r.filter((x) => x.pass).length +
                      "/" +
                      r.length +
                      " Passed"
                    );
                  })()}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                {runTests().map((t, i) => (
                  <div
                    key={i}
                    className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-start space-x-3"
                  >
                    <div
                      className={`w-6 h-6 rounded-full ${t.pass ? "bg-emerald-600" : "bg-rose-600"} text-white flex items-center justify-center text-xs font-bold shrink-0 mt-0.5`}
                    >
                      {t.pass ? "✓" : "✗"}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-brand-navy">
                        Test {i + 1}: {t.title}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {t.desc}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
                VIEW 9: POLICIES & EXPRESSWAY REGULATIONS
            ========================================================================== */}
        {currentView === "POLICIES" && (
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-5">
              <h2 className="text-2xl font-black text-brand-navy border-b border-slate-200 pb-3">
                Expressway Passenger & Operator Regulations
              </h2>

              <div className="space-y-4 text-xs text-slate-600 leading-relaxed">
                <div className="p-4 bg-teal-50 border border-teal-200 rounded-xl text-teal-900">
                  <h4 className="font-bold text-sm mb-1">
                    <i className="fa-solid fa-road mr-1"></i> 1. Lawful Boarding
                    & De-boarding Locations Only
                  </h4>
                  <p>
                    Boarding or stopping on expressway carriageways,
                    acceleration ramps, or arbitrary kilometre stones is
                    strictly prohibited by UPEIDA and Motor Vehicles Rules. All
                    Confirm Seat bookings take place exclusively at designated
                    service plazas, toll hubs, and authorized passenger
                    interchange loops.
                  </p>
                </div>

                <div>
                  <h4 className="font-bold text-slate-900 text-sm mb-1">
                    2. The ₹20 Advance Settlement Model
                  </h4>
                  <p>
                    Every passenger pays a flat ₹20 online booking advance to
                    guarantee their seat. This ₹20 belongs entirely to the
                    vehicle driver/operator and is subtracted from the total
                    agreed fare. The remaining balance is paid directly to the
                    operator or conductor upon boarding.
                  </p>
                </div>

                <div>
                  <h4 className="font-bold text-slate-900 text-sm mb-1">
                    3. Cancellation & Refund Policy
                  </h4>
                  <p>
                    Cancellations made more than 2 hours prior to scheduled
                    origin departure are entitled to a refund of the ₹20 advance
                    minus a ₹10 processing fee. In the rare event of operator
                    cancellation or vehicle breakdown, the advance is refunded
                    100% in full.
                  </p>
                </div>

                <div>
                  <h4 className="font-bold text-slate-900 text-sm mb-1">
                    4. Operator Pilot & Commercial Terms
                  </h4>
                  <p>
                    During the initial 30-day pilot, verified operators enjoy
                    full platform access free of charge. Future commercial plans
                    are proposed at ₹299 per vehicle/month, keeping passenger
                    booking completely zero-commission.
                  </p>
                </div>

                <div>
                  <h4 className="font-bold text-slate-900 text-sm mb-1">
                    5. Operator Identity & Vehicle Verification
                  </h4>
                  <p>
                    Operators must submit a valid driving licence with a PSV
                    badge, an Aadhaar OTP check, and the vehicle's RC, permit,
                    fitness certificate and insurance before they can publish
                    trips. Only the last 4 digits of an Aadhaar number are
                    stored, and all details are used for verification only.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
        {currentView === "TERMS_OF_USE" && (
          <LegalPageShell
            title="Terms of Use"
            updated="9 December 2026"
            onBack={() => setCurrentView("HOME")}
          >
            <TermsOfUse onNavigate={setCurrentView} />
          </LegalPageShell>
        )}
        {currentView === "TERMS_OF_SERVICE" && (
          <LegalPageShell
            title="Terms of Service"
            updated="9 December 2026"
            onBack={() => setCurrentView("HOME")}
          >
            <TermsOfService />
          </LegalPageShell>
        )}
        {currentView === "PRIVACY_POLICY" && (
          <LegalPageShell
            title="Privacy Policy"
            updated="9 December 2026"
            onBack={() => setCurrentView("HOME")}
          >
            <PrivacyPolicy />
          </LegalPageShell>
        )}
        {currentView === "DISCLAIMER" && (
          <LegalPageShell
            title="Disclaimer"
            updated="9 December 2026"
            onBack={() => setCurrentView("HOME")}
          >
            <Disclaimer />
          </LegalPageShell>
        )}
      </main>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <nav className="md:hidden sticky bottom-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 py-2 px-3 flex justify-around items-center shadow-lg">
        <button
          onClick={() => setCurrentView("HOME")}
          className={`flex flex-col items-center text-xs font-bold ${currentView === "HOME" || currentView === "SEARCH" ? "text-brand-teal" : "text-slate-500"}`}
        >
          <i className="fa-solid fa-compass text-base mb-0.5"></i>
          <span>Trips</span>
        </button>

        <button
          onClick={() => setCurrentView("MY_BOOKINGS")}
          className={`flex flex-col items-center text-xs font-bold ${currentView === "MY_BOOKINGS" ? "text-brand-teal" : "text-slate-500"}`}
        >
          <i className="fa-solid fa-ticket text-base mb-0.5"></i>
          <span>Bookings</span>
        </button>

        <button
          onClick={() => {
            if (!currentUser) openAuth("login");
            else setCurrentView("SOS");
          }}
          className={`flex flex-col items-center text-xs font-bold ${currentView === "SOS" ? "text-rose-600" : "text-rose-500"}`}
        >
          <i className="fa-solid fa-triangle-exclamation text-base mb-0.5"></i>
          <span>SOS</span>
        </button>

        <button
          onClick={() => {
            if (!currentUser) openAuth("login");
            else {
              setProfileForm({
                fullName: currentUser.fullName || "",
                phone: currentUser.phone || "",
              });
              setCurrentView("PROFILE");
            }
          }}
          className={`flex flex-col items-center text-xs font-bold ${currentView === "PROFILE" ? "text-brand-teal" : "text-slate-500"}`}
        >
          <i className="fa-solid fa-user text-base mb-0.5"></i>
          <span>Profile</span>
        </button>

        <button
          onClick={() => {
            if (!currentUser) openAuth("login");
            else setCurrentView("SUPPORT");
          }}
          className={`flex flex-col items-center text-xs font-bold ${currentView === "SUPPORT" ? "text-brand-teal" : "text-slate-500"}`}
        >
          <i className="fa-solid fa-headset text-base mb-0.5"></i>
          <span>Help</span>
        </button>

        <button
          onClick={() => {
            if (currentRole === "OPERATOR") setCurrentView("OPERATOR_DASH");
            else if (currentRole === "ADMIN") setCurrentView("ADMIN_DASH");
            else setCurrentView("POLICIES");
          }}
          className={`flex flex-col items-center text-xs font-bold ${currentView === "OPERATOR_DASH" || currentView === "ADMIN_DASH" || currentView === "POLICIES" ? "text-brand-teal" : "text-slate-500"}`}
        >
          <i className="fa-solid fa-sliders text-base mb-0.5"></i>
          <span>Portal</span>
        </button>
      </nav>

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
              (b.passengerEmail || "").toLowerCase() ===
                (currentUser.email || "").toLowerCase() &&
              activeTrips.some((t) => t.id === b.tripId),
          );
          activeTrip = myActiveBooking
            ? activeTrips.find((t) => t.id === myActiveBooking.tripId)
            : null;
        }
        if (!activeTrip || currentView === "SOS") return null;
        return (
          <div className="fixed bottom-20 md:bottom-6 right-3 sm:right-6 z-[80] max-w-[calc(100vw-1.5rem)]">
            <button
              type="button"
              onClick={() => openTripSOS(activeTrip.id)}
              className="flex items-center gap-3 rounded-full bg-rose-600 hover:bg-rose-700 text-white shadow-2xl border-2 border-white px-4 py-3 animate-pulse focus:outline-none focus:ring-4 focus:ring-rose-300"
              aria-label="Open emergency SOS for active trip"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-rose-600">
                <i className="fa-solid fa-triangle-exclamation text-xl"></i>
              </span>
              <span className="text-left leading-tight">
                <strong className="block text-sm">SOS Emergency</strong>
                <span className="text-[11px] opacity-90">
                  Trip {activeTrip.id} · Get help
                </span>
              </span>
            </button>
          </div>
        );
      })()}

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
              Confirm trip start
            </h2>
            <p className="text-sm text-slate-600">
              Are you ready to start this trip? Once confirmed, the trip will be
              marked <strong>In progress</strong> and the SOS quick action will
              become available.
            </p>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-sm space-y-1">
              <p>
                <span className="text-slate-500">Trip:</span>{" "}
                <strong>{tripStartCandidate.id}</strong>
              </p>
              <p>
                <span className="text-slate-500">Vehicle:</span>{" "}
                <strong>
                  {tripStartCandidate.regNo || tripStartCandidate.vehicleModel}
                </strong>
              </p>
              <p>
                <span className="text-slate-500">Departure:</span>{" "}
                <strong>
                  {tripStartCandidate.date || "Date not set"} ·{" "}
                  {tripStartCandidate.departureTime || "Time not set"}
                </strong>
              </p>
            </div>
            <div className="flex gap-3 justify-end">
              <button
                type="button"
                onClick={() => setTripStartCandidate(null)}
                className="rounded-xl border border-slate-300 px-4 py-2.5 font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmStartTrip}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2.5 font-bold text-white"
              >
                Yes, start trip
              </button>
            </div>
          </div>
        </div>
      )}

      <AppFooter onNavigate={setCurrentView} />
    </div>
  );
}

export default App;
