import React, { useState } from 'react';
import {
  Lock,
  User,
  KeyRound,
  AlertCircle,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  Wrench,
  Eye,
  EyeOff
} from 'lucide-react';
import bgLogin from '../assets/backgrounLog/loginBackground.webp';
import ItzLogo from './ui/ItzLogo';
import MicrosoftSignInButton from './MicrosoftSignInButton';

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

          <form onSubmit={handleSubmit} aria-labelledby="login-form-heading" className="space-y-5">
            {isScanAccess && (
              <div className="flex items-start gap-2.5 bg-[#FFF9E6] dark:bg-[#FFF9E6] text-neutral-900 dark:text-neutral-900 p-3.5 rounded-xl text-xs font-medium border border-[#FCE48D] dark:border-[#FCE48D]">
                <Lock className="w-4 h-4 shrink-0 text-[#8A6500] mt-0.5" aria-hidden="true" />
                <span>Información protegida del activo: inicia sesión con tu cuenta de TI para consultar la ficha y bitácora.</span>
              </div>
            )}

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

            <MicrosoftSignInButton
              returnTo={currentReturnTo}
              disabled={loading}
              forceLight
            />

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
        </div>
      </div>
    </div>
  );
}
