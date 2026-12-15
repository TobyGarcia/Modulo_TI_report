import React, { useState } from 'react';
import {
  Lock,
  LockOpen,
  User,
  KeyRound,
  ShieldCheck,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  Eye,
  EyeOff
} from 'lucide-react';
import MicrosoftSignInButton from './MicrosoftSignInButton';

import bgLogin from '../assets/backgrounLog/loginBackground.jpg';
import logoITZ from '../assets/logoITZ.jpg';

export default function LoginPage({
  onLoginSuccess,
  onClientAccess,
  onBackRole,
  staffLoginRole,
  isScanAccess,
  externalError = null
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const visibleError = error || externalError;
  const currentReturnTo = (() => {
    try {
      const path = `${window.location.pathname || '/'}${window.location.search || ''}`;
      return path.toLowerCase().startsWith('/auth/callback') ? '/' : path;
    } catch {
      return '/';
    }
  })();

  const handleSubmit = async (e) => {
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
    ? 'ESCANEO QR PROTEGIDO'
    : staffLoginRole === 'tecnico'
      ? 'OPERACIÓN TÉCNICA TI'
      : staffLoginRole === 'admin'
        ? 'SUPERVISIÓN Y GESTIÓN TI'
        : 'GESTIÓN TI CORPORATIVA';

  const roleTitle = staffLoginRole === 'tecnico'
    ? 'Portal Técnico TI'
    : staffLoginRole === 'admin'
      ? 'Administración TI'
      : 'Plataforma TI';

  const roleSubtitle = isScanAccess
    ? 'Se requieren credenciales de TI para consultar la ficha técnica del equipo.'
    : staffLoginRole === 'tecnico'
      ? 'Atención de tickets, escaneo QR y soporte operativo en campo'
      : 'Control de inventario, mantenimiento SGI y Mesa de Ayuda';

  const handleClientPinAccess = () => {
    if (onClientAccess) return onClientAccess();
    const equipmentId = isScanAccess ? window.location.pathname.replace(/^\/scan\//i, '') : '';
    window.location.href = equipmentId ? `/aplicacion?equipo=${encodeURIComponent(equipmentId)}` : '/aplicacion';
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center p-4 sm:p-6 lg:p-10 bg-[#050505] overflow-hidden">
      {/* Fondo corporativo oscuro con textura sutil de hardware */}
      <div
        className="absolute inset-0 bg-cover bg-center opacity-25 pointer-events-none select-none"
        style={{ backgroundImage: `url(${bgLogin})` }}
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 bg-gradient-to-br from-black/85 via-black/75 to-black/90 pointer-events-none"
        aria-hidden="true"
      />

      {/* Tarjeta dividida principal */}
      <div className="relative z-10 w-full max-w-[880px] rounded-2xl sm:rounded-[22px] overflow-hidden border border-white/15 shadow-[0_28px_80px_-16px_rgba(0,0,0,0.9)] grid grid-cols-1 md:grid-cols-[41.5%_58.5%] bg-[#050505]">
        {/* Panel Izquierdo: Identidad Corporativa ITZ Oil & Gas */}
        <div className="relative bg-[#050505] text-white p-7 sm:p-9 flex flex-col justify-between gap-8 border-b-[2.5px] md:border-b-0 md:border-r-[2.5px] border-[#fec827]">
          <div
            className="absolute inset-0 pointer-events-none opacity-60"
            style={{
              background:
                'radial-gradient(circle at 0% 0%, rgba(254, 200, 39, 0.08) 0%, transparent 55%)',
            }}
            aria-hidden="true"
          />

          {/* Logotipo ITZ Oil & Gas en blanco sobre negro */}
          <div className="relative z-10">
            <img
              src={logoITZ}
              alt="ITZ Oil & Gas"
              className="h-12 sm:h-14 w-auto object-contain object-left select-none mix-blend-screen"
              style={{ filter: 'grayscale(1) contrast(1.35) invert(1)' }}
            />
          </div>

          {/* Propuesta de valor */}
          <div className="relative z-10 space-y-3.5 my-auto py-1">
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#fec827] shrink-0" aria-hidden="true" />
              <p className="text-[10.5px] font-extrabold tracking-[0.16em] uppercase text-[#fec827]">
                {brandEyebrow}
              </p>
            </div>

            <h2 className="text-2xl sm:text-[1.65rem] font-extrabold tracking-tight leading-[1.2] text-white">
              Seguridad, trazabilidad y soporte operativo
            </h2>

            <div className="w-8 h-[2.5px] rounded-full bg-[#c68a1d]" aria-hidden="true" />

            <p className="text-xs sm:text-[13px] text-neutral-400 leading-relaxed">
              Administración centralizada de equipos con códigos QR, fichas técnicas, programa anual SGI y mesa de ayuda en tiempo real.
            </p>
          </div>

          {/* Pie del panel izquierdo */}
          <div className="relative z-10 pt-4 border-t border-white/10 flex items-center justify-between gap-3 text-[11px]">
            <div className="flex items-center gap-1.5 text-neutral-400 font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-[#c68a1d] shrink-0" aria-hidden="true" />
              <span>Acceso autenticado</span>
            </div>
            <span className="text-neutral-200 font-bold tracking-tight">ITZ Oil &amp; Gas</span>
          </div>
        </div>

        {/* Panel Derecho: Formulario de Inicio de Sesión */}
        <div
          className="bg-white dark:bg-white text-neutral-900 dark:text-neutral-900 p-7 sm:p-9 lg:px-10 lg:py-9 flex flex-col justify-center"
          style={{ colorScheme: 'light' }}
        >
          <div>
            <h1
              id="login-form-heading"
              className="text-2xl sm:text-[1.65rem] font-extrabold text-neutral-950 dark:text-neutral-950 tracking-tight leading-tight"
            >
              {roleTitle}
            </h1>
            <div className="w-8 h-[3px] rounded-full bg-[#fec827] mt-1.5 mb-2.5" aria-hidden="true" />
            <p className="text-xs sm:text-[13px] text-neutral-500 dark:text-neutral-500 leading-relaxed">
              {roleSubtitle}
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            aria-labelledby="login-form-heading"
            className="mt-6 space-y-4"
          >
            {isScanAccess && (
              <div className="flex items-center gap-2.5 bg-amber-50 dark:bg-amber-50 text-amber-950 dark:text-amber-950 p-3 rounded-xl text-xs font-semibold border border-amber-300 dark:border-amber-300">
                <Lock className="w-4 h-4 shrink-0 text-[#c68a1d]" aria-hidden="true" />
                <span>
                  Información sensible de equipo: autentícate con credenciales de TI para consultar el detalle.
                </span>
              </div>
            )}

            <div>
              <label
                htmlFor="login-username"
                className="block text-[11px] font-extrabold tracking-[0.08em] uppercase text-neutral-800 dark:text-neutral-800 mb-1.5"
              >
                Usuario
              </label>
              <div className="relative">
                <User
                  className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-400 pointer-events-none"
                  aria-hidden="true"
                />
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
                  className="w-full min-h-[46px] pl-10 pr-4 py-2.5 bg-white dark:bg-white border border-neutral-300 dark:border-neutral-300 hover:border-neutral-400 dark:hover:border-neutral-400 text-neutral-900 dark:text-neutral-900 placeholder:text-neutral-400 dark:placeholder:text-neutral-400 rounded-xl text-base sm:text-sm font-medium focus:ring-2 focus:ring-[#fec827]/45 focus:border-[#c68a1d] dark:focus:border-[#c68a1d] outline-none transition"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-[11px] font-extrabold tracking-[0.08em] uppercase text-neutral-800 dark:text-neutral-800 mb-1.5"
              >
                Contraseña
              </label>
              <div className="relative">
                <KeyRound
                  className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-400 pointer-events-none"
                  aria-hidden="true"
                />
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
                  className="w-full min-h-[46px] pl-10 pr-11 py-2.5 bg-white dark:bg-white border border-neutral-300 dark:border-neutral-300 hover:border-neutral-400 dark:hover:border-neutral-400 text-neutral-900 dark:text-neutral-900 placeholder:text-neutral-400 dark:placeholder:text-neutral-400 rounded-xl text-base sm:text-sm font-medium focus:ring-2 focus:ring-[#fec827]/45 focus:border-[#c68a1d] dark:focus:border-[#c68a1d] outline-none transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-neutral-400 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-100 transition"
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
                className="flex items-center gap-2.5 bg-red-50 dark:bg-red-50 text-red-800 dark:text-red-800 px-3.5 py-2.5 rounded-xl text-xs font-semibold border border-red-200 dark:border-red-200"
              >
                <AlertCircle className="w-4 h-4 shrink-0 text-red-600 dark:text-red-600" aria-hidden="true" />
                <span>{visibleError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[46px] flex items-center justify-center gap-2 py-3 px-4 bg-[#fec827] hover:bg-[#e6b520] active:bg-[#d9a716] text-neutral-950 dark:text-neutral-950 font-extrabold rounded-xl shadow-md shadow-amber-500/20 hover:shadow-amber-500/30 transition duration-200 text-sm disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950"
            >
              {loading ? (
                <div
                  className="w-5 h-5 border-2 border-neutral-950 border-t-transparent rounded-full animate-spin"
                  aria-label="Iniciando sesión"
                />
              ) : (
                <>
                  <LockOpen className="w-4 h-4 stroke-[2.25]" aria-hidden="true" />
                  <span>Ingresar al Sistema</span>
                  <ArrowRight className="w-4 h-4 stroke-[2.25]" aria-hidden="true" />
                </>
              )}
            </button>

            <MicrosoftSignInButton
              returnTo={currentReturnTo}
              disabled={loading}
              forceLight
            />

            {onClientAccess && !isScanAccess && (
              <div className="pt-4 mt-2 border-t border-neutral-100 dark:border-neutral-100 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-neutral-500 dark:text-neutral-500 font-medium">
                  ¿Necesitas reportar una falla?
                </span>
                <button
                  type="button"
                  onClick={handleClientPinAccess}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-neutral-950 dark:bg-neutral-950 hover:bg-neutral-800 dark:hover:bg-neutral-800 text-white dark:text-white text-xs font-bold shadow-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c68a1d]"
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#fec827]" aria-hidden="true" />
                  <span>Mesa de Ayuda con Microsoft</span>
                </button>
              </div>
            )}

            {onBackRole && (
              <button
                type="button"
                onClick={onBackRole}
                className="w-full inline-flex items-center justify-center gap-1.5 pt-1 text-xs font-bold text-neutral-600 dark:text-neutral-600 hover:text-neutral-950 dark:hover:text-neutral-950 transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Volver a elegir acceso</span>
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
