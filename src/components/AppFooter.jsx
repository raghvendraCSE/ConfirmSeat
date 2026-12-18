import React from 'react';

const ROUTE_LINKS = [
  { label: 'Lucknow to Ghazipur', href: '/lucknow-to-ghazipur-bus-booking' },
  { label: 'Ghazipur to Lucknow', href: '/ghazipur-to-lucknow-bus-booking' },
  { label: 'Lucknow to Ayodhya', href: '/lucknow-to-ayodhya-bus-booking' },
  { label: 'Lucknow to Varanasi', href: '/lucknow-to-varanasi-bus-booking' },
  { label: 'Lucknow to Gorakhpur', href: '/lucknow-to-gorakhpur-bus-booking' },
  { label: 'Lucknow to Azamgarh', href: '/lucknow-to-azamgarh-bus-booking' },
  { label: 'Azamgarh to Lucknow', href: '/azamgarh-to-lucknow-bus-booking' },
  { label: 'All routes', href: '/purvanchal-expressway-bus-booking' },
];

const LEGAL_LINKS = [
  { label: 'Terms of Use', doc: 'terms-use' },
  { label: 'Terms of Service', doc: 'terms-service' },
  { label: 'Privacy Policy', doc: 'privacy' },
  { label: 'Disclaimer', doc: 'disclaimer' },
];

export default function AppFooter({ onNavigate, onLegal, L = (s) => s }) {
  return (
    <footer className="relative bg-gradient-to-b from-white to-[#F4F9FF] dark:from-[#0F172A] dark:to-[#0B1220] text-slate-500 text-xs border-t border-slate-200 dark:border-slate-700">
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#008CFF] via-[#5CB3FF] to-[#F59E0B]" />
      <div className="mx-auto w-full max-w-4xl px-4 sm:px-8 py-4 sm:py-6 flex flex-col items-center text-center gap-2.5 sm:gap-3.5">
        {/* Brand + network */}
        <div className="flex flex-col items-center gap-2 sm:gap-2.5">
          <div className="flex items-center gap-2">
            <img
              src="/confirmseats-logo.svg"
              alt={L("ConfirmSeats logo")}
              className="w-6 h-6 sm:w-8 sm:h-8 rounded-lg shadow-sm"
            />
            <div className="leading-tight text-left">
              <span className="font-extrabold text-[#0F172A] text-[13px] sm:text-sm tracking-tight">
                Confirm<span className="text-[#008CFF]">Seats</span>
              </span>
              <span className="hidden sm:block text-[11px]">
                {L("Your Journey. Your Seat. Confirmed.")}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap justify-center gap-1.5">
            <span className="rounded-full bg-white border border-[#BFE0FF] dark:border-slate-600 text-[#0066CC] font-semibold px-2 py-0.5 sm:px-2.5 shadow-sm">
              <i className="fa-solid fa-route mr-1"></i>{L("Purvanchal Expressway • 8 cities")}
            </span>
            <span className="rounded-full bg-white border border-[#BFE0FF] dark:border-slate-600 text-[#0066CC] font-semibold px-2 py-0.5 sm:px-2.5 shadow-sm">
              <i className="fa-solid fa-indian-rupee-sign mr-1"></i>{L("₹20 per passenger ConfirmSeats fee")}
            </span>
            <span className="rounded-full bg-white border border-[#BFE0FF] dark:border-slate-600 text-[#0066CC] font-semibold px-2 py-0.5 sm:px-2.5 shadow-sm">
              <i className="fa-solid fa-circle-check mr-1"></i>{L("Verified operators")}
            </span>
          </div>
        </div>

        {/* Route pages: real links so search engines can crawl them */}
        <nav aria-label={L("Popular routes")} className="flex flex-wrap justify-center gap-x-3 sm:gap-x-4 gap-y-1.5 max-w-3xl">
          {ROUTE_LINKS.map((link) => (
            <a key={link.href} href={link.href} className="font-semibold hover:text-[#008CFF]">
              {L(link.label)}
            </a>
          ))}
        </nav>

        {/* Legal links + copyright */}
        <div className="flex flex-col items-center gap-2 sm:gap-2.5">
          <div className="flex flex-wrap justify-center gap-x-3 sm:gap-x-4 gap-y-1.5">
            <button
              onClick={() => onNavigate('POLICIES')}
              className="font-semibold hover:text-[#008CFF]"
            >
              {L("Safety Policy")}
            </button>
            {LEGAL_LINKS.map((link) => (
              <button
                key={link.doc}
                onClick={() => onLegal && onLegal(link.doc)}
                className="font-semibold hover:text-[#008CFF]"
              >
                {L(link.label)}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-500 text-center leading-relaxed">
            {L("Support email:")}{" "}
            <a href="mailto:support@confirmseats.in" className="font-semibold text-[#008CFF] hover:underline">
              support@confirmseats.in
            </a>
          </p>
          <p className="text-[11px] text-slate-400 text-center leading-relaxed max-w-2xl">
            © {new Date().getFullYear()} {L("ConfirmSeats • Uttar Pradesh, India")}
            <span className="hidden sm:inline">
              {' '}{L("• Booking platform connecting passengers with verified independent operators.")}
            </span>{' '}
            <button
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="block mx-auto mt-1.5 font-bold text-[#008CFF] hover:underline"
            >
              {L("Back to top")} <i className="fa-solid fa-arrow-up text-[10px]"></i>
            </button>
          </p>
        </div>
      </div>
    </footer>
  );
}
