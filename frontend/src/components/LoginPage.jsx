import React, { useState } from 'react';
import { Lock, User, AlertCircle, ArrowRight, Database } from 'lucide-react';

import bgLogin from '../assets/backgrounLog/loginBackground.jpg';
import logoITZ from '../assets/logotiposQR/ITZ.png';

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

  const roleEyebrow = isScanAccess
    ? 'ESCANEO QR PROTEGIDO'
    : staffLoginRole === 'tecnico'
      ? 'ACCESO TÉCNICO TI'
      : staffLoginRole === 'admin'
        ? 'ACCESO ADMINISTRADOR'
        : 'ACCESO EJECUTIVO';

  const roleTitle = staffLoginRole === 'tecnico'
    ? 'Portal Técnico TI'
    : staffLoginRole === 'admin'
      ? 'Administración TI'
      : 'Gestión de Recursos TI';

  const roleSubtitle = isScanAccess
    ? 'Se requieren credenciales de TI para consultar la ficha técnica del equipo.'
    : 'Ingresa a la plataforma para administrar activos, colaboradores, catálogos y trazabilidad.';

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 dark:bg-neutral-950">
      {/* Panel Izquierdo: Identidad y Propuesta de Valor */}
      <div className="hidden lg:flex lg:w-[56%] relative overflow-hidden bg-gradient-to-br from-[#062632] via-[#093240] to-[#041921] text-white p-10 xl:p-14 flex-col justify-between">
        <div
          className="absolute inset-0 bg-cover bg-center opacity-10 pointer-events-none"
          style={{ backgroundImage: `url(${bgLogin})` }}
        />
        <div className="relative z-10 flex items-center gap-3.5">
          <div className="bg-white dark:bg-white px-2.5 py-1.5 rounded-xl shadow-sm flex items-center justify-center h-10">
            <img src={logoITZ} alt="Logo ITZ" className="max-h-full w-auto object-contain" />
          </div>
          <div>
            <p className="text-sm font-bold tracking-tight text-white leading-tight">Recursos TI</p>
            <p className="text-[10px] font-bold tracking-[0.2em] uppercase text-cyan-300/90 mt-0.5">
              Gestión Corporativa
            </p>
          </div>
        </div>

        <div className="relative z-10 max-w-xl space-y-6 my-auto pt-12">
          <div className="space-y-3">
            <p className="text-[11px] font-bold tracking-[0.18em] uppercase text-cyan-300/90">
              Administración de Activos TI
            </p>
            <h2 className="text-4xl xl:text-[2.75rem] font-black tracking-tight leading-[1.08] uppercase text-white">
              Control, trazabilidad y soporte para tu operación.
            </h2>
            <p className="text-sm xl:text-base text-slate-300 leading-relaxed max-w-lg">
              Consulta inventario, asignaciones, mantenimientos y responsables desde una plataforma CMDB centralizada.
            </p>
          </div>

          <div className="rounded-xl border border-white/15 bg-white/[0.04] backdrop-blur-sm p-4 flex items-center gap-3.5 max-w-md">
            <div className="p-2.5 rounded-lg bg-cyan-400/10 border border-cyan-400/20 text-cyan-300 shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-white">Inventario confiable</p>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Asignaciones · Bitácoras · Catálogos maestros
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-[11px] text-slate-400/80 font-mono">
          Sistema QR ITZ · Plataforma CMDB
        </div>
      </div>

      {/* Panel Derecho: Tarjeta de Inicio de Sesión */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 bg-slate-50 dark:bg-neutral-950">
        <div className="w-full max-w-md bg-white dark:bg-neutral-900 rounded-2xl shadow-xl border border-slate-200/80 dark:border-neutral-800 p-7 sm:p-8 space-y-5">
          {/* Logo y Título */}
          <div className="space-y-3">
            <div className="bg-white dark:bg-white inline-flex items-center justify-center rounded-xl p-1.5 h-12 border border-slate-100">
              <img src={logoITZ} alt="Logo ITZ" className="max-h-full w-auto object-contain" />
            </div>
            <div>
              <p className="text-[11px] font-extrabold tracking-[0.14em] uppercase text-teal-600 dark:text-teal-400">
                {roleEyebrow}
              </p>
              <h1 className="text-2xl font-extrabold text-slate-900 dark:text-neutral-100 tracking-tight mt-0.5">
                {roleTitle}
              </h1>
              <p className="text-xs text-slate-500 dark:text-neutral-400 mt-1 leading-relaxed">
                {roleSubtitle}
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {isScanAccess && (
              <div className="flex items-center gap-2 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 p-3 rounded-xl text-xs font-semibold border border-amber-200 dark:border-amber-800">
                <Lock className="w-4 h-4 shrink-0 text-[#c68a1d]" />
                <span>Información sensible de equipo: solo el personal técnico de TI puede consultar los detalles tras autenticarse.</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                Usuario
              </label>
              <div className="relative">
                <User className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="ej. admin"
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-700 text-slate-900 dark:text-neutral-100 rounded-xl text-sm font-medium focus:ring-2 focus:ring-teal-500 focus:border-teal-600 focus:bg-white dark:focus:bg-neutral-900 outline-none transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                Contraseña
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-700 text-slate-900 dark:text-neutral-100 rounded-xl text-sm font-medium focus:ring-2 focus:ring-teal-500 focus:border-teal-600 focus:bg-white dark:focus:bg-neutral-900 outline-none transition"
                />
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-center gap-2 bg-cyan-50 dark:bg-red-950/50 text-slate-800 dark:text-red-300 p-3 rounded-xl text-xs font-semibold border border-cyan-200 dark:border-red-800"
              >
                <AlertCircle className="w-4 h-4 shrink-0 text-teal-700 dark:text-red-400" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[#0d9488] hover:bg-[#0f766e] text-white font-bold rounded-xl shadow-md shadow-teal-900/10 transition duration-200 text-sm disabled:opacity-60"
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>Entrar</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            {onClientAccess && !isScanAccess && (
              <div className="pt-3 border-t border-slate-100 dark:border-neutral-800 text-center">
                <p className="text-[11px] text-slate-500 dark:text-neutral-400 mb-1.5">
                  ¿Eres cliente y quieres reportar una falla?
                </p>
                <button
                  type="button"
                  onClick={() => {
                    if (onClientAccess) return onClientAccess();
                    const equipmentId = isScanAccess ? window.location.pathname.replace(/^\/scan\//i, '') : '';
                    window.location.href = equipmentId ? `/aplicacion?equipo=${encodeURIComponent(equipmentId)}` : '/aplicacion';
                  }}
                  className="text-xs font-bold text-teal-700 dark:text-teal-400 hover:underline"
                >
                  Entrar con PIN de cliente
                </button>
              </div>
            )}

            {onBackRole && (
              <button
                type="button"
                onClick={onBackRole}
                className="w-full text-xs font-bold text-slate-500 dark:text-neutral-400 hover:text-slate-700 dark:hover:text-neutral-200 underline"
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
