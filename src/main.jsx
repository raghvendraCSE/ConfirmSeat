import React from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import UpdateBanner from './components/UpdateBanner.jsx';
import InstallAppBanner from './components/InstallAppBanner.jsx';
import { registerAppServiceWorker } from './lib/notifications.js';

// The single service worker (offline cache + background push,
// public/sw.js, scope /). Registered once at startup; enabling trip
// alerts later reuses this same registration, so the cache worker is
// never evicted by a second worker.
registerAppServiceWorker();

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <App />
        {/* New-version banner: tells an already-open app to reload
            after a deploy, so stale-bundle actions (e.g. PDF) do not
            fail silently. Standalone — needs nothing from App. */}
        <UpdateBanner />
        {/* Install-app banner: Android install prompt / iPhone
            Add-to-Home-Screen steps. Standalone, dismissible. */}
        <InstallAppBanner />
      </ErrorBoundary>
    </MotionConfig>
  </React.StrictMode>,
);
