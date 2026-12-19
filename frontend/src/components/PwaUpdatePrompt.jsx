import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Download, RefreshCw, X } from 'lucide-react';

const CURRENT_VERSION = __APP_VERSION__;
const CURRENT_RELEASE_TAG = __APP_RELEASE_TAG__;
const GITHUB_LATEST_RELEASE_URL = 'https://api.github.com/repos/TobyGarcia/Modulo_TI_report/releases/latest';

function parseSemver(tag) {
  if (!tag || typeof tag !== 'string') return null;
  const cleaned = tag.trim().replace(/^v/i, '').split('-')[0];
  const parts = cleaned.split('.').map((n) => Number.parseInt(n, 10));
  if (parts.some(Number.isNaN)) return null;
  return parts;
}

function isNewerVersion(remoteTag, currentTag) {
  const remote = parseSemver(remoteTag);
  const current = parseSemver(currentTag);
  if (!remote || !current) return false;
  const maxLen = Math.max(remote.length, current.length);
  for (let i = 0; i < maxLen; i += 1) {
    const r = remote[i] ?? 0;
    const c = current[i] ?? 0;
    if (r > c) return true;
    if (r < c) return false;
  }
  return false;
}

export default function PwaUpdatePrompt() {
  const isNative = Capacitor.isNativePlatform();
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [nativeRelease, setNativeRelease] = useState(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [apkStatus, setApkStatus] = useState(null); // { state, progress, message }
  const registrationRef = useRef(null);
  const reloadAfterUpdateRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    if (isNative) {
      const checkApkRelease = async () => {
        try {
          const response = await fetch(GITHUB_LATEST_RELEASE_URL, {
            cache: 'no-store',
            headers: { Accept: 'application/vnd.github+json' },
          });
          if (!response.ok) return;
          const release = await response.json();
          const latestTag = release?.tag_name;
          if (!cancelled && latestTag && isNewerVersion(latestTag, CURRENT_RELEASE_TAG)) {
            const apkUrl =
              release.assets?.find((a) => a.name?.endsWith('.apk'))?.browser_download_url ||
              release.html_url;
            if (apkUrl) {
              setNativeRelease({ tag: latestTag, apkUrl });
              setUpdateAvailable(true);
            }
          }
        } catch {
          // Estar sin red no debe afectar el uso normal de la app.
        }
      };

      checkApkRelease();
      const timer = window.setInterval(checkApkRelease, 15 * 60 * 1000);
      const onVisible = () => document.visibilityState === 'visible' && checkApkRelease();
      const onApkStatus = (event) => {
        const detail = event?.detail;
        if (!detail) return;
        setApkStatus(detail);
        if (detail.state === 'downloading') {
          setIsUpdating(true);
        } else {
          setIsUpdating(false);
        }
      };
      document.addEventListener('visibilitychange', onVisible);
      window.addEventListener('focus', checkApkRelease);
      window.addEventListener('sistemaqr:check-update', checkApkRelease);
      window.addEventListener('sistemaqr:apk-update-status', onApkStatus);

      return () => {
        cancelled = true;
        window.clearInterval(timer);
        document.removeEventListener('visibilitychange', onVisible);
        window.removeEventListener('focus', checkApkRelease);
        window.removeEventListener('sistemaqr:check-update', checkApkRelease);
        window.removeEventListener('sistemaqr:apk-update-status', onApkStatus);
      };
    }

    const checkBuildVersion = async () => {
      try {
        registrationRef.current?.update?.().catch(() => {});
        const response = await fetch(`/version.json?check=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) return;
        const { version } = await response.json();
        if (!cancelled && version && version !== CURRENT_VERSION) setUpdateAvailable(true);
      } catch {
        // Estar sin red no debe afectar el uso normal de la PWA.
      }
    };

    const registerWorker = async () => {
      if (!('serviceWorker' in navigator)) return;
      try {
        const registration = await navigator.serviceWorker.register('/sw.js');
        registrationRef.current = registration;
        if (registration.waiting && navigator.serviceWorker.controller) setUpdateAvailable(true);
        registration.addEventListener('updatefound', () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) setUpdateAvailable(true);
          });
        });
      } catch (error) {
        console.warn('No se pudo registrar el Service Worker:', error);
      }
    };

    const onControllerChange = () => {
      if (reloadAfterUpdateRef.current) window.location.reload();
    };

    registerWorker();
    checkBuildVersion();
    const timer = window.setInterval(checkBuildVersion, 15 * 60 * 1000);
    const onVisible = () => document.visibilityState === 'visible' && checkBuildVersion();
    document.addEventListener('visibilitychange', onVisible);
    navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      navigator.serviceWorker?.removeEventListener('controllerchange', onControllerChange);
    };
  }, [isNative]);

  const applyUpdate = () => {
    if (isNative && nativeRelease?.apkUrl) {
      if (window.SistemaQrAndroid?.downloadAndInstallUpdate) {
        setIsUpdating(true);
        setApkStatus({ state: 'downloading', progress: 0, message: 'Descargando actualización...' });
        window.SistemaQrAndroid.downloadAndInstallUpdate(nativeRelease.apkUrl);
        return;
      }
      window.open(nativeRelease.apkUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    setIsUpdating(true);
    reloadAfterUpdateRef.current = true;
    const waitingWorker = registrationRef.current?.waiting;
    if (waitingWorker) {
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
      // En algunos navegadores la activación no dispara controllerchange si la
      // pestaña no está controlada todavía; el reinicio sigue siendo seguro.
      window.setTimeout(() => window.location.reload(), 1500);
      return;
    }
    window.location.reload();
  };

  if (!updateAvailable) return null;

  return (
    <div
      className="fixed inset-x-3 bottom-3 z-[100] overflow-hidden rounded-xl border border-stone-200 bg-white shadow-[0_20px_50px_-18px_rgba(0,0,0,0.4)] animate-fade-in sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-[390px] dark:border-neutral-800 dark:bg-[#141416]"
      role="status"
    >
      <div className="h-[2.5px] w-full bg-[#FEC926]" aria-hidden="true" />
      <div className="relative p-4">
        <button
          type="button"
          onClick={() => setUpdateAvailable(false)}
          className="absolute right-2.5 top-2.5 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-900 dark:text-neutral-500 dark:hover:bg-white/[0.08] dark:hover:text-white"
          aria-label="Cerrar aviso"
        >
          <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
        <div className="flex items-start gap-3 pr-7">
          <Download className="mt-0.5 h-5 w-5 shrink-0 text-stone-900 dark:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-stone-950 dark:text-white">
              {isNative && nativeRelease?.tag
                ? `Nueva actualización ${nativeRelease.tag} disponible`
                : 'Nueva actualización disponible'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-stone-600 dark:text-neutral-400">
              {isNative
                ? apkStatus?.message || `Versión actual: ${CURRENT_RELEASE_TAG}. Descarga e instala la actualización sin salir de la app.`
                : 'Hay una versión nueva de Sistema QR lista para descargar.'}
            </p>
            {isNative && apkStatus?.state === 'downloading' && (
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-neutral-800">
                <div
                  className="h-full bg-[#FEC926] transition-all duration-200"
                  style={{ width: `${Math.max(5, apkStatus.progress || 0)}%` }}
                />
              </div>
            )}
            <button
              type="button"
              onClick={applyUpdate}
              disabled={isUpdating}
              className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-[#FEC926] px-3.5 py-2 text-xs font-semibold text-neutral-950 transition-colors hover:bg-[#eab515] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isNative ? <Download className={`h-3.5 w-3.5 ${isUpdating ? 'animate-bounce' : ''}`} strokeWidth={1.75} aria-hidden="true" /> : <RefreshCw className={`h-3.5 w-3.5 ${isUpdating ? 'animate-spin' : ''}`} strokeWidth={1.75} aria-hidden="true" />}
              <span>
                {isNative
                  ? (isUpdating ? `Descargando ${apkStatus?.progress || 0}%` : 'Actualizar e instalar')
                  : isUpdating ? 'Actualizando…' : 'Actualizar ahora'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
