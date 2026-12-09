import React from 'react';

export default function AppFooter({ onNavigate }) {
  return (
          <footer className="bg-white text-slate-500 text-xs py-8 border-t border-slate-200">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row justify-between items-center gap-4">
              <div className="flex items-center space-x-2">
                <span className="font-extrabold text-[#0F172A] text-base">Confirm Seat</span>
                <span>— Your Journey. Your Seat. Confirmed.</span>
              </div>
              <div className="text-[11px] text-slate-500 text-center">
                Purvanchal Expressway Passenger Transit Network • Uttar Pradesh • India
              </div>
              <div className="flex space-x-4">
                <button onClick={() => onNavigate('POLICIES')} className="hover:text-[#008CFF]">Safety Policy</button>
              </div>
            </div>
          </footer>
  );
}
