import { useEffect, useState } from 'react';
import { STRINGS } from '../lib/i18n.js';

// Update banner (13 Dec 2026, phone LOW fixes): when a new deploy goes
// live while the app is already open, the old bundle hashes are gone,
// so things like PDF download can fail until the page reloads. This
// watches the app-shell service worker and shows a small non-blocking
// banner with a Reload button when a newer version is waiting.
// Standalone on purpose: it reads the language from localStorage
// directly, so src/App.jsx (10,000+ lines) needs no change at all.
function t(key) {
  const lang =
    (typeof localStorage !== 'undefined' &&
      localStorage.getItem('confirmseat_language')) ||
    'EN';
  return STRINGS[lang.toLowerCase()]?.[key] ?? STRINGS.en[key] ?? key;
}

export default function UpdateBanner() {
  const [available, setAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return undefined;
    }
    let alive = true;
    let regRef = null;

    const watchWorker = (worker) => {
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        // A new worker finished installing while an old one still
        // controls the page: a newer deploy is live.
        if (
          worker.state === 'installed' &&
          navigator.serviceWorker.controller &&
          alive
        ) {
          setAvailable(true);
        }
      });
    };

    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (!reg || !alive) return;
        regRef = reg;
        // Already waiting from an earlier check: show at once.
        if (reg.waiting && navigator.serviceWorker.controller) {
          setAvailable(true);
        }
        reg.addEventListener('updatefound', () => watchWorker(reg.installing));
        // Check now; the worker also checks on every navigation.
        reg.update().catch(() => {});
      })
      .catch(() => {});

    const onVisible = () => {
      if (document.visibilityState === 'visible' && regRef) {
        regRef.update().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  if (!available || dismissed) return null;

  return (
    <div
      role="status"
      className="fixed left-3 right-3 bottom-20 z-50 mx-auto max-w-md rounded-2xl bg-[#0F172A] text-white shadow-2xl px-4 py-3 flex items-center gap-3"
    >
      <i className="fa-solid fa-rotate text-[#F59E0B] text-lg shrink-0"></i>
      <p className="flex-1 text-sm font-semibold leading-snug">
        {t('update.title')}
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="shrink-0 bg-[#F59E0B] hover:bg-[#D97706] text-[#0F172A] text-sm font-extrabold px-4 py-2 rounded-xl"
      >
        {t('update.reload')}
      </button>
      <button
        type="button"
        aria-label={t('update.dismiss')}
        onClick={() => setDismissed(true)}
        className="shrink-0 text-slate-300 hover:text-white text-lg leading-none px-1"
      >
        <i className="fa-solid fa-xmark"></i>
      </button>
    </div>
  );
}
