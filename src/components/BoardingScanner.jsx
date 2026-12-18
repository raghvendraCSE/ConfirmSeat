// ConfirmSeats — QR boarding scanner (Phase 5, 12 Dec 2026).
//
// The operator points the phone at a passenger's ticket QR (rendered by
// TicketQR — JSON { v: 1, app: "ConfirmSeats", id, route, seats, ... })
// and the passenger is checked in. Free, on-device: jsQR decodes frames
// from the back camera, exactly like DocumentScanner's camera pattern.
// Manual "Mark Collected" in the manifest is untouched — this is an
// additional, faster path, and a typed booking ID works when the camera
// cannot (denied / no camera / torn QR).
//
// Checks, in order: QR is a ConfirmSeats ticket → booking exists → it
// belongs to this operator → its trip is IN_PROGRESS → ticket is CONFIRMED
// → not already checked in. Any failure shows a plain-language error and
// keeps scanning; only a passing ticket writes (markCheckedIn, one
// transaction, so two phones cannot double-check-in the same passenger).
import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { markCheckedIn } from "../lib/cloudData.js";

const SCAN_EVERY_MS = 300;

function parseTicketQr(text) {
  let data = null;
  try {
    data = JSON.parse(String(text || ""));
  } catch {
    return { error: "This QR does not look like a ConfirmSeats ticket. Please show the ticket QR." };
  }
  if (!data || data.v !== 1 || data.app !== "ConfirmSeats" || typeof data.id !== "string") {
    return { error: "This QR does not look like a ConfirmSeats ticket. Please show the ticket QR." };
  }
  return { bookingId: data.id, payload: data };
}

export default function BoardingScanner({
  trips,
  bookings,
  operatorId,
  currentUser,
  onCheckedIn,
  onClose,
  L = (s) => s,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const canvasRef = useRef(null);
  const verifyRef = useRef(null);
  const scanningRef = useRef(false);

  const [phase, setPhase] = useState("camera"); // camera | success | error
  const [error, setError] = useState("");
  const [checkedIn, setCheckedIn] = useState(null); // { booking, trip }
  const [manualId, setManualId] = useState("");
  const [busy, setBusy] = useState(false);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  // Verify one booking id and check the passenger in. Returns nothing;
  // success/error are shown in the modal itself.
  const verifyAndCheckIn = async (bookingId) => {
    if (scanningRef.current) return;
    scanningRef.current = true;
    setBusy(true);
    setError("");
    try {
      const booking = (bookings || []).find((b) => b.id === bookingId);
      if (!booking) {
        throw new Error("No ticket found for this booking ID. Please check the ID and try again.");
      }
      if (booking.operatorId !== operatorId) {
        throw new Error("This ticket is not for this operator's trip.");
      }
      const trip = (trips || []).find((t) => t.id === booking.tripId);
      if (!trip) {
        throw new Error("Trip for this ticket not found.");
      }
      if (trip.status !== "IN_PROGRESS") {
        throw new Error(
          "This trip has not started yet — boarding is allowed only on a running trip.",
        );
      }
      if (booking.status !== "CONFIRMED") {
        throw new Error(
          L("This ticket is {0} — boarding is allowed only on a CONFIRMED ticket.", L(booking.status)),
        );
      }
      if (booking.checkedIn) {
        throw new Error(
          L("{0} is already checked in (seats {1}).", booking.passengerName, (booking.seats || []).join(", ")),
        );
      }
      await markCheckedIn(booking, currentUser);
      stopCamera();
      setCheckedIn({ booking, trip });
      setPhase("success");
      if (typeof onCheckedIn === "function") onCheckedIn(booking);
    } catch (err) {
      setError(err?.message || "Check-in failed. Please try again.");
      setPhase("error");
    } finally {
      setBusy(false);
      scanningRef.current = false;
    }
  };

  useEffect(() => {
    verifyRef.current = verifyAndCheckIn;
  });

  // Stable callbacks (refs + setState only) so the camera effect's deps
  // stay exhaustive without a suppression.
  const startCamera = useCallback(async () => {
    setError("");
    setCheckedIn(null);
    setPhase("camera");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch {
      setError(
        "Could not open the camera. Allow camera permission, or type the booking ID below to check in.",
      );
      setPhase("error");
    }
  }, []);

  const handleQrText = useCallback((text) => {
    const parsed = parseTicketQr(text);
    if (parsed.error) {
      setError(parsed.error);
      setPhase("error");
      return;
    }
    if (verifyRef.current) verifyRef.current(parsed.bookingId);
  }, []);

  useEffect(() => {
    if (phase !== "camera") return undefined;
    let stopped = false;
    startCamera();
    const id = setInterval(() => {
      if (stopped || scanningRef.current) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || !video.videoWidth || video.readyState < 2) return;
      const scale = Math.min(1, 640 / video.videoWidth);
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imageData.data, imageData.width, imageData.height);
      if (code && code.data) handleQrText(code.data);
    }, SCAN_EVERY_MS);
    return () => {
      stopped = true;
      clearInterval(id);
      stopCamera();
    };
  }, [phase, startCamera, handleQrText]);

  const scanAgain = () => {
    setError("");
    setCheckedIn(null);
    setPhase("camera");
  };

  const submitManualId = () => {
    const id = manualId.trim();
    if (!id) {
      setError("Enter the booking ID — e.g. CS-952104.");
      setPhase("error");
      return;
    }
    verifyRef.current(id);
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/80 flex items-center justify-center p-4 text-white">
      <div className="w-full max-w-[520px] max-h-[88vh] rounded-2xl overflow-y-auto bg-black flex flex-col shadow-2xl">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div>
            <div className="text-sm font-extrabold">{L("Scan ticket — boarding check-in")}</div>
            <div className="text-xs text-white/60">
              {L("Keep the passenger ticket QR inside the frame")}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-full bg-white/15 hover:bg-white/25 w-9 h-9 text-lg leading-none"
            aria-label={L("Close scanner")}
          >
            ×
          </button>
        </div>

        {phase === "camera" && (
          <>
            <div className="relative w-full overflow-hidden aspect-[4/3] shrink-0">
              <video
                ref={videoRef}
                playsInline
                muted
                className="absolute inset-0 w-full h-full object-cover"
              />
              <div className="absolute inset-8 rounded-2xl border-2 border-dashed border-white/80 pointer-events-none">
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-black/70 text-[11px] font-bold px-2 py-0.5 rounded whitespace-nowrap">
                  {L("Keep the QR inside the frame")}
                </div>
              </div>
            </div>
            <canvas ref={canvasRef} className="hidden" />
            <div className="px-4 py-3 space-y-3">
              <p className="text-xs text-white/75 text-center">
                {busy
                  ? L("Checking in…")
                  : L("The passenger will be checked in automatically once the QR is detected.")}
              </p>
              <div className="flex gap-2">
                <input
                  value={manualId}
                  onChange={(e) => setManualId(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") submitManualId();
                  }}
                  placeholder={L("Booking ID — e.g. CS-952104")}
                  className="flex-1 min-w-0 rounded-xl bg-white/10 border border-white/25 px-3 py-2.5 text-sm placeholder:text-white/40 outline-none focus:border-white/60"
                />
                <button
                  type="button"
                  onClick={submitManualId}
                  className="rounded-xl bg-white text-slate-900 px-4 py-2.5 text-sm font-extrabold"
                >
                  {L("Check in")}
                </button>
              </div>
              <p className="text-[11px] text-white/50 text-center">
                {L("If the camera does not open or the QR is damaged, check in with the booking ID.")}
              </p>
            </div>
          </>
        )}

        {phase === "success" && checkedIn && (
          <div className="flex flex-col items-center gap-3 px-6 py-8 text-center">
            <div className="w-14 h-14 rounded-full bg-emerald-500 flex items-center justify-center text-2xl">
              ✓
            </div>
            <div>
              <div className="font-extrabold text-lg">{checkedIn.booking.passengerName}</div>
              <div className="text-sm text-white/75">
                {L("Seats")} {(checkedIn.booking.seats || []).join(", ")} ·{" "}
                {checkedIn.booking.id}
              </div>
              <div className="text-xs text-white/60 mt-1">
                {checkedIn.trip.id} ·{" "}
                {checkedIn.booking.originId} → {checkedIn.booking.destinationId}
              </div>
              {(checkedIn.booking.boardingPoint ||
                checkedIn.booking.dropPoint) && (
                <div className="text-xs text-white/75 mt-1">
                  {L("Boarding")}: {L(checkedIn.booking.boardingPoint || "")}
                  {"  ·  "}
                  {L("Drop")}: {L(checkedIn.booking.dropPoint || "")}
                </div>
              )}
              {Number(checkedIn.booking.balanceDue) > 0 && (
                <div className="text-xs font-bold text-amber-200 mt-1">
                  {L("Collect at boarding")}: ₹
                  {Number(checkedIn.booking.balanceDue)}
                </div>
              )}
            </div>
            <p className="text-xs text-emerald-200 font-bold">{L("Checked in ✓")}</p>
            <div className="flex gap-3 w-full max-w-xs mt-2">
              <button
                type="button"
                onClick={scanAgain}
                className="flex-1 rounded-xl bg-white text-slate-900 py-3 text-sm font-extrabold"
              >
                {L("Scan next ticket")}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-xl border border-white/40 py-3 text-sm font-bold"
              >
                {L("Close")}
              </button>
            </div>
          </div>
        )}

        {phase === "error" && (
          <div className="flex flex-col items-center gap-4 px-6 py-6 text-center">
            <p className="text-sm leading-relaxed text-white/85">{L(error)}</p>
            <div className="flex gap-2 w-full max-w-sm">
              <input
                value={manualId}
                onChange={(e) => setManualId(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") submitManualId();
                }}
                placeholder={L("Booking ID — e.g. CS-952104")}
                className="flex-1 min-w-0 rounded-xl bg-white/10 border border-white/25 px-3 py-2.5 text-sm placeholder:text-white/40 outline-none focus:border-white/60"
              />
              <button
                type="button"
                onClick={submitManualId}
                className="rounded-xl bg-white text-slate-900 px-4 py-2.5 text-sm font-extrabold"
              >
                {L("Check in")}
              </button>
            </div>
            <div className="flex gap-3 w-full max-w-xs">
              <button
                type="button"
                onClick={scanAgain}
                className="flex-1 rounded-xl bg-white text-slate-900 py-3 text-sm font-extrabold"
              >
                {L("Scan again")}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-xl border border-white/40 py-3 text-sm font-bold"
              >
                {L("Close")}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
