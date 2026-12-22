import React, { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { sanitizeLocalPath, startMicrosoftLogin } from '../utils/microsoftOAuth';
import { setAuthSession } from '../utils/authStorage';

export default function MicrosoftSignInButton({
  returnTo = '/',
  disabled = false,
  label = 'Iniciar sesión con Microsoft',
  className = '',
  forceLight = false,
  onAuthSuccess = null,
  onAuthError = null,
  forceDark = false,
  hideDivider = false,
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
    const controller = new AbortController();
    fetch('/api/auth/microsoft/config', {
      cache: 'no-store',
      signal: controller.signal
    })
      .then((res) => (res.ok ? res.json() : { enabled: false }))
      .then((data) => setEnabled(Boolean(data?.enabled)))
      .catch(() => setEnabled(false));
    return () => controller.abort();
  }, []);

  if (!enabled) return null;

  const handleClick = () => {
    if (disabled || redirecting) return;
    setRedirecting(true);
    cleanupRef.current?.();
    cleanupRef.current = startMicrosoftLogin({
      returnTo: isNative ? '/auth/android-callback' : sanitizeLocalPath(returnTo),
      onSuccess: (payload) => {
        setRedirecting(false);
        if (onAuthSuccess) {
          onAuthSuccess(payload.token, payload.user);
        } else if (payload.user?.role === 'cliente') {
          try {
            localStorage.setItem('cliente_session', JSON.stringify({ token: payload.token, user: payload.user }));
          } catch {}
          window.location.reload();
        } else if (payload.token && payload.user) {
          setAuthSession(payload.token, payload.user);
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

  const dividerBorderClass = forceDark
    ? 'border-white/[0.10]'
    : forceLight
      ? 'border-stone-200 dark:border-stone-200'
      : 'border-stone-200 dark:border-neutral-800';

  const dividerLabelClass = forceDark
    ? 'text-neutral-500'
    : forceLight
      ? 'text-stone-400 dark:text-stone-400'
      : 'text-stone-400 dark:text-neutral-500';

  const buttonThemeClass = forceDark
    ? 'border-white/[0.14] bg-white/[0.03] hover:bg-white/[0.08] hover:border-white/[0.24] text-neutral-100'
    : forceLight
      ? 'border-stone-300 dark:border-stone-300 bg-white dark:bg-white hover:bg-stone-50 dark:hover:bg-stone-50 text-stone-900 dark:text-stone-900'
      : 'border-stone-300 dark:border-neutral-700 bg-transparent hover:bg-stone-50 dark:hover:bg-white/[0.05] text-stone-800 dark:text-neutral-100';

  return (
    <div className={hideDivider ? '' : 'space-y-3 pt-1'}>
      {!hideDivider && (
        <div className="flex items-center gap-3">
          <div className={`flex-1 border-t ${dividerBorderClass}`} />
          <span className={`whitespace-nowrap text-[11px] font-medium ${dividerLabelClass}`}>
            o
          </span>
          <div className={`flex-1 border-t ${dividerBorderClass}`} />
        </div>
      )}

      <button
        type="button"
        onClick={handleClick}
        disabled={disabled || redirecting}
        className={`client-action flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-md border px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${buttonThemeClass} ${className}`}
      >
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 21 21" aria-hidden="true">
          <rect x="1" y="1" width="9" height="9" fill="#F25022" />
          <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
          <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
          <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
        </svg>
        <span>{redirecting ? 'Redirigiendo…' : label}</span>
      </button>
    </div>
  );
}
