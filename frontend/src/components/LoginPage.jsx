import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  User,
} from 'lucide-react';
import TechAuthStage from './auth/TechAuthStage';
import MicrosoftSignInButton from './MicrosoftSignInButton';

export default function LoginPage({
  onLoginSuccess,
  onClientAccess,
  onBackRole,
  staffLoginRole,
  isScanAccess,
  externalError = null,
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

  const title = isScanAccess
    ? 'Acceso Técnico'
    : staffLoginRole === 'tecnico'
      ? 'Portal Técnico'
      : staffLoginRole === 'admin'
        ? 'Administración TI'
        : 'Iniciar sesión';

  const handleClientAccess = () => {
    if (onClientAccess) return onClientAccess();
    const equipmentId = isScanAccess ? window.location.pathname.replace(/^\/scan\//i, '') : '';
    window.location.href = equipmentId ? `/aplicacion?equipo=${encodeURIComponent(equipmentId)}` : '/aplicacion';
  };

  const footer = (onClientAccess && !isScanAccess) || onBackRole ? (
    <div className="space-y-1">
      {onClientAccess && !isScanAccess && (
        <button
          type="button"
          onClick={handleClientAccess}
          className="group flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-md px-2.5 text-xs font-medium text-neutral-400 transition-colors hover:bg-white/[0.04] hover:text-white"
        >
          <span>Mesa de Ayuda · Empleados</span>
          <ArrowRight
            className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </button>
      )}

      {onBackRole && (
        <button
          type="button"
          onClick={onBackRole}
          className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-md text-xs font-medium text-neutral-400 transition-colors hover:bg-white/[0.04] hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>Cambiar acceso</span>
        </button>
      )}
    </div>
  ) : null;

  return (
    <TechAuthStage title={title} headingId="login-form-heading" footer={footer}>
      <form
        onSubmit={handleSubmit}
        aria-labelledby="login-form-heading"
        className="space-y-4"
      >
        <div>
          <label
            htmlFor="login-username"
            className="mb-1.5 block text-xs font-medium text-neutral-300"
          >
            Usuario
          </label>
          <div className="relative">
            <User
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500"
              strokeWidth={1.75}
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
              placeholder="Tu usuario"
              aria-invalid={visibleError ? 'true' : undefined}
              aria-describedby={visibleError ? 'login-error-alert' : undefined}
              className="min-h-[44px] w-full rounded-md border border-white/[0.12] bg-[#18181c] py-2 pl-9 pr-3 text-base text-white outline-none transition-colors placeholder:text-neutral-500 focus:border-[#FEC926] dark:border-white/[0.12] dark:bg-[#18181c] dark:text-white dark:focus:border-[#FEC926] sm:text-sm"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="login-password"
            className="mb-1.5 block text-xs font-medium text-neutral-300"
          >
            Contraseña
          </label>
          <div className="relative">
            <Lock
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500"
              strokeWidth={1.75}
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
              className="min-h-[44px] w-full rounded-md border border-white/[0.12] bg-[#18181c] py-2 pl-9 pr-11 text-base text-white outline-none transition-colors placeholder:text-neutral-500 focus:border-[#FEC926] dark:border-white/[0.12] dark:bg-[#18181c] dark:text-white dark:focus:border-[#FEC926] sm:text-sm"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-pressed={showPassword}
              aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              className="absolute right-0.5 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {visibleError && (
          <div
            id="login-error-alert"
            role="alert"
            aria-live="polite"
            className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-950/40 px-3 py-2.5 text-xs font-medium text-red-300"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{visibleError}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="group client-action inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-[#FEC926] px-4 py-2.5 text-sm font-semibold text-neutral-950 transition-colors hover:bg-[#f5bf18] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? (
            <span
              className="h-4 w-4 animate-spin rounded-full border-2 border-neutral-950 border-t-transparent"
              aria-label="Iniciando sesión"
            />
          ) : (
            <>
              <span>Ingresar</span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                strokeWidth={2}
                aria-hidden="true"
              />
            </>
          )}
        </button>

        <MicrosoftSignInButton
          returnTo={currentReturnTo}
          disabled={loading}
          forceDark
          onAuthError={setError}
          onAuthSuccess={(tok, usr) => onLoginSuccess?.(tok, usr)}
        />
      </form>
    </TechAuthStage>
  );
}
