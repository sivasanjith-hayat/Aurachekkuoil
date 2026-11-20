import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  const triggerQuotaBanner = () => {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  };

  (window as Window & { gm_authFailure?: () => void }).gm_authFailure = () => {
    triggerQuotaBanner();
  };

  const origError = console.error;
  console.error = (...args: unknown[]) => {
    const joined = args.map((a) => String(a ?? '')).join(' ');
    if (
      joined.includes('OverQuotaMapError') ||
      joined.includes('QuotaExceededError') ||
      joined.includes('RESOURCE_EXHAUSTED')
    ) {
      triggerQuotaBanner();
    }
    origError.apply(console, args);
  };

  // Unregister any stale Service Workers / workbox-precache so mobile browsers immediately receive latest UI & retail rates
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      for (const reg of registrations) {
        reg.unregister().catch(() => {});
      }
    }).catch(() => {});
  }
  if ('caches' in window) {
    caches.keys().then((keys) => {
      for (const key of keys) {
        if (key.includes('workbox') || key.includes('aura')) {
          caches.delete(key).catch(() => {});
        }
      }
    }).catch(() => {});
  }
}

createRoot(document.getElementById('root')!).render(<App />);

