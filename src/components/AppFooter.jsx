import React from 'react';

export default function AppFooter({ onNavigate, onLegal }) {
  return (
          <footer className="bg-white text-slate-500 text-xs py-8 border-t border-slate-200">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row justify-between items-center gap-4">
              <div className="flex items-center space-x-2">
                <span className="font-extrabold text-[#0F172A] text-base">Confirm Seats</span>
                <span>— Your Journey. Your Seat. Confirmed.</span>
              </div>
              <div className="text-xs text-slate-500 text-center">
                Purvanchal Expressway Passenger Transit Network • Uttar Pradesh • India
              </div>
              <div className="flex flex-wrap justify-center gap-x-4 gap-y-1">
                <button onClick={() => onNavigate('POLICIES')} className="hover:text-[#008CFF]">Safety Policy</button>
                <button onClick={() => onLegal && onLegal('terms-use')} className="hover:text-[#008CFF]">Terms of Use</button>
                <button onClick={() => onLegal && onLegal('terms-service')} className="hover:text-[#008CFF]">Terms of Service</button>
                <button onClick={() => onLegal && onLegal('privacy')} className="hover:text-[#008CFF]">Privacy Policy</button>
                <button onClick={() => onLegal && onLegal('disclaimer')} className="hover:text-[#008CFF]">Disclaimer</button>
              </div>
            </div>
          </footer>
  );
}
