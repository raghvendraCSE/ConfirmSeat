// ConfirmSeats — driver & car card (13 Dec 2026).
//
// Shows the passenger who is driving and which car to look for: driver
// name + call button, number plate, model, category and colour (when the
// operator filled it in). Data comes from the trip doc — the operator
// assigns the driver from the dashboard, and the plate/model are
// snapshotted from the approved vehicle when the trip is published.
//
// Props: { trip, vehicle, t }. `vehicle` is optional — when passed
// (My Bookings has the vehicles list), its category/colour fill in
// details the trip snapshot does not carry. Renders nothing when the
// trip carries no driver or vehicle details yet.
import React, { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../lib/firebase.js";

export default function DriverCarCard({ trip, vehicle, t, onMessage, L = (s) => s }) {
  // Driver phone lives in tripDriverContacts/{tripId} (signed-in get
  // only), not on the public trip doc (15 Dec 2026). Old trips may
  // still carry it inline — that value wins when present.
  const [contactPhone, setContactPhone] = useState("");
  useEffect(() => {
    let active = true;
    if (!trip?.id || trip.driverPhone) return undefined;
    getDoc(doc(db, "tripDriverContacts", String(trip.id)))
      .then((snap) => {
        if (active && snap.exists()) setContactPhone(snap.data().driverPhone || "");
      })
      .catch(() => {});
    return () => { active = false; };
  }, [trip?.id, trip?.driverPhone]);
  if (!trip) return null;
  const driverPhone = trip.driverPhone || contactPhone;
  const hasDriver = Boolean(trip.driverName);
  const hasVehicle = Boolean(trip.vehicleModel || trip.regNo);
  if (!hasDriver && !hasVehicle) return null;

  const colour = trip.vehicleColour || vehicle?.colour || "";
  const category = trip.vehicleCategory || vehicle?.category || "";

  const initial = String(trip.driverName || "?")
    .trim()
    .charAt(0)
    .toUpperCase();

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs space-y-3">
      <div className="font-extrabold text-sm text-brand-navy flex items-center gap-2">
        <i className="fa-solid fa-car-side text-brand-teal"></i>
        <span>{t("driverCard.title")}</span>
      </div>

      {hasDriver && (
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {trip.driverPhotoUrl ? (
              <img
                src={trip.driverPhotoUrl}
                alt={trip.driverName}
                className="w-9 h-9 shrink-0 rounded-full object-cover border border-slate-200"
              />
            ) : (
              <span className="w-9 h-9 shrink-0 rounded-full bg-[#0F172A] text-white font-extrabold flex items-center justify-center text-sm">
                {initial}
              </span>
            )}
            <div className="min-w-0">
              <div className="font-bold text-slate-900 text-sm truncate">
                {trip.driverName}
              </div>
              <div className="text-slate-500">
                {t("driverCard.driverLabel")}
              </div>
            </div>
          </div>
          {onMessage && (
            <button
              type="button"
              onClick={onMessage}
              className="shrink-0 rounded-xl bg-[#008CFF] hover:bg-[#0070D1] text-white font-bold px-3 py-2 flex items-center gap-2"
            >
              <i className="fa-solid fa-message"></i>
              <span>{L("Chat")}</span>
            </button>
          )}
          {driverPhone && (
            <a
              href={`tel:${String(driverPhone).replace(/[^+0-9]/g, "")}`}
              className="shrink-0 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-2 flex items-center gap-2"
            >
              <i className="fa-solid fa-phone"></i>
              <span>{t("driverCard.call")}</span>
            </a>
          )}
        </div>
      )}

      {hasVehicle && (
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-slate-100 pt-3">
          {trip.regNo && (
            <div>
              <div className="text-slate-400">{t("driverCard.plate")}</div>
              <div className="font-mono font-extrabold text-slate-900 text-sm">
                {trip.regNo}
              </div>
            </div>
          )}
          {trip.vehicleModel && (
            <div>
              <div className="text-slate-400">{t("driverCard.model")}</div>
              <div className="font-bold text-slate-900">{trip.vehicleModel}</div>
            </div>
          )}
          {colour && (
            <div>
              <div className="text-slate-400">{t("driverCard.colour")}</div>
              <div className="font-bold text-slate-900">{colour}</div>
            </div>
          )}
          {category && (
            <div>
              <div className="text-slate-400">{t("driverCard.category")}</div>
              <div className="font-bold text-slate-900">{category}</div>
            </div>
          )}
        </div>
      )}

      {trip.regNo && (
        <p className="text-slate-500 flex items-start gap-1.5">
          <i className="fa-solid fa-circle-info text-slate-400 mt-0.5"></i>
          <span>{t("driverCard.matchPlate")}</span>
        </p>
      )}
    </div>
  );
}
