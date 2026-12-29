import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {I18nProvider} from './i18n/I18nContext';
import './index.css';
import {isTauriRuntime} from './utils/tauriBridge';

// Pastikan aplikasi desktop Tauri (.exe/.msi) tidak pernah memakai cache Service Worker lama
// yang tertinggal di folder WebView2 (%LOCALAPPDATA%\com.beamngrls.mechaniccompanion\EBWebView).
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (isTauriRuntime()) {
    const cleanup = async () => {
      let unregisteredAny = false;
      try {
        const regs = await navigator.serviceWorker.getRegistrations();
        for (const reg of regs) {
          const ok = await reg.unregister();
          if (ok) unregisteredAny = true;
        }
      } catch {
        // Abaikan
      }
      try {
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map((key) => caches.delete(key)));
        }
      } catch {
        // Abaikan
      }
      if (unregisteredAny && !window.sessionStorage.getItem('rls_sw_purged')) {
        window.sessionStorage.setItem('rls_sw_purged', '1');
        window.location.reload();
      }
    };
    void cleanup();
  } else if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Abaikan jika registrasi SW gagal
      });
    });
  }
}

createRoot(document.getElementById('root')!).render(
  <I18nProvider>
    <App />
  </I18nProvider>
);
