import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import * as microsoftTeams from '@microsoft/teams-js';
import { toApiUrl } from './apiBaseUrl';

export const OAUTH_RESULT_TYPE = 'sistema-qr-oauth-result';
export const OAUTH_CHANNEL_NAME = 'sistema-qr-oauth';
export const OAUTH_POPUP_NAME = 'sistemaQrEntraLogin';
export const ANDROID_OAUTH_RETURN_PATH = '/auth/android-callback';
export const ANDROID_OAUTH_DEEP_LINK = 'com.sistemaqr.inventario://auth/callback';

function isNativeApp() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isEmbeddedContext() {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export function sanitizeLocalPath(value) {
  if (typeof value !== 'string') return '/';
  const raw = value.trim();
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\') || raw.toLowerCase().startsWith('/auth/callback')) {
    return '/';
  }
  return raw;
}

export function buildMicrosoftLoginTarget({ returnTo = '/', loginHint = '' } = {}) {
  const params = new URLSearchParams({
    returnTo: sanitizeLocalPath(returnTo)
  });
  if (loginHint && String(loginHint).trim()) {
    params.set('loginHint', String(loginHint).trim().toLowerCase());
  }
  return toApiUrl(`/api/auth/microsoft/login?${params.toString()}`);
}

export async function tryInitializeTeamsSdk(timeoutMs = 700) {
  try {
    await Promise.race([
      microsoftTeams.app.initialize(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('TEAMS_INIT_TIMEOUT')), timeoutMs))
    ]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Inicia el login de Microsoft Entra ID.
 * - En navegador normal redirige la pestaña actual.
 * - Dentro de Microsoft Teams usa microsoftTeams.authentication.authenticate (sin bloqueo de popups).
 * - En otros iframes usa window.open + postMessage/BroadcastChannel.
 */
export function startMicrosoftLogin({ returnTo = '/', loginHint = '', onSuccess, onError, onCancel }) {
  if (isNativeApp()) {
    const url = buildMicrosoftLoginTarget({ returnTo: ANDROID_OAUTH_RETURN_PATH, loginHint });
    let cancelledByCaller = false;
    let settled = false;
    let urlHandle = null;
    let browserHandle = null;
    let cancelTimer = null;

    const cleanup = () => {
      if (cancelTimer) window.clearTimeout(cancelTimer);
      urlHandle?.remove?.().catch(() => {});
      browserHandle?.remove?.().catch(() => {});
    };

    const finish = (payload) => {
      if (settled || cancelledByCaller) return;
      settled = true;
      cleanup();
      Browser.close().catch(() => {});
      if (payload?.error) {
        onError?.(payload.error);
      } else if (payload?.token && payload?.user) {
        onSuccess?.(payload);
      } else {
        onError?.('No se recibió una sesión válida desde Microsoft.');
      }
    };

    (async () => {
      try {
        urlHandle = await CapacitorApp.addListener('appUrlOpen', ({ url: incomingUrl }) => {
          if (!incomingUrl || !incomingUrl.startsWith(ANDROID_OAUTH_DEEP_LINK)) return;
          try {
            const parsed = new URL(incomingUrl);
            const params = new URLSearchParams((parsed.hash || '').replace(/^#/, ''));
            const errorMsg = params.get('error');
            const rawPayload = params.get('payload');
            if (errorMsg) {
              finish({ error: errorMsg });
              return;
            }
            if (rawPayload) {
              finish(JSON.parse(rawPayload));
              return;
            }
            finish({ error: 'Respuesta de autenticación incompleta.' });
          } catch {
            finish({ error: 'No se pudo procesar la respuesta de Microsoft.' });
          }
        });

        browserHandle = await Browser.addListener('browserFinished', () => {
          if (settled || cancelledByCaller) return;
          cancelTimer = window.setTimeout(() => {
            if (settled || cancelledByCaller) return;
            settled = true;
            cleanup();
            onCancel?.();
          }, 350);
        });

        await Browser.open({ url, presentationStyle: 'popover' });
      } catch (err) {
        if (settled || cancelledByCaller) return;
        settled = true;
        cleanup();
        onError?.(err?.message || 'No se pudo abrir el navegador de Microsoft.');
      }
    })();

    return () => {
      cancelledByCaller = true;
      cleanup();
    };
  }

  const url = buildMicrosoftLoginTarget({ returnTo, loginHint });

  if (!isEmbeddedContext()) {
    window.location.assign(url);
    return () => {};
  }

  let cancelledByCaller = false;
  let fallbackCleanup = () => {};

  (async () => {
    const inTeams = await tryInitializeTeamsSdk();
    if (cancelledByCaller) return;

    if (inTeams) {
      try {
        const resultRaw = await microsoftTeams.authentication.authenticate({
          url,
          width: 520,
          height: 680
        });
        if (cancelledByCaller) return;
        const payload = typeof resultRaw === 'string' ? JSON.parse(resultRaw) : resultRaw;
        if (payload?.token && payload?.user) {
          onSuccess?.(payload);
        } else {
          onError?.(payload?.error || 'No se recibió una sesión válida desde Microsoft.');
        }
      } catch (err) {
        if (cancelledByCaller) return;
        const msg = String(err?.message || err || '');
        if (/cancel/i.test(msg)) {
          onCancel?.();
        } else {
          onError?.(msg || 'No se pudo completar el inicio de sesión en Microsoft Teams.');
        }
      }
      return;
    }

    const popup = window.open(
      url,
      OAUTH_POPUP_NAME,
      'width=520,height=680,menubar=no,toolbar=no,location=yes,status=no,resizable=yes,scrollbars=yes'
    );

    if (!popup) {
      onError?.('El navegador bloqueó la ventana emergente de Microsoft. Permite las ventanas emergentes para este sitio e intenta de nuevo.');
      return;
    }

    let settled = false;
    let channel = null;
    let pollTimer = null;

    const cleanup = () => {
      window.removeEventListener('message', handleMessage);
      if (pollTimer) window.clearInterval(pollTimer);
      if (channel) {
        try { channel.close(); } catch {}
      }
    };
    fallbackCleanup = cleanup;

    const finish = (payload) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (payload?.error) {
        onError?.(payload.error);
      } else if (payload?.token && payload?.user) {
        onSuccess?.(payload);
      } else {
        onError?.('No se recibió una sesión válida desde Microsoft.');
      }
    };

    const handleMessage = (event) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type !== OAUTH_RESULT_TYPE) return;
      finish(event.data.payload);
    };

    window.addEventListener('message', handleMessage);

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(OAUTH_CHANNEL_NAME);
        channel.onmessage = (event) => {
          if (event.data?.type === OAUTH_RESULT_TYPE) {
            finish(event.data.payload);
          }
        };
      } catch {
        channel = null;
      }
    }

    pollTimer = window.setInterval(() => {
      if (settled) return;
      if (popup.closed) {
        settled = true;
        cleanup();
        onCancel?.();
      }
    }, 500);
  })();

  return () => {
    cancelledByCaller = true;
    fallbackCleanup();
  };
}
