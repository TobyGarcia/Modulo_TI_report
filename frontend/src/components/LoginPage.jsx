import React, { useEffect, useRef, useState } from 'react';
import {
  Lock,
  User,
  Mail,
  KeyRound,
  AlertCircle,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  Wrench,
  Eye,
  EyeOff
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { startMicrosoftLogin } from '../utils/microsoftOAuth';
import bgLogin from '../assets/backgrounLog/loginBackground.webp';
import ItzLogo from './ui/ItzLogo';

export default function LoginPage({
  onLoginSuccess,
  onClientAccess,
  onBackRole,
  staffLoginRole,
  isScanAccess,
  externalError = null
}) {
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [authConfig, setAuthConfig] = useState({ loaded: false, enabled: false, localLoginEnabled: true });
  const oauthCleanupRef = useRef(null);

  useEffect(() => () => oauthCleanupRef.current?.(), []);

  const isNative = (() => {
    try {
      return Capacitor.isNativePlatform();
    } catch {
      return false;
    }
  })();

  const forceLocalMode = (() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('local') === '1';
    } catch {
      return false;
    }
  })();

  useEffect(() => {
    if (isNative) {
      setAuthConfig({ loaded: true, enabled: false, localLoginEnabled: true });
      return undefined;
    }
    const controller = new AbortController();
    fetch('/api/auth/microsoft/config', {
      cache: 'no-store',
      signal: controller.signal
    })
      .then((res) => (res.ok ? res.json() : { enabled: false, localLoginEnabled: true }))
      .then((data) => {
        setAuthConfig({
          loaded: true,
          enabled: Boolean(data?.enabled),
          localLoginEnabled: data?.localLoginEnabled !== false
        });
      })
      .catch(() => {
        setAuthConfig({ loaded: true, enabled: false, localLoginEnabled: true });
      });
    return () => controller.abort();
  }, [isNative]);

  const visibleError = error || externalError;
  const currentReturnTo = (() => {
    try {
      const path = `${window.location.pathname || '/'}${window.location.search || ''}`;
      return path.toLowerCase().startsWith('/auth/callback') ? '/' : path;
    } catch {
      return '/';
    }
  })();

  const useMicrosoftLogin = !isNative && authConfig.enabled && !(forceLocalMode && authConfig.localLoginEnabled);

  const handleMicrosoftSubmit = (e) => {
    e.preventDefault();
    setError(null);
    const trimmed = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('Ingresa un correo electrónico corporativo válido.');
      return;
    }
    setLoading(true);
    oauthCleanupRef.current?.();
    oauthCleanupRef.current = startMicrosoftLogin({
      returnTo: currentReturnTo,
      loginHint: trimmed,
      onSuccess: (payload) => {
        setLoading(false);
        onLoginSuccess(payload.token, payload.user);
      },
      onError: (msg) => {
        setLoading(false);
        setError(msg);
      },
      onCancel: () => {
        setLoading(false);
      }
    });
  };

  const handleLocalSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Error al iniciar sesión');
      }

      onLoginSuccess(data.token, data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const brandEyebrow = isScanAccess
    ? 'Escaneo QR Protegido'
    : staffLoginRole === 'tecnico'
      ? 'Operación Técnica TI'
      : staffLoginRole === 'admin'
        ? 'Supervisión y Gestión TI'
        : 'Gestión TI Corporativa';

  const title = staffLoginRole === 'tecnico'
    ? 'Acceso Técnico TI'
    : staffLoginRole === 'admin'
      ? 'Acceso Administrador'
      : 'Plataforma TI';

  const subtitle = isScanAccess
    ? 'Escaneo QR protegido · Se requieren credenciales de personal TI'
    : useMicrosoftLogin
      ? 'Ingresa con tu correo electrónico corporativo mediante Microsoft Entra ID.'
      : staffLoginRole === 'tecnico'
        ? 'Atención y resolución de tickets asignados en campo'
        : staffLoginRole === 'admin'
          ? 'Supervisión, inventario, mantenimientos y administración'
          : 'Control de inventario, mantenimiento SGI y Mesa de Ayuda';

  return (
    <div className="min-h-screen bg-[#0A0A0A] flex items-center justify-center p-4 sm:p-6 relative overflow-hidden">
      {/* Atmósfera de fondo optimizada (WebP) con velo negro de alto contraste */}
      <div
        className="absolute inset-0 bg-cover bg-center opacity-25 scale-105 pointer-events-none select-none"
        style={{ backgroundImage: `url(${bgLogin})` }}
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 bg-gradient-to-br from-black/90 via-black/80 to-neutral-950/90 pointer-events-none"
        aria-hidden="true"
      />

      {/* Tarjeta principal editorial split (Desktop) / apilada (Móvil) */}
      <div className="relative z-10 w-full max-w-4xl bg-white rounded-3xl shadow-itz-elevated overflow-hidden border border-white/15 grid grid-cols-1 md:grid-cols-12 animate-fade-in">
        {/* Panel izquierdo de identidad corporativa ITZ Oil & Gas */}
        <aside className="md:col-span-5 bg-black text-white p-7 sm:p-9 flex flex-col justify-between relative border-b-[3px] md:border-b-0 md:border-r-[3px] border-[#FEC926]">
          <div className="space-y-6">
            {/* Zona segura generosa alrededor del logo vectorizado oficial */}
            <div className="py-2">
              <ItzLogo variant="blanco" className="h-16 sm:h-20 w-auto" />
            </div>

            <div className="space-y-3 pt-2">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#FEC926]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#FEC926]" aria-hidden="true" />
                {brandEyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold leading-snug tracking-tight text-white">
                Seguridad, trazabilidad y soporte operativo
              </h2>
              <div className="w-12 h-[3px] bg-[#FEC926] rounded-full" aria-hidden="true" />
              <p className="text-xs leading-relaxed text-neutral-400 hidden md:block">
                Administración centralizada de equipos con códigos QR, fichas técnicas, programa anual SGI y mesa de ayuda en tiempo real.
              </p>
            </div>
          </div>

          <div className="hidden md:flex items-center justify-between pt-8 mt-8 border-t border-white/10 text-[11px] text-neutral-400">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#FEC926]" aria-hidden="true" />
              <span>Acceso autenticado</span>
            </div>
            <span className="font-semibold text-white/70">ITZ Oil &amp; Gas</span>
          </div>
        </aside>

        {/* Panel derecho: formulario limpio de autenticación */}
        <div
          className="md:col-span-7 bg-white dark:bg-white text-black dark:text-black p-7 sm:p-10 flex flex-col justify-center"
          style={{ colorScheme: 'light' }}
        >
          <div className="mb-7">
            <h1 id="login-form-heading" className="text-2xl font-extrabold tracking-tight text-black dark:text-black itz-title-rule">
              {title}
            </h1>
            <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-500 mt-3 leading-relaxed">
              {subtitle}
            </p>
          </div>

          {!authConfig.loaded ? (
            <div className="py-8 flex flex-col items-center justify-center gap-3 text-neutral-500">
              <div className="w-7 h-7 border-2 border-[#FEC926] border-t-black rounded-full animate-spin" />
              <span className="text-xs font-semibold">Verificando método de acceso…</span>
            </div>
          ) : (
            <form onSubmit={useMicrosoftLogin ? handleMicrosoftSubmit : handleLocalSubmit} aria-labelledby="login-form-heading" className="space-y-5">
              {isScanAccess && (
                <div className="flex items-start gap-2.5 bg-[#FFF9E6] dark:bg-[#FFF9E6] text-neutral-900 dark:text-neutral-900 p-3.5 rounded-xl text-xs font-medium border border-[#FCE48D] dark:border-[#FCE48D]">
                  <Lock className="w-4 h-4 shrink-0 text-[#8A6500] mt-0.5" aria-hidden="true" />
                  <span>Información protegida del activo: inicia sesión con tu cuenta de TI para consultar la ficha y bitácora.</span>
                </div>
              )}

              {useMicrosoftLogin ? (
                <>
                  <div>
                    <label htmlFor="entra-email" className="block text-[11px] font-bold text-black dark:text-black uppercase tracking-wider mb-1.5">
                      Correo electrónico corporativo
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" aria-hidden="true" />
                      <input
                        id="entra-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="nombre@itzamna.mx"
                        aria-invalid={visibleError ? 'true' : undefined}
                        aria-describedby={visibleError ? 'login-error-alert' : undefined}
                        className="itz-input pl-10 dark:bg-white dark:text-black dark:border-neutral-300"
                      />
                    </div>
                  </div>

                  {visibleError && (
                    <div
                      id="login-error-alert"
                      role="alert"
                      aria-live="polite"
                      className="flex items-center gap-2.5 bg-red-50 dark:bg-red-50 text-red-700 dark:text-red-700 p-3.5 rounded-xl text-xs font-semibold border border-red-200 dark:border-red-200"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 text-red-600" aria-hidden="true" />
                      <span>{visibleError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="itz-btn-gold w-full py-3 text-sm font-extrabold shadow-sm"
                  >
                    {loading ? (
                      <div className="w-5 h-5 border-2 border-black border-t-transparent rounded-full animate-spin" aria-label="Iniciando sesión" />
                    ) : (
                      <>
                        <svg className="w-4 h-4 shrink-0 bg-white rounded-sm p-0.5" viewBox="0 0 21 21" aria-hidden="true">
                          <rect x="1" y="1" width="9" height="9" fill="#F25022" />
                          <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
                          <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
                          <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
                        </svg>
                        <span>Continuar con Microsoft</span>
                        <ArrowRight className="w-4 h-4 text-black" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </>
              ) : (
                <>
                  <div>
                    <label htmlFor="login-username" className="block text-[11px] font-bold text-black dark:text-black uppercase tracking-wider mb-1.5">
                      Usuario
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" aria-hidden="true" />
                      <input
                        id="login-username"
                        name="username"
                        type="text"
                        required
                        autoComplete="username"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        enterKeyHint="next"
                        value={username}
                        onChange={(e) => {
                          setUsername(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="Ingresa tu usuario"
                        aria-invalid={visibleError ? 'true' : undefined}
                        aria-describedby={visibleError ? 'login-error-alert' : undefined}
                        className="itz-input pl-10 dark:bg-white dark:text-black dark:border-neutral-300"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="login-password" className="block text-[11px] font-bold text-black dark:text-black uppercase tracking-wider mb-1.5">
                      Contraseña
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" aria-hidden="true" />
                      <input
                        id="login-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        enterKeyHint="done"
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="••••••••"
                        aria-invalid={visibleError ? 'true' : undefined}
                        aria-describedby={visibleError ? 'login-error-alert' : undefined}
                        className="itz-input pl-10 pr-11 dark:bg-white dark:text-black dark:border-neutral-300"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-pressed={showPassword}
                        aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                        title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 transition"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {visibleError && (
                    <div
                      id="login-error-alert"
                      role="alert"
                      aria-live="polite"
                      className="flex items-center gap-2.5 bg-red-50 dark:bg-red-50 text-red-700 dark:text-red-700 p-3.5 rounded-xl text-xs font-semibold border border-red-200 dark:border-red-200"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 text-red-600" aria-hidden="true" />
                      <span>{visibleError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="itz-btn-gold w-full py-3 text-sm font-extrabold shadow-sm"
                  >
                    {loading ? (
                      <div className="w-5 h-5 border-2 border-black border-t-transparent rounded-full animate-spin" aria-label="Iniciando sesión" />
                    ) : (
                      <>
                        <Lock className="w-4 h-4 text-black" aria-hidden="true" />
                        <span>Ingresar al Sistema</span>
                        <ArrowRight className="w-4 h-4 text-black" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </>
              )}

              {onClientAccess && !isScanAccess && (
                <div className="pt-5 mt-2 border-t border-neutral-200 dark:border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs text-neutral-500 dark:text-neutral-500">¿Necesitas reportar una falla?</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (onClientAccess) return onClientAccess();
                      const equipmentId = isScanAccess ? window.location.pathname.replace(/^\/scan\//i, '') : '';
                      window.location.href = equipmentId ? `/aplicacion?equipo=${encodeURIComponent(equipmentId)}` : '/aplicacion';
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-black dark:bg-black text-white dark:text-white hover:bg-neutral-800 text-xs font-bold transition-colors"
                  >
                    <Wrench className="w-3.5 h-3.5 text-[#FEC926]" aria-hidden="true" />
                    <span>Mesa de Ayuda (PIN)</span>
                  </button>
                </div>
              )}

              {onBackRole && (
                <button
                  type="button"
                  onClick={onBackRole}
                  className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-neutral-600 dark:text-neutral-600 hover:text-black underline underline-offset-4 pt-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Volver a elegir acceso</span>
                </button>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
