import React from 'react';

export default function AppFooter({ onNavigate }) {
  return (
          <footer className="bg-brand-navy text-slate-400 text-xs py-8 border-t border-brand-slate">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row justify-between items-center gap-4">
              <div className="flex items-center space-x-2">
                <span className="font-extrabold text-white text-base">Confirm Seat</span>
                <span>— Your Journey. Your Seat. Confirmed.</span>
              </div>
              <div className="text-[11px] text-slate-500 text-center">
                Purvanchal Expressway Passenger Transit Network • Uttar Pradesh • India
              </div>
              <div className="flex flex-wrap justify-center gap-x-4 gap-y-2">
                <button onClick={() => onNavigate('TERMS_OF_USE')} className="hover:text-white">Terms of Use</button>
                <button onClick={() => onNavigate('TERMS_OF_SERVICE')} className="hover:text-white">Terms of Service</button>
                <button onClick={() => onNavigate('PRIVACY_POLICY')} className="hover:text-white">Privacy Policy</button>
                <button onClick={() => onNavigate('DISCLAIMER')} className="hover:text-white">Disclaimer</button>
                <button onClick={() => onNavigate('POLICIES')} className="hover:text-white">Safety Policy</button>
                <button onClick={() => onNavigate('TESTS')} className="hover:text-white">Self-tests</button>
              </div>
            </div>
          </footer>
  );
}
