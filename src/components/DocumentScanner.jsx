import { useEffect, useRef, useState } from "react";
import { parseDocText } from "../lib/ocrParse.js";

// Free on-device document scanner for operator signup.
// Camera phone aur PC dono par document-size ka card khulta hai — pura
// screen kabhi nahi. Auto-capture: jab frame saaf (sharp) + stable ho aur
// OCR ko document ka text mile, to photo apne aap capture ho jati hai.
// Manual Capture aur photo upload hamesha fallback me rehte hain.
// Tesseract.js (eng+hin) browser me hi chalta hai — no server upload,
// no paid API, no key.
const KEY_FIELD = {
  dl: "dlNumber",
  rc: "vehReg",
  permit: "permitNo",
  fitness: "fitnessValidUpto",
  insurance: "insuranceValidUpto",
};
const SHARP_MIN = 40; // Laplacian variance — sharp printed text is 100+
const MOTION_MAX = 8; // mean abs pixel diff — static frame is ~0-2
const STEADY_TICKS = 3; // ~1.8s of sharp + stable
const DETECT_EVERY_MS = 600;

export default function DocumentScanner({
  docKey,
  docLabel,
  scanIndex,
  scanTotal,
  onScanned,
  onClose,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileRef = useRef(null);
  const workerRef = useRef(null);
  const workerBusyRef = useRef(false);
  const prevGrayRef = useRef(null);
  const stableCountRef = useRef(0);
  const detectTriesRef = useRef(0);
  const phaseRef = useRef("camera");
  const statusRef = useRef("loading");
  const stoppedRef = useRef(false);

  const [phase, setPhase] = useState("camera"); // camera | ocr | review | error
  const [error, setError] = useState("");
  const [captured, setCaptured] = useState(null); // { dataUrl, file }
  const [ocrProgress, setOcrProgress] = useState(0);
  const [fields, setFields] = useState(null);
  const [rawText, setRawText] = useState("");
  const [ocrFailed, setOcrFailed] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [detectStatus, setDetectStatus] = useState("loading"); // loading | detecting | steady | checking | noworker
  const [detectHint, setDetectHint] = useState("");

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const setStatus = (s) => {
    if (statusRef.current === s) return;
    statusRef.current = s;
    setDetectStatus(s);
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraReady(false);
  };

  const stopWorker = async () => {
    if (workerRef.current) {
      try {
        await workerRef.current.terminate();
      } catch (e) {
        /* ignore */
      }
      workerRef.current = null;
    }
  };

  const getWorker = async () => {
    if (workerRef.current) return workerRef.current;
    // Dynamic import: tesseract.js loads only when scanning starts,
    // so the main bundle stays small.
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker("eng+hin", 1, {
      logger: (m) => {
        if (m.status === "recognizing text") setOcrProgress(m.progress || 0);
      },
    });
    workerRef.current = worker;
    return worker;
  };

  const startCamera = async () => {
    setError("");
    setCaptured(null);
    setFields(null);
    setRawText("");
    setOcrFailed(false);
    setDetectHint("");
    stableCountRef.current = 0;
    detectTriesRef.current = 0;
    prevGrayRef.current = null;
    stoppedRef.current = false;
    setStatus("loading");
    setPhase("camera");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "environment",
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      if (stoppedRef.current) return;
      setCameraReady(true);
      setStatus("detecting");
      // Warm up the OCR worker so auto-capture is ready when the
      // document comes into frame. Failure only disables auto-capture.
      getWorker().catch(() => {
        if (!stoppedRef.current) setStatus("noworker");
      });
    } catch (e) {
      setError(
        "Camera nahi khul paya. Camera permission allow karo, ya neeche se photo upload karo.",
      );
      setPhase("error");
    }
  };

  useEffect(() => {
    startCamera();
    return () => {
      stoppedRef.current = true;
      stopCamera();
      stopWorker();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey]);

  // ---- auto-capture: sharp + stable frame, then one OCR check ----
  const frameMetrics = (gray, w, h, prev) => {
    let lapSum = 0;
    let lapSq = 0;
    let diffSum = 0;
    let n = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x += 2) {
        const i = y * w + x;
        const lap =
          gray[i - w] + gray[i - 1] + gray[i + 1] + gray[i + w] - 4 * gray[i];
        lapSum += lap;
        lapSq += lap * lap;
        if (prev) diffSum += Math.abs(gray[i] - prev[i]);
        n++;
      }
    }
    const mean = lapSum / n;
    return {
      sharpness: lapSq / n - mean * mean,
      motion: prev ? diffSum / n : 0,
    };
  };

  const canvasToFile = (canvas) =>
    new Promise((resolve) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) return resolve(null);
          resolve(
            new File([blob], `scan-${docKey}-${Date.now()}.jpg`, {
              type: "image/jpeg",
            }),
          );
        },
        "image/jpeg",
        0.85,
      );
    });

  const hasUsefulField = (parsed) => {
    if (!parsed) return false;
    const key = KEY_FIELD[docKey];
    if (key && parsed[key]) return true;
    return Object.keys(parsed).length > 0;
  };

  const tryAutoCapture = async () => {
    if (workerBusyRef.current || phaseRef.current !== "camera") return;
    workerBusyRef.current = true;
    setStatus("checking");
    try {
      const video = videoRef.current;
      if (!video || !video.videoWidth) return;
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 900 / video.videoWidth);
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
      const worker = await getWorker();
      if (phaseRef.current !== "camera" || stoppedRef.current) return;
      const { data } = await worker.recognize(canvas);
      if (phaseRef.current !== "camera" || stoppedRef.current) return;
      const text = data.text || "";
      const parsed = parseDocText(docKey, text);
      const looksLikeDoc =
        hasUsefulField(parsed) || text.replace(/\s/g, "").length > 25;
      if (looksLikeDoc) {
        const file = await canvasToFile(canvas);
        if (!file || phaseRef.current !== "camera") return;
        stopCamera();
        setCaptured({ dataUrl: canvas.toDataURL("image/jpeg", 0.85), file });
        setRawText(text);
        setFields(parsed);
        setOcrFailed(false);
        setPhase("review");
      } else {
        stableCountRef.current = 0;
        setDetectHint(
          "Document dikh raha hai par text saaf nahi padha — thoda paas se, seedha rakho, ya Capture dabao.",
        );
        setStatus("detecting");
      }
    } catch (e) {
      stableCountRef.current = 0;
      setStatus("detecting");
    } finally {
      workerBusyRef.current = false;
      if (phaseRef.current === "camera" && statusRef.current === "checking") {
        setStatus("detecting");
      }
    }
  };

  const detectTick = () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth) return;
    if (workerBusyRef.current || phaseRef.current !== "camera") return;
    detectTriesRef.current += 1;
    if (detectTriesRef.current === 50 && !detectHint) {
      setDetectHint(
        "Auto-capture nahi ho raha — Capture dabao ya photo upload karo.",
      );
    }
    const small = document.createElement("canvas");
    const sw = 320;
    const sh = Math.max(1, Math.round((sw * video.videoHeight) / video.videoWidth));
    small.width = sw;
    small.height = sh;
    const ctx = small.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(video, 0, 0, sw, sh);
    const img = ctx.getImageData(0, 0, sw, sh).data;
    const gray = new Uint8ClampedArray(sw * sh);
    for (let i = 0, j = 0; i < img.length; i += 4, j++) {
      gray[j] = (img[i] * 3 + img[i + 1] * 6 + img[i + 2]) / 10;
    }
    const { sharpness, motion } = frameMetrics(
      gray,
      sw,
      sh,
      prevGrayRef.current,
    );
    prevGrayRef.current = gray;
    if (sharpness > SHARP_MIN && motion < MOTION_MAX) {
      stableCountRef.current += 1;
      setStatus("steady");
    } else {
      stableCountRef.current = 0;
      setStatus("detecting");
    }
    if (stableCountRef.current >= STEADY_TICKS) {
      stableCountRef.current = 0;
      tryAutoCapture();
    }
  };

  useEffect(() => {
    if (phase !== "camera" || !cameraReady) return undefined;
    const id = setInterval(detectTick, DETECT_EVERY_MS);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, cameraReady]);

  const runOcr = async (dataUrl, file) => {
    setPhase("ocr");
    setOcrProgress(0);
    try {
      const worker = await getWorker();
      const { data } = await worker.recognize(dataUrl);
      const parsed = parseDocText(docKey, data.text || "");
      setRawText(data.text || "");
      setFields(parsed);
      setOcrFailed(false);
    } catch (e) {
      // OCR failed, but the photo is still usable as the document:
      // the operator fills the fields by hand.
      setRawText("");
      setFields({});
      setOcrFailed(true);
    }
    setPhase("review");
  };

  const capture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0);
    stopCamera();
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError("Photo nahi ban paya. Dobara try karo.");
          setPhase("error");
          return;
        }
        const file = new File([blob], `scan-${docKey}-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
        setCaptured({ dataUrl, file });
        runOcr(dataUrl, file);
      },
      "image/jpeg",
      0.85,
    );
  };

  const onPickFile = (picked) => {
    if (!picked) return;
    if (!picked.type.startsWith("image/")) {
      setError("Sirf photo (JPG ya PNG) scan hoti hai. PDF ko seedha upload karo.");
      setPhase("error");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      setCaptured({ dataUrl, file: picked });
      runOcr(dataUrl, picked);
    };
    reader.readAsDataURL(picked);
  };

  const fieldLabels = {
    dob: "Date of birth",
    dlName: "Name on driving licence",
    dlNumber: "Driving licence number",
    dlRto: "Issuing RTO",
    dlValidUpto: "Licence valid until",
    vehReg: "Registration number",
    rcOwner: "Registered owner",
    vehYear: "Year of manufacture",
    permitNo: "Permit number",
    permitValidUpto: "Permit valid until",
    fitnessValidUpto: "Fitness valid until",
    insuranceValidUpto: "Insurance valid until",
  };

  const filledEntries = fields ? Object.entries(fields) : [];

  const statusText = {
    loading: "Camera khul raha hai…",
    detecting:
      "Document ko frame me rakho — saaf aate hi apne aap capture ho jayega",
    steady: "Saaf dikh raha hai…",
    checking: "Document padh raha hun…",
    noworker:
      "Auto-capture ke liye internet chahiye — Capture dabao ya photo upload karo.",
  }[detectStatus];

  return (
    <div className="fixed inset-0 z-[80] bg-black/80 flex items-center justify-center p-4 text-white">
      <div className="w-full max-w-[520px] max-h-[88vh] rounded-2xl overflow-y-auto bg-black flex flex-col shadow-2xl">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div>
            <div className="text-sm font-extrabold">
              Scan {docLabel}
              {scanTotal > 1 ? ` — Document ${scanIndex} of ${scanTotal}` : ""}
            </div>
            <div className="text-xs text-white/60">
              Document ko frame me rakho — details khud bhar jayengi
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-full bg-white/15 hover:bg-white/25 w-9 h-9 text-lg leading-none"
            aria-label="Close scanner"
          >
            ×
          </button>
        </div>

        {phase === "camera" && (
          <>
            <div className="relative w-full overflow-hidden aspect-[1.586/1] shrink-0">
              <video
                ref={videoRef}
                playsInline
                muted
                className="absolute inset-0 w-full h-full object-cover"
              />
              <div className="absolute inset-4 rounded-2xl border-2 border-dashed border-white/80 pointer-events-none">
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-black/70 text-[11px] font-bold px-2 py-0.5 rounded whitespace-nowrap">
                  Document ko frame ke andar rakho
                </div>
              </div>
            </div>
            <div className="px-4 py-3 flex flex-col items-center gap-2">
              <p className="text-xs text-white/75 text-center flex items-center gap-2">
                {(detectStatus === "detecting" || detectStatus === "steady") && (
                  <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                )}
                {statusText}
              </p>
              {detectHint && (
                <p className="text-[11px] text-amber-200/90 text-center">
                  {detectHint}
                </p>
              )}
              <button
                type="button"
                onClick={capture}
                className="mt-1 w-16 h-16 rounded-full bg-white border-4 border-white/60 shadow-lg flex items-center justify-center"
                aria-label="Capture photo"
              >
                <span className="w-12 h-12 rounded-full bg-white ring-2 ring-slate-400" />
              </button>
              <button
                type="button"
                onClick={() => fileRef.current && fileRef.current.click()}
                className="text-xs font-bold text-white/85 underline"
              >
                Camera nahi hai? Photo upload karo
              </button>
            </div>
          </>
        )}

        {phase === "ocr" && (
          <div className="flex flex-col items-center justify-center gap-4 px-6 py-8 text-center">
            {captured && (
              <img
                src={captured.dataUrl}
                alt="Scanned document"
                className="max-h-56 rounded-xl border border-white/25"
              />
            )}
            <div className="w-full max-w-xs">
              <div className="h-2 rounded-full bg-white/20 overflow-hidden">
                <div
                  className="h-full bg-white transition-all"
                  style={{ width: `${Math.round(ocrProgress * 100)}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-white/70">
                Document padh raha hun… {Math.round(ocrProgress * 100)}%
              </p>
            </div>
          </div>
        )}

        {phase === "review" && (
          <div className="overflow-y-auto px-4 py-3 space-y-4">
            {captured && (
              <img
                src={captured.dataUrl}
                alt="Scanned document"
                className="max-h-56 mx-auto rounded-xl border border-white/25"
              />
            )}
            {ocrFailed && (
              <p className="text-xs leading-relaxed bg-amber-500/20 border border-amber-400/40 text-amber-100 rounded-xl px-3 py-2">
                Text padh nahi paya — photo phir bhi document ke roop me lag
                jayegi, details haath se bhar dena.
              </p>
            )}
            {!ocrFailed && filledEntries.length === 0 && (
              <p className="text-xs leading-relaxed bg-amber-500/20 border border-amber-400/40 text-amber-100 rounded-xl px-3 py-2">
                Is photo se koi field nahi bhari ja saki — photo phir bhi
                document ke roop me lag jayegi, details haath se bhar dena.
              </p>
            )}
            {filledEntries.length > 0 && (
              <div className="rounded-xl bg-white text-slate-800 p-3 space-y-1.5">
                <div className="text-xs font-extrabold text-emerald-700">
                  Ye details bhar di jayengi — check karke confirm karo:
                </div>
                {filledEntries.map(([k, v]) => (
                  <div
                    key={k}
                    className="flex justify-between gap-3 text-xs py-1 border-b border-slate-100 last:border-0"
                  >
                    <span className="text-slate-500">{fieldLabels[k] || k}</span>
                    <span className="font-bold text-right break-all">{v}</span>
                  </div>
                ))}
                <p className="text-[11px] text-slate-400">
                  Galti ho to baad me form me theek kar sakte ho.
                </p>
              </div>
            )}
            {rawText && (
              <details className="text-xs text-white/60">
                <summary className="cursor-pointer font-bold text-white/80">
                  Padhha hua text dekho
                </summary>
                <pre className="mt-2 whitespace-pre-wrap break-words bg-white/10 rounded-lg p-2 max-h-32 overflow-y-auto">
                  {rawText}
                </pre>
              </details>
            )}
            <div className="flex gap-3 pb-2">
              <button
                type="button"
                onClick={() => startCamera()}
                className="flex-1 rounded-xl border border-white/40 py-3 text-sm font-bold"
              >
                Dobara scan karo
              </button>
              <button
                type="button"
                onClick={() => captured && onScanned(docKey, captured.file, fields || {})}
                className="flex-1 rounded-xl bg-white text-slate-900 py-3 text-sm font-extrabold"
              >
                Details use karo
              </button>
            </div>
          </div>
        )}

        {phase === "error" && (
          <div className="flex flex-col items-center justify-center gap-4 px-6 py-8 text-center">
            <p className="text-sm leading-relaxed text-white/85">{error}</p>
            <div className="flex gap-3 w-full max-w-xs">
              <button
                type="button"
                onClick={() => startCamera()}
                className="flex-1 rounded-xl border border-white/40 py-3 text-sm font-bold"
              >
                Dobara try karo
              </button>
              <button
                type="button"
                onClick={() => fileRef.current && fileRef.current.click()}
                className="flex-1 rounded-xl bg-white text-slate-900 py-3 text-sm font-extrabold"
              >
                Photo upload karo
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="text-xs font-bold text-white/70 underline"
            >
              Band karo
            </button>
          </div>
        )}

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => onPickFile(e.target.files && e.target.files[0])}
        />
      </div>
    </div>
  );
}
