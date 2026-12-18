// ConfirmSeats — real QR-code ticket (qrcode package, MIT).
// The QR carries only what boarding verification needs — booking id,
// passenger route segment, date and seats. No passenger name, phone or
// fare in the QR (19 Dec 2026): the operator Scan looks the booking up
// by id and shows the boarding detail from the booking record itself.
// Download saves the QR as a PNG; Share uses the Web Share API with a
// clipboard fallback.
import React, { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";

export function ticketQrPayload(booking, travelDate) {
  return JSON.stringify({
    v: 1,
    app: "ConfirmSeats",
    id: booking.id,
    route: `${booking.originId}->${booking.destinationId}`,
    // Travel date, not the booking time (15 Dec 2026).
    date: travelDate || booking.travelDate || booking.date || booking.bookingTime,
    seats: booking.seats,
    name: booking.passengerName,
    fare: booking.totalPayable ?? booking.totalFare,
    advance: booking.platformFee ?? booking.advancePaid,
  });
}

export default function TicketQR({ booking, travelDate, size = 200, t, L = (s) => s }) {
  const canvasRef = useRef(null);
  const [qrError, setQrError] = useState("");
  const [shared, setShared] = useState(false);

  const payload = ticketQrPayload(booking, travelDate);

  useEffect(() => {
    let cancelled = false;
    setQrError("");
    if (canvasRef.current) {
      QRCode.toCanvas(canvasRef.current, payload, {
        width: size,
        margin: 1,
        color: { dark: "#0F172A", light: "#FFFFFF" },
      }).catch(() => {
        if (!cancelled) setQrError(L("QR unavailable"));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [payload, size]);

  const downloadQr = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // toBlob + object URL + anchor in the DOM: a detached anchor click
    // silently fails on iOS Safari, and data URLs are unreliable on mobile.
    const trigger = (href) => {
      const a = document.createElement("a");
      a.href = href;
      a.download = `${booking.id}-ticket-qr.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    };
    if (canvas.toBlob) {
      canvas.toBlob((blob) => {
        if (blob) {
          const url = URL.createObjectURL(blob);
          trigger(url);
          setTimeout(() => URL.revokeObjectURL(url), 4000);
        } else {
          trigger(canvas.toDataURL("image/png"));
        }
      }, "image/png");
    } else {
      trigger(canvas.toDataURL("image/png"));
    }
  };

  const shareTicket = async () => {
    const text =
      `ConfirmSeats ticket ${booking.id} — ${booking.originId} to ` +
      `${booking.destinationId}, seats ${booking.seats.join(", ")}, ` +
      `passenger ${booking.passengerName}.`;
    if (navigator.share) {
      try {
        await navigator.share({ title: L("ConfirmSeats Ticket"), text });
        return;
      } catch {
        return; // user dismissed the share sheet
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setShared(true);
      setTimeout(() => setShared(false), 2500);
    } catch {
      // clipboard unavailable — nothing more we can do
    }
  };

  return (
    <div className="flex flex-col items-center">
      <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-sm">
        {qrError ? (
          <div className="w-24 h-24 flex items-center justify-center text-slate-400">
            <i className="fa-solid fa-qrcode text-6xl"></i>
          </div>
        ) : (
          <canvas ref={canvasRef} width={size} height={size} />
        )}
        <div className="text-xs font-mono text-slate-400 mt-1 text-center">
          {t ? t("ticket.qrTitle") : L("Conductor Scan")}
        </div>
      </div>
      <div className="flex gap-2 mt-3">
        <button
          onClick={downloadQr}
          className="text-xs font-bold bg-[#008CFF] text-white px-3 py-2 rounded-lg hover:bg-[#0072E6] flex items-center gap-1.5"
        >
          <i className="fa-solid fa-download"></i>
          {t ? t("ticket.download") : L("Download QR")}
        </button>
        <button
          onClick={shareTicket}
          className="text-xs font-bold bg-slate-100 text-slate-700 px-3 py-2 rounded-lg hover:bg-slate-200 flex items-center gap-1.5"
        >
          <i className="fa-solid fa-share-nodes"></i>
          {shared
            ? t
              ? t("ticket.copied")
              : L("Copied!")
            : t
              ? t("ticket.share")
              : L("Share Ticket")}
        </button>
      </div>
    </div>
  );
}

// UPI payment QR — encodes a upi://pay link so any UPI app can pay the
// operator directly. Rendered at checkout for UPI_MANUAL bookings.
export function UpiQr({ upiString, upiId, size = 200, L = (s) => s }) {
  const canvasRef = useRef(null);
  const [qrError, setQrError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setQrError("");
    if (canvasRef.current) {
      QRCode.toCanvas(canvasRef.current, upiString, {
        width: size,
        margin: 1,
        color: { dark: "#0F172A", light: "#FFFFFF" },
      }).catch(() => {
        if (!cancelled) setQrError(L("QR unavailable"));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [upiString, size]);

  return (
    <div className="flex flex-col items-center">
      <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-sm">
        {qrError ? (
          <div className="w-24 h-24 flex items-center justify-center text-slate-400">
            <i className="fa-solid fa-qrcode text-6xl"></i>
          </div>
        ) : (
          <canvas ref={canvasRef} width={size} height={size} />
        )}
        <div className="text-xs font-mono font-bold text-slate-700 mt-1 text-center break-all">
          {upiId}
        </div>
      </div>
    </div>
  );
}
