import React from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import UpdateBanner from './components/UpdateBanner.jsx';
import { registerAppServiceWorker } from './lib/notifications.js';

// App-shell service worker (offline cache, public/sw.js). Registered
// once at startup; the push service worker (firebase-messaging-sw.js)
// is registered separately, only when the passenger opts into alerts.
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
      </ErrorBoundary>
    </MotionConfig>
  </React.StrictMode>,
);
