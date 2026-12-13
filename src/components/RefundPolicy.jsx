// ConfirmSeats — Refund & Cancellation Policy page (Phase 4, Dec 2026).
//
// Standalone view content. The core rules below reuse the EXACT wording
// already published in src/components/LegalDocs.jsx (Terms of Use,
// "Cancellation and refunds" + related sections) so the two pages cannot
// drift apart. Open policy points (e.g. processing fee per booking vs per
// seat) are tracked internally with Raghvendra — this page shows only the
// published rules, never internal draft notes.
//
// Props: onBack? — optional back button handler (parent decides where it goes).

const CORE_CANCELLATION_TEXT =
  "If you cancel more than 2 hours before the scheduled departure from your boarding stop, your ₹20 advance is refunded minus a ₹10 processing fee. If you cancel within 2 hours of departure, or do not show up, the advance is non-refundable. If the operator cancels the trip or the vehicle breaks down, your advance is refunded 100%. Refunds go to your original payment method within 7 working days; bank processing time may vary.";

export default function RefundPolicy({ onBack, L = (s) => s }) {
  return (
    <div className="space-y-6 text-sm text-slate-700">
      <div>
        <h1 className="text-2xl font-extrabold text-brand-navy">
          {L("Refund & Cancellation Policy")}
        </h1>
        <p className="text-slate-500 mt-1">
          {L("Last updated 12 Dec 2026. This page states the same rules as the “Cancellation and refunds” section of the Terms of Use.")}
        </p>
      </div>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold text-slate-900">
          {L("1. Cancelling your booking")}
        </h2>
        <p>{L(CORE_CANCELLATION_TEXT)}</p>
        <p>
          {L("You can cancel from My Bookings. The seats are released immediately so other passengers can book them. The 2-hour window is counted from the scheduled departure at")} <em>{L("your")}</em> {L("boarding stop, not from the trip's first departure.")}
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold text-slate-900">
          {L("2. How the refund reaches you")}
        </h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>{L("Cash at boarding:")}</strong> {L("you paid nothing in advance, so there is nothing to refund (₹0).")}
          </li>
          <li>
            <strong>{L("Direct UPI (manual):")}</strong> {L("the operator returns your advance directly via UPI. The app records the refund amount on the cancelled booking.")}
          </li>
          <li>
            <strong>{L("Online payment (Razorpay):")}</strong> {L("the refund goes to your original payment method within 7 working days.")}
            <span className="block rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs p-3 mt-1">
              {L("Current status (not a policy change): real money refunds need the Phase 1 server payment flow, which is built but not yet deployed. Until it is live, an online refund is recorded on the booking and support follows up with you — the money does not move automatically yet.")}
            </span>
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold text-slate-900">
          {L("3. Operator cancels, or the vehicle breaks down")}
        </h2>
        <p>
          {L("If the operator cancels the trip or the vehicle breaks down, your advance is refunded 100%. You will be notified in the app.")}
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold text-slate-900">
          {L("4. Rescheduling")}
        </h2>
        <p>
          {L("Rescheduling cancels your old booking under the rules in section 1 and books the same route on another trip. The advance stays ₹20 per seat. If the new trip costs more, you pay the difference at boarding (cash) or in checkout (online); if it costs less, your balance due is reduced by the difference.")}
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold text-slate-900">
          {L("5. No-show")}
        </h2>
        <p>
          {L("If you do not board, the advance is forfeited. Repeated no-shows may lead to suspension of your account.")}
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold text-slate-900">
          {L("6. Need help with a refund?")}
        </h2>
        <p>
          {L("Raise a support ticket from Help & Support with your booking ID (for example, CS-123456). Mention the payment mode and the date you cancelled — support can see the recorded refund amount on the booking.")}
        </p>
      </section>

      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="rounded-xl border border-slate-300 text-slate-700 font-extrabold px-4 py-2.5 text-sm"
        >
          {L("Back")}
        </button>
      )}
    </div>
  );
}
