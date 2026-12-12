import React from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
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
      </ErrorBoundary>
    </MotionConfig>
  </React.StrictMode>,
);
