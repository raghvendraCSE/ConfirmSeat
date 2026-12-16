import React from "react";
import { translateText } from "../lib/i18n.js";

// Standalone like UpdateBanner: reads the saved language directly,
// since this boundary wraps the whole app (no props from App).
function L(text, ...vars) {
  const lang =
    (typeof localStorage !== "undefined" &&
      localStorage.getItem("confirmseat_language")) ||
    "EN";
  return translateText(lang, text, vars);
}

// Error boundary (12 Dec 2026): the app previously had NO error boundary,
// so a single bad Firestore record (e.g. a booking without a seats array)
// crashing one view unmounted the whole React tree into a blank white
// screen — seen after Operator login. This boundary catches render errors,
// shows a recovery screen instead of white, and logs the error to the
// console so the cause can be diagnosed.
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error("ConfirmSeats render error:", error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    // Compact mode (admin batch 3): one bad record card shows a small
    // placeholder instead of taking the whole dashboard down with it.
    if (this.props.compact) {
      return (
        <div className="border border-amber-200 bg-amber-50 rounded-xl p-4 text-xs text-amber-800">
          <p className="font-bold">{L("This record could not be shown.")}</p>
          <p className="mt-1">
            {L("One record has incomplete details. The rest of the dashboard is working.")}
          </p>
          {this.props.label ? (
            <p className="mt-1 font-mono break-all">{this.props.label}</p>
          ) : null}
        </div>
      );
    }
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F8FB] p-6">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 max-w-md w-full text-center space-y-3">
          <div className="text-lg font-extrabold text-[#0B2A4A]">
            Confirm Seats
          </div>
          <p className="font-bold text-slate-800">
            {L("Something went wrong while opening this page.")}
          </p>
          <p className="text-sm text-slate-500">
            {L("Your booking and account are safe. Please reload the page to continue.")}
          </p>
          {this.state.error ? (
            <p className="text-xs text-slate-400 break-words">
              {L(String(this.state.error.message || this.state.error))}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="bg-[#008CFF] hover:bg-[#0066CC] text-white font-bold text-sm px-5 py-3 rounded-xl shadow-md w-full"
          >
            {L("Reload page")}
          </button>
        </div>
      </div>
    );
  }
}
