import { useEffect, useState } from 'react';
import { STRINGS } from '../lib/i18n.js';

// Install-app banner: ConfirmSeats is a PWA, so the "app" is the
// website installed to the Home Screen — no Play Store needed.
// Android/Chrome fires `beforeinstallprompt` when the site is
// installable; we capture it and show our own clear Install button
// instead of relying on the browser's easy-to-miss mini-infobar.
// iPhone Safari never fires that event, so iOS visitors get the
// Share -> "Add to Home Screen" steps instead.
// Standalone like UpdateBanner: reads language from localStorage,
// so src/App.jsx needs no change. Dismissal is remembered for
// 14 days; already-installed (standalone) visitors never see it.

const DISMISS_KEY = 'confirmseat_install_dismissed_at';
const DISMISS_DAYS = 14;

function t(key) {
  const lang =
    (typeof localStorage !== 'undefined' &&
      localStorage.getItem('confirmseat_language')) ||
    'EN';
  return STRINGS[lang.toLowerCase()]?.[key] ?? STRINGS.en[key] ?? key;
}

function isStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function isIosSafari() {
  const ua = window.navigator.userAgent || '';
  const isIos =
    /iphone|ipad|ipod/i.test(ua) ||
    // iPadOS 13+ reports as Macintosh but has touch points.
    (/macintosh/i.test(ua) && window.navigator.maxTouchPoints > 1);
  // In-app browsers (WhatsApp/Instagram) cannot install at all.
  const inApp = /FBAN|FBAV|Instagram|WhatsApp|Line\//i.test(ua);
  return isIos && !inApp;
}

function recentlyDismissed() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return at > 0 && Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

export default function InstallAppBanner() {
  const [promptEvent, setPromptEvent] = useState(null);
  const [showIosSteps, setShowIosSteps] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || isStandalone() || recentlyDismissed()) {
      return undefined;
    }
    const onPrompt = (event) => {
      event.preventDefault();
      setPromptEvent(event);
    };
    const onInstalled = () => {
      setPromptEvent(null);
      setShowIosSteps(false);
      setDismissed(true);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    // iOS has no install event: show steps after a short delay so
    // the splash/first paint is never covered.
    let timer = null;
    if (isIosSafari()) {
      timer = window.setTimeout(() => setShowIosSteps(true), 4000);
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  if (dismissed || (!promptEvent && !showIosSteps)) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // storage unavailable — banner just returns next visit
    }
    setDismissed(true);
  };

  const install = async () => {
    if (!promptEvent) return;
    promptEvent.prompt();
    const choice = await promptEvent.userChoice.catch(() => null);
    setPromptEvent(null);
    if (choice?.outcome !== 'accepted') dismiss();
  };

  return (
    <div
      role="status"
      className="fixed left-3 right-3 bottom-36 z-40 mx-auto max-w-md rounded-2xl bg-[#0F172A] text-white shadow-2xl px-4 py-3 sm:left-6 sm:right-auto sm:bottom-6 sm:w-96"
    >
      <div className="flex items-start gap-3">
        <img
          src="/icons/icon-192.png?v=2"
          alt=""
          className="h-11 w-11 rounded-xl shrink-0"
        />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold leading-snug">{t('install.title')}</p>
          <p className="mt-0.5 text-xs leading-snug text-slate-300">
            {promptEvent ? t('install.note') : t('install.iosNote')}
          </p>
          {promptEvent ? (
            <button
              type="button"
              onClick={install}
              className="mt-2.5 rounded-full bg-[#008CFF] px-4 py-1.5 text-sm font-bold text-white hover:bg-[#0077D9] focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <i className="fa-solid fa-download mr-1.5" aria-hidden="true"></i>
              {t('install.button')}
            </button>
          ) : (
            <ol className="mt-2 space-y-0.5 text-xs leading-snug text-slate-200">
              <li>1. {t('alerts.iosInstallStep1')}</li>
              <li>2. {t('alerts.iosInstallStep2')}</li>
            </ol>
          )}
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label={t('install.dismiss')}
          className="shrink-0 rounded-full p-1 text-slate-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <i className="fa-solid fa-xmark" aria-hidden="true"></i>
        </button>
      </div>
    </div>
  );
}
