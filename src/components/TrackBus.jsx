// ConfirmSeats — Track Bus screen (Leaflet + OpenStreetMap, free, no key).
// Leaflet is lazy-loaded from the unpkg CDN the first time this screen
// opens (keeps the first paint fast); this component waits for window.L
// before creating the map. The bus position comes from
// fetchLiveBusPosition() when a real GPS feed exists, otherwise from the
// DEMO simulator in src/lib/tracking.js — the screen always says so.
import React, { useEffect, useRef, useState } from "react";
import { AUTHORIZED_STOPS } from "../data/seedData.js";
import TripStatusBanner from "./TripStatusBanner.jsx";
import DriverCarCard from "./DriverCarCard.jsx";
import {
  coordsForStop,
  routePolyline,
  fetchLiveBusPosition,
  subscribeLiveBusPosition,
  liveBusPosition,
  minutesFromLiveToStop,
  isLiveFresh,
  simulateBusPosition,
} from "../lib/tracking.js";

function stopShortName(stop) {
  return stop ? stop.name.split("(")[0].trim() : "";
}

// Inject Leaflet CSS + JS once, on demand (first Track Bus open only).
let leafletLoading = false;
function ensureLeaflet() {
  if (typeof document === "undefined" || window.L || leafletLoading) return;
  leafletLoading = true;
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
  document.head.appendChild(css);
  const js = document.createElement("script");
  js.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
  js.async = true;
  js.onerror = () => {
    leafletLoading = false; // allow a later retry
  };
  document.head.appendChild(js);
}

export default function TrackBus({ trips, preselectTrip, onBack, t, boardingStopId, L = (s) => s }) {
  const mapElRef = useRef(null);
  const mapRef = useRef(null);
  const busMarkerRef = useRef(null);
  const [selectedTrip, setSelectedTrip] = useState(preselectTrip || null);
  const [position, setPosition] = useState(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);
  const [mapRetry, setMapRetry] = useState(0);
  const [liveGps, setLiveGps] = useState(false);
  const [liveFix, setLiveFix] = useState(null);
  const [nowTick, setNowTick] = useState(Date.now());

  useEffect(() => {
    if (preselectTrip) setSelectedTrip(preselectTrip);
  }, [preselectTrip]);

  const upcomingTrips = (trips || [])
    .filter((tr) => tr.status === "SCHEDULED" || tr.status === "IN_PROGRESS")
    .filter((tr) => !tr.date || tr.date >= new Date().toISOString().slice(0, 10))
    .slice(0, 12);

  // Create the map once a trip is selected.
  useEffect(() => {
    if (!selectedTrip || !mapElRef.current) return;
    ensureLeaflet();
    setMapFailed(false);
    let cancelled = false;
    let tries = 0;
    const init = () => {
      if (cancelled) return;
      if (!window.L) {
        tries += 1;
        if (tries < 60) setTimeout(init, 200); // wait up to ~12s for CDN
        else setMapFailed(true);
        return;
      }
      const Leaflet = window.L;
      const polyline = routePolyline(
        selectedTrip.originId,
        selectedTrip.destinationId,
      );
      const map = Leaflet.map(mapElRef.current).setView(polyline[0], 8);
      Leaflet.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);
      Leaflet.polyline(polyline, { color: "#008CFF", weight: 4 }).addTo(map);
      const origin = AUTHORIZED_STOPS.find((s) => s.id === selectedTrip.originId);
      const dest = AUTHORIZED_STOPS.find((s) => s.id === selectedTrip.destinationId);
      AUTHORIZED_STOPS.filter((s) => {
        if (!origin || !dest) return false;
        return (
          s.sequence >= Math.min(origin.sequence, dest.sequence) &&
          s.sequence <= Math.max(origin.sequence, dest.sequence)
        );
      }).forEach((s) => {
        Leaflet.circleMarker(coordsForStop(s.id), {
          radius: 6,
          color: "#0F172A",
          weight: 2,
          fillColor: "#FFFFFF",
          fillOpacity: 1,
        })
          .addTo(map)
          .bindTooltip(`${s.sequence}. ${L(stopShortName(s))} (${s.km} ${L("km")})`);
      });
      const busIcon = Leaflet.divIcon({
        className: "track-bus-icon",
        html: '<div style="background:#008CFF;color:#fff;width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:3px solid #fff;box-shadow:0 4px 14px rgba(0,0,0,.35);font-size:15px;"><i class="fa-solid fa-car"></i></div>',
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      });
      busMarkerRef.current = Leaflet.marker(polyline[0], { icon: busIcon }).addTo(map);
      map.fitBounds(Leaflet.latLngBounds(polyline).pad(0.15));
      mapRef.current = map;
      setMapReady(true);
    };
    init();
    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        busMarkerRef.current = null;
        setMapReady(false);
      }
    };
  }, [selectedTrip, mapRetry]);

  // Live GPS (Phase 5): subscribe to the operator's shared position for
  // this trip. A fresh fix (< 90s) drives the map + ETA; anything else
  // (no doc, stopped, stale, denied) falls back to the demo simulator
  // and the screen keeps its "DEMO — live GPS pending" label. The 15s
  // tick re-checks freshness even when no new fix arrives (e.g. the
  // operator's phone died mid-trip) so a frozen pin never looks live.
  useEffect(() => {
    if (!selectedTrip) return undefined;
    setLiveFix(null);
    const unsubscribe = subscribeLiveBusPosition(selectedTrip.id, (fix) => {
      setLiveFix(fix);
    });
    return () => {
      unsubscribe();
    };
  }, [selectedTrip]);

  useEffect(() => {
    if (!selectedTrip) return undefined;
    const id = setInterval(() => setNowTick(Date.now()), 15000);
    return () => clearInterval(id);
  }, [selectedTrip]);

  // Derive the shown position: live fix when fresh, else the simulator.
  useEffect(() => {
    if (!selectedTrip) return undefined;
    const now = new Date(nowTick);
    if (liveFix && isLiveFresh(liveFix, now.getTime())) {
      const livePos = liveBusPosition(selectedTrip, liveFix, now);
      if (livePos) {
        setLiveGps(true);
        setPosition(livePos);
        return undefined;
      }
    }
    // One-shot fallback for the very first paint (before the subscription
    // delivers): a fix already in Firestore shows as live immediately.
    // The subscription normally delivers first; this only covers a race.
    let cancelled = false;
    fetchLiveBusPosition(selectedTrip.id)
      .then((fix) => {
        if (cancelled) return;
        if (fix && isLiveFresh(fix)) {
          const livePos = liveBusPosition(selectedTrip, fix, new Date());
          if (livePos) {
            setLiveGps(true);
            setPosition(livePos);
            return;
          }
        }
        setLiveGps(false);
        setPosition(simulateBusPosition(selectedTrip));
      })
      .catch(() => {
        if (cancelled) return;
        setLiveGps(false);
        setPosition(simulateBusPosition(selectedTrip));
      });
    return () => {
      cancelled = true;
    };
  }, [selectedTrip, liveFix, nowTick]);

  // Move the marker when the position changes.
  useEffect(() => {
    if (position && busMarkerRef.current) {
      busMarkerRef.current.setLatLng([position.lat, position.lng]);
    }
  }, [position]);

  const origin = selectedTrip
    ? AUTHORIZED_STOPS.find((s) => s.id === selectedTrip.originId)
    : null;
  const dest = selectedTrip
    ? AUTHORIZED_STOPS.find((s) => s.id === selectedTrip.destinationId)
    : null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="text-xs font-bold text-slate-600 hover:text-brand-navy flex items-center"
        >
          <i className="fa-solid fa-chevron-left mr-1"></i>
          {L("Back")}
        </button>
        <span
          className={`text-xs font-bold px-2.5 py-1 rounded-full border ${liveGps
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : "bg-amber-50 text-amber-800 border-amber-200"}`}
        >
          <i
            className={`fa-solid mr-1 ${liveGps ? "fa-satellite-dish" : "fa-flask"}`}
          ></i>
          {liveGps ? L("LIVE GPS") : L("DEMO — live GPS pending")}
        </span>
      </div>

      <div>
        <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] flex items-center gap-2">
          <i className="fa-solid fa-location-dot text-[#008CFF]"></i>
          {t ? t("track.title") : L("Track Your Bus or Car — Live")}
        </h2>
        <p className="text-xs text-slate-500 mt-1 max-w-2xl">
          {t ? t("track.demo") : ""}
        </p>
      </div>

      {!selectedTrip ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-6">
          <h3 className="font-bold text-brand-navy mb-3">
            {t ? t("track.pickTrip") : L("Choose a trip to track")}
          </h3>
          {upcomingTrips.length === 0 ? (
            <p className="text-sm text-slate-500">
              {t ? t("track.noTrips") : L("No scheduled trips to track right now.")}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {upcomingTrips.map((tr) => (
                <button
                  key={tr.id}
                  onClick={() => setSelectedTrip(tr)}
                  className="text-left bg-slate-50 hover:bg-[#EAF4FF] border border-slate-200 hover:border-[#008CFF] rounded-xl p-4 transition-colors"
                >
                  <div className="font-bold text-sm text-[#0F172A]">
                    {tr.operatorName} ({tr.regNo})
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {stopShortName(AUTHORIZED_STOPS.find((s) => s.id === tr.originId))}{" "}
                    →{" "}
                    {stopShortName(AUTHORIZED_STOPS.find((s) => s.id === tr.destinationId))}
                  </div>
                  <div className="text-xs font-semibold text-[#008CFF] mt-1">
                    {tr.date} • {tr.departureTime} → {tr.estimatedArrivalTime}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-extrabold text-[#0F172A]">
                  {selectedTrip.operatorName} ({selectedTrip.regNo})
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {stopShortName(origin)} → {stopShortName(dest)} •{" "}
                  {selectedTrip.date} • {selectedTrip.departureTime} →{" "}
                  {selectedTrip.estimatedArrivalTime}
                </div>
              </div>
              <button
                onClick={() => setSelectedTrip(null)}
                className="text-xs font-bold text-[#008CFF] border border-[#008CFF]/40 rounded-lg px-3 py-2 hover:bg-[#EAF4FF]"
              >
                {t ? t("track.pickTrip") : L("Choose a trip to track")}
              </button>
            </div>

            {position && (
              <div className="mt-4">
                <div className="flex justify-between text-xs font-bold text-slate-600 mb-1.5">
                  <span>
                    {selectedTrip.departureTime} {t ? t("track.departed") : L("Departed")}
                  </span>
                  <span className="text-[#008CFF]">
                    {Math.round(position.progress * 100)}% •{" "}
                    {t ? t("track.progress") : L("Journey progress")}
                  </span>
                  <span>
                    {selectedTrip.estimatedArrivalTime}{" "}
                    {t ? t("track.arrival") : L("Arrival")}
                  </span>
                </div>
                <div className="w-full bg-slate-200 h-2.5 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#008CFF] rounded-full transition-all duration-1000"
                    style={{ width: `${Math.round(position.progress * 100)}%` }}
                  />
                </div>
                <div className="flex flex-wrap gap-x-6 gap-y-1 mt-3 text-sm">
                  <span className="text-slate-600">
                    <strong className="text-[#0F172A]">
                      {t ? t("track.nextStop") : L("Next stop:")}
                    </strong>{" "}
                    {position.status === "ARRIVED"
                      ? t
                        ? t("track.arrived")
                        : L("Arrived at destination")
                      : stopShortName(position.nextStop)}
                  </span>
                  <span className="text-slate-600">
                    <strong className="text-[#0F172A]">
                      {t ? t("track.eta") : "ETA:"}
                    </strong>{" "}
                    {position.status === "ARRIVED"
                      ? "—"
                      : position.status === "NOT_STARTED"
                        ? t
                          ? t("track.notStarted")
                          : L("Bus has not departed yet")
                        : L("{0} min", position.etaMinutes)}
                  </span>
                  {liveGps && position.speedKmph != null && (
                    <span className="text-slate-600">
                      <strong className="text-[#0F172A]">{L("Speed:")}</strong>{" "}
                      {Math.round(position.speedKmph)} {L("km/h")}
                    </span>
                  )}
                  {liveGps &&
                    boardingStopId &&
                    (() => {
                      const mins = minutesFromLiveToStop(
                        selectedTrip,
                        liveFix,
                        boardingStopId,
                        new Date(nowTick),
                      );
                      if (mins == null) return null;
                      const stop = AUTHORIZED_STOPS.find(
                        (s) => s.id === boardingStopId,
                      );
                      return (
                        <span className="text-emerald-700 font-semibold">
                          {L("Bus ~")}{mins} {L("min from your boarding stop")}
                          {stop ? ` (${stopShortName(stop)})` : ""}
                        </span>
                      );
                    })()}
                </div>
              </div>
            )}
          </div>

          {/* Trip-status banner + driver & car card (13 Dec 2026): the
              family share link opens this view, so delay / cancel /
              driver info must show here too — no booking needed. */}
          <TripStatusBanner
            trip={selectedTrip}
            t={t || ((key) => key)}
          />
          {selectedTrip.status !== "CANCELLED" && (
            <DriverCarCard
              trip={selectedTrip}
              t={t || ((key) => key)}
            />
          )}

          <div
            ref={mapElRef}
            className="track-map w-full rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
            style={{ background: "#EAF4FF", zIndex: 0 }}
          />
          {/* Scroll hint (13 Dec 2026): the map captures touch, so a
              finger on the map cannot scroll the page — the shorter map
              leaves room to grab, and this line tells the user how. */}
          <p className="text-xs text-slate-400 text-center">
            {t ? t("track.mapScrollHint") : L("Tip: swipe outside the map to scroll this page.")}
          </p>
          {!mapReady && !mapFailed && (
            <p className="text-xs text-slate-400 text-center -mt-2">
              {t ? t("track.mapLoading") : L("Loading map…")}
            </p>
          )}
          {mapFailed && (
            <div className="text-center -mt-2 space-y-2">
              <p className="text-xs text-rose-600 font-semibold">
                {t
                  ? t("track.mapFailed")
                  : L("Map could not load. Check your connection and try again.")}
              </p>
              <button
                onClick={() => {
                  setMapFailed(false);
                  setMapRetry((r) => r + 1);
                }}
                className="text-xs font-bold text-white bg-[#008CFF] hover:bg-[#0072E6] px-4 py-2 rounded-lg"
              >
                {t ? t("track.mapRetry") : L("Retry map")}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
