import React, { useEffect, useState } from 'react';
import MicrosoftSignInButton from '../MicrosoftSignInButton';
import HelpdeskBoard from '../HelpdeskBoard';
import { toApiUrl } from '../../utils/apiBaseUrl';
import { LogOut } from 'lucide-react';
import ItzLogo from '../ui/ItzLogo';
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
  return <div className="client-portal-shell min-h-[100dvh] text-slate-900 dark:bg-neutral-950 dark:text-white">
    <a href="#main-content" className="sr-only z-50 rounded bg-amber-400 px-3 py-2 font-semibold text-amber-950 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Saltar al contenido</a>
    <header className="client-portal-nav sticky top-0 z-30 border-b border-white/10 text-white"><div className="client-nav-inner mx-auto flex h-14 w-full max-w-[1800px] items-center justify-between gap-4 px-4 md:px-6 lg:px-8"><div className="flex min-w-0 items-center gap-3"><ItzLogo variant="blanco" className="h-7 w-auto sm:h-8" alt="ITZ Oil & Gas" /><span className="h-5 w-px shrink-0 bg-white/15" aria-hidden="true" /><div className="min-w-0 leading-tight"><b className="block truncate text-sm md:text-base">Mesa de ayuda</b><span className="block truncate text-[10px] uppercase tracking-[0.16em] text-neutral-400">Soporte TI</span></div></div><div className="flex min-w-0 shrink-0 items-center gap-2 sm:gap-3">{session?.user?.nombre&&<div className="min-w-0 max-w-[46vw] text-right"><span className="block truncate text-xs font-semibold sm:text-sm">{session.user.nombre}</span><span className="block truncate text-[10px] text-neutral-400">{session.user.puesto || 'Sin cargo'}</span></div>}{session?<button type="button" onClick={logout} className="client-action inline-flex h-9 w-9 items-center justify-center rounded-md text-neutral-400 hover:bg-red-500/15 hover:text-red-300" aria-label="Cerrar sesión" title="Cerrar sesión"><LogOut aria-hidden="true" className="h-4 w-4" /></button>:<button type="button" onClick={onBackRole} className="client-action rounded-md border border-neutral-600 px-3 py-1.5 text-xs font-semibold hover:bg-neutral-800">Acceso TI</button>}</div></div></header>
    {error&&<p role="alert" aria-live="assertive" className="client-portal-reveal mx-auto max-w-[1800px] px-4 pt-4 text-sm font-medium text-red-700 md:px-6 lg:px-8">{error}</p>}
    <main id="main-content" className="w-full">{session?.token?<HelpdeskBoard token={session.token} currentUser={session.user}/>:<section className="client-card-hover client-portal-reveal mx-auto mt-12 max-w-md rounded-xl border border-stone-200 bg-white p-7 shadow-sm dark:border-neutral-800 dark:bg-[#141416]"><div className="mb-5"><ItzLogo variant="principal" className="h-10 w-auto dark:hidden" alt="ITZ Oil & Gas" /><ItzLogo variant="blanco" className="hidden h-10 w-auto dark:block" alt="ITZ Oil & Gas" /></div><h1 className="text-2xl font-bold tracking-tight">Solicitar soporte</h1><p className="mt-2 text-sm leading-6 text-slate-600 dark:text-neutral-300">Entra con Microsoft para crear y consultar tickets.</p><div className="mt-6"><MicrosoftSignInButton returnTo="/aplicacion" /></div></section>}</main>
  </div>;
}
