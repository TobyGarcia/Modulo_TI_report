import React, { useState } from 'react';
import { Lock, User, KeyRound, AlertCircle, ShieldCheck, ArrowRight, Wrench } from 'lucide-react';
import bgLogin from '../assets/backgrounLog/loginBackground.webp';
import ItzLogo from './ui/ItzLogo';

export default function LoginPage({ onLoginSuccess, onClientAccess, onBackRole, staffLoginRole, isScanAccess }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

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
        className="absolute inset-0 bg-cover bg-center opacity-25 scale-105"
        style={{ backgroundImage: `url(${bgLogin})` }}
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 bg-gradient-to-br from-black/90 via-black/80 to-neutral-950/90"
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
                Gestión TI Corporativa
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
        <div className="md:col-span-7 bg-white p-7 sm:p-10 flex flex-col justify-center">
          <div className="mb-7">
            <h1 className="text-2xl font-extrabold tracking-tight text-black itz-title-rule">
              {title}
            </h1>
            <p className="text-xs sm:text-sm text-neutral-500 mt-3 leading-relaxed">
              {subtitle}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {isScanAccess && (
              <div className="flex items-start gap-2.5 bg-[#FFF9E6] text-neutral-900 p-3.5 rounded-xl text-xs font-medium border border-[#FCE48D]">
                <Lock className="w-4 h-4 shrink-0 text-[#8A6500] mt-0.5" aria-hidden="true" />
                <span>Información protegida del activo: inicia sesión con tu cuenta de TI para consultar la ficha y bitácora.</span>
              </div>
            )}

            {error && (
              <div role="alert" className="flex items-center gap-2.5 bg-red-50 text-red-700 p-3.5 rounded-xl text-xs font-semibold border border-red-200">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label htmlFor="login-username" className="block text-[11px] font-bold text-black uppercase tracking-wider mb-1.5">
                Usuario
              </label>
              <div className="relative">
                <User className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" aria-hidden="true" />
                <input
                  id="login-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ingresa tu usuario"
                  className="itz-input pl-10"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-[11px] font-bold text-black uppercase tracking-wider mb-1.5">
                Contraseña
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" aria-hidden="true" />
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="itz-input pl-10"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="itz-btn-gold w-full py-3 text-sm font-extrabold shadow-sm"
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-black border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <Lock className="w-4 h-4 text-black" aria-hidden="true" />
                  <span>Ingresar al Sistema</span>
                  <ArrowRight className="w-4 h-4 text-black" aria-hidden="true" />
                </>
              )}
            </button>

            {onClientAccess && !isScanAccess && (
              <div className="pt-5 mt-2 border-t border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs text-neutral-500">¿Necesitas reportar una falla?</span>
                <button
                  type="button"
                  onClick={() => {
                    if (onClientAccess) return onClientAccess();
                    const equipmentId = isScanAccess ? window.location.pathname.replace(/^\/scan\//i, '') : '';
                    window.location.href = equipmentId ? `/aplicacion?equipo=${encodeURIComponent(equipmentId)}` : '/aplicacion';
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-black text-white hover:bg-neutral-800 text-xs font-bold transition-colors"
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
                className="w-full text-xs font-semibold text-neutral-600 hover:text-black underline underline-offset-4 pt-1"
              >
                Volver a elegir acceso
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
