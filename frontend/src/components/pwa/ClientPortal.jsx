import React, { useEffect, useState } from 'react';
import MicrosoftSignInButton from '../MicrosoftSignInButton';
import HelpdeskBoard from '../HelpdeskBoard';
import { toApiUrl } from '../../utils/apiBaseUrl';
import { LogOut } from 'lucide-react';
import logoITZ from '../../assets/logotiposQR/ITZ.png';
export default function ClientPortal({ onBackRole }) {
  const [session,setSession] = useState(()=>{ try { return JSON.parse(localStorage.getItem('cliente_pin_session')||'null'); } catch { return null; } });
  const [error,setError] = useState('');
  const logout = () => { localStorage.removeItem('cliente_pin_session');setSession(null); };
  useEffect(()=>{
    if(!session?.token) return;
    const validate = async()=>{
      try {
        const res = await fetch(toApiUrl('/api/auth/me'),{headers:{Authorization:`Bearer ${session.token}`},cache:'no-store'});
        if([401,403].includes(res.status)){logout();setError('Tu sesión expiró o sus permisos cambiaron. Vuelve a ingresar.');}
      } catch { /* Each operation also validates the current account on the server. */ }
    };
    validate(); const timer=setInterval(validate,30000); return ()=>clearInterval(timer);
  },[session?.token]);
  const initials = String(session?.user?.nombre || 'ITZ').split(/\s+/).filter(Boolean).slice(0,2).map(part => part[0]).join('').toUpperCase();
  return <div className="client-portal-shell min-h-[100dvh] text-slate-900 dark:bg-neutral-950 dark:text-white">
    <a href="#main-content" className="sr-only z-50 rounded bg-amber-400 px-3 py-2 font-semibold text-amber-950 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Saltar al contenido</a>
    <header className="client-portal-nav sticky top-0 z-30 border-b-2 border-amber-400 text-white"><div className="client-nav-inner mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-3 md:px-6 lg:px-8"><div className="flex min-w-0 items-center gap-3"><div className="client-brand-mark"><img src={logoITZ} alt="Logotipo ITZ" /></div><div className="min-w-0 leading-tight"><b className="block truncate text-sm md:text-base">Mesa de ayuda TI</b><span className="block truncate text-[10px] uppercase tracking-[0.16em] text-neutral-400">Soporte TI</span></div></div><div className="flex shrink-0 items-center gap-2 sm:gap-3"><span className="client-nav-status hidden md:inline-flex">Seguro</span>{session?.user?.nombre&&<div className="hidden items-center gap-2 text-right sm:flex"><span className="flex h-9 w-9 items-center justify-center rounded-full border border-amber-300/40 bg-neutral-800 text-xs font-bold text-amber-300">{initials}</span><div><span className="block max-w-[220px] truncate text-xs font-semibold">{session.user.nombre}</span><span className="block text-[10px] text-neutral-400">{session.user.area || 'Cuenta corporativa'}</span></div></div>}{session?<button type="button" onClick={logout} className="client-action inline-flex items-center gap-2 rounded-lg border border-red-300/50 bg-red-500 px-3 py-2 text-xs font-bold text-white hover:bg-red-600" aria-label="Cerrar sesión" title="Cerrar sesión"><LogOut aria-hidden="true" className="h-4 w-4" /><span className="hidden sm:inline">Salir</span></button>:<button type="button" onClick={onBackRole} className="client-action rounded-lg border border-neutral-600 px-3 py-2 text-xs font-semibold hover:bg-neutral-800">Acceso TI</button>}</div></div></header>
    {error&&<p role="alert" aria-live="assertive" className="client-portal-reveal mx-auto max-w-7xl px-4 pt-4 text-sm font-medium text-red-700 md:px-6 lg:px-8">{error}</p>}
    <main id="main-content" className="w-full">{session?.token?<HelpdeskBoard token={session.token} currentUser={session.user}/>:<section className="client-card-hover client-portal-reveal mx-auto mt-12 max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-xl shadow-slate-900/5 dark:border-neutral-800 dark:bg-neutral-900"><div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-400 p-2"><img src={logoITZ} alt="" className="h-full w-full object-contain" aria-hidden="true" /></div><h1 className="text-2xl font-bold tracking-tight">Solicitar soporte</h1><p className="mt-2 text-sm leading-6 text-slate-600 dark:text-neutral-300">Entra con Microsoft para crear y consultar tickets.</p><div className="mt-6"><MicrosoftSignInButton returnTo="/aplicacion" /></div></section>}</main>
  </div>;
}
