import React, { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { sanitizeLocalPath, startMicrosoftLogin } from '../utils/microsoftOAuth';

export default function MicrosoftSignInButton({
  returnTo = '/',
  disabled = false,
  label = 'Iniciar sesión con Microsoft',
  className = '',
  forceLight = false,
  onAuthSuccess = null,
  onAuthError = null
}) {
  const [enabled, setEnabled] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const cleanupRef = useRef(null);
  const isNative = (() => {
    try {
      return Capacitor.isNativePlatform();
    } catch {
      return false;
    }
  })();

  useEffect(() => () => cleanupRef.current?.(), []);

  useEffect(() => {
    if (isNative) return undefined;
    const controller = new AbortController();
    fetch('/api/auth/microsoft/config', {
      cache: 'no-store',
      signal: controller.signal
    })
      .then((res) => (res.ok ? res.json() : { enabled: false }))
      .then((data) => setEnabled(Boolean(data?.enabled)))
      .catch(() => setEnabled(false));
    return () => controller.abort();
  }, [isNative]);

  if (isNative || !enabled) return null;

  const handleClick = () => {
    if (disabled || redirecting) return;
    setRedirecting(true);
    cleanupRef.current?.();
    cleanupRef.current = startMicrosoftLogin({
      returnTo: sanitizeLocalPath(returnTo),
      onSuccess: (payload) => {
        setRedirecting(false);
        if (onAuthSuccess) {
          onAuthSuccess(payload.token, payload.user);
        } else if (payload.user?.role === 'cliente') {
          try {
            localStorage.setItem('cliente_pin_session', JSON.stringify({ token: payload.token, user: payload.user }));
          } catch {}
          window.location.reload();
        }
      },
      onError: (msg) => {
        setRedirecting(false);
        onAuthError?.(msg);
      },
      onCancel: () => {
        setRedirecting(false);
      }
    });
  };

  const dividerBorderClass = forceLight
    ? 'border-neutral-200 dark:border-neutral-200'
    : 'border-slate-200 dark:border-neutral-700';

  const dividerLabelClass = forceLight
    ? 'bg-white dark:bg-white text-neutral-400 dark:text-neutral-400'
    : 'bg-white dark:bg-neutral-900 text-slate-400 dark:text-neutral-500';

  const buttonThemeClass = forceLight
    ? 'border-neutral-300 dark:border-neutral-300 bg-white dark:bg-white hover:bg-amber-50/50 dark:hover:bg-amber-50/50 hover:border-[#c68a1d] dark:hover:border-[#c68a1d] text-neutral-800 dark:text-neutral-800'
    : 'border-slate-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 hover:bg-slate-50 dark:hover:bg-neutral-800 text-slate-800 dark:text-neutral-100';

  return (
    <div className="space-y-3 pt-1">
      <div className="relative flex items-center justify-center">
        <div className={`w-full border-t ${dividerBorderClass}`} />
        <span className={`px-2.5 text-[11px] font-semibold whitespace-nowrap ${dividerLabelClass}`}>
          o continúa con
        </span>
        <div className={`w-full border-t ${dividerBorderClass}`} />
      </div>

      <button
        type="button"
        onClick={handleClick}
        disabled={disabled || redirecting}
        className={`w-full flex items-center justify-center gap-2.5 min-h-[44px] py-2.5 px-4 rounded-xl border font-bold text-sm shadow-sm transition disabled:opacity-60 ${buttonThemeClass} ${className}`}
      >
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 21 21" aria-hidden="true">
          <rect x="1" y="1" width="9" height="9" fill="#F25022" />
          <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
          <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
          <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
        </svg>
        <span>{redirecting ? 'Redirigiendo a Microsoft…' : label}</span>
      </button>
    </div>
  );
}
