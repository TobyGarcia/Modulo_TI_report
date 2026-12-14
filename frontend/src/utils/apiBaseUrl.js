import { Capacitor } from '@capacitor/core';
import { buildApiUrl, createApiFetch } from './apiTransport';

const primaryApiUrl = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const fallbackApiUrl = (import.meta.env.VITE_API_FALLBACK_URL || '').replace(/\/$/, '');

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
  // Una elección antigua guardada por el failover no debe cambiar de servidor.
  // FALLBACK sólo se admite como configuración inicial si no existe API_URL.
  return primaryApiUrl || fallbackApiUrl;
}

export function toApiUrl(input) {
  return buildApiUrl(getActiveBaseUrl(), input);
}

// En Render y en servidor local (10.255.20.1:3002) el frontend web usa /api/* relativo.
// Android usa un solo servidor configurado. Cambiar de entorno requiere una
// configuración explícita; una excepción de red no autoriza a repetir escrituras.
export function configureApiBaseUrl() {
  if (typeof window === 'undefined' || !isNativeApp()) return;
  if (!primaryApiUrl && !fallbackApiUrl) return;

  const browserFetch = window.fetch.bind(window);
  window.fetch = createApiFetch(browserFetch, getActiveBaseUrl());
}
