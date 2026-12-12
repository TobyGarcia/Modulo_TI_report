import { Capacitor } from '@capacitor/core';

const primaryApiUrl = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const fallbackApiUrl = (import.meta.env.VITE_API_FALLBACK_URL || '').replace(/\/$/, '');
const ACTIVE_API_STORAGE_KEY = 'sistema_qr_active_api';

function isNativeApp() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function getActiveBaseUrl() {
  if (!isNativeApp()) {
    // En navegador web, las rutas relativas /api/* apuntan al mismo host que sirvió la app
    // (ya sea https://sistema-qr-inventario.onrender.com o http://10.255.20.1:3002).
    return '';
  }
  try {
    const saved = sessionStorage.getItem(ACTIVE_API_STORAGE_KEY);
    if (saved && (saved === primaryApiUrl || saved === fallbackApiUrl)) {
      return saved;
    }
  } catch {
    // Ignorar errores de sessionStorage
  }
  return primaryApiUrl || fallbackApiUrl;
}

function buildApiUrl(baseUrl, input) {
  if (!baseUrl || typeof input !== 'string' || !input.startsWith('/api/')) {
    return input;
  }
  return `${baseUrl}${input.slice('/api'.length)}`;
}

export function toApiUrl(input) {
  return buildApiUrl(getActiveBaseUrl(), input);
}

// En Render y en servidor local (10.255.20.1:3002) el frontend web usa /api/* relativo.
// En Android nativo (Capacitor) dirige a VITE_API_URL (Render) con respaldo automático
// hacia VITE_API_FALLBACK_URL (http://10.255.20.1:3002/api) si el primario no responde.
export function configureApiBaseUrl() {
  if (typeof window === 'undefined' || !isNativeApp()) return;
  if (!primaryApiUrl && !fallbackApiUrl) return;

  const browserFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const currentBase = getActiveBaseUrl();
    const alternateBase = currentBase === primaryApiUrl ? fallbackApiUrl : primaryApiUrl;

    if (typeof input !== 'string' || !input.startsWith('/api/')) {
      return browserFetch(input, init);
    }

    try {
      return await browserFetch(buildApiUrl(currentBase, input), init);
    } catch (err) {
      if (!alternateBase) throw err;
      const fallbackResponse = await browserFetch(buildApiUrl(alternateBase, input), init);
      try {
        sessionStorage.setItem(ACTIVE_API_STORAGE_KEY, alternateBase);
      } catch {
        // Ignorar errores de sessionStorage
      }
      return fallbackResponse;
    }
  };
}
