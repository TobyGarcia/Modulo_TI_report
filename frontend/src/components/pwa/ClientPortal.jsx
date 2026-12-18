import React, { useEffect, useState } from 'react';
import MicrosoftSignInButton from '../MicrosoftSignInButton';
import HelpdeskBoard from '../HelpdeskBoard';
import { toApiUrl } from '../../utils/apiBaseUrl';
import { LogOut } from 'lucide-react';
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
  return <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-neutral-950 dark:text-white">
    <header className="sticky top-0 z-30 border-b-2 border-amber-400 bg-neutral-950 text-white shadow-sm"><div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-4 py-3 md:px-6"><div className="flex items-center gap-3"><div className="flex h-9 w-9 items-center justify-center rounded bg-amber-400 font-bold text-amber-950">ITZ</div><div className="leading-tight"><b className="block text-sm md:text-base">Mesa de ayuda TI</b><span className="text-[10px] uppercase tracking-wide text-neutral-400">ITZAMNA OIL &amp; GAS</span></div></div><div className="flex items-center gap-3">{session?.user?.nombre&&<div className="hidden items-center gap-2 text-right sm:flex"><span className="flex h-8 w-8 items-center justify-center rounded-full border border-neutral-700 bg-neutral-800 text-xs font-bold text-amber-300">{initials}</span><div><span className="block max-w-[220px] truncate text-xs font-semibold">{session.user.nombre}</span><span className="block text-[10px] text-neutral-400">{session.user.area || 'Cuenta corporativa'}</span></div></div>}{session?<button type="button" onClick={logout} className="inline-flex min-h-9 items-center gap-2 rounded border border-red-400/60 bg-red-500 px-3 py-2 text-xs font-bold text-white hover:bg-red-600" aria-label="Cerrar sesión"><LogOut aria-hidden="true" className="h-4 w-4" />Cerrar sesión</button>:<button type="button" onClick={onBackRole} className="rounded border border-neutral-600 px-3 py-2 text-xs font-semibold hover:bg-neutral-800">Acceso personal TI</button>}</div></div></header>
    {error&&<p role="alert" className="p-4 text-red-700">{error}</p>}
    {session?.token?<HelpdeskBoard token={session.token} currentUser={session.user}/>:<main className="max-w-md mx-auto mt-16 p-7 rounded-2xl border bg-white dark:bg-neutral-900 space-y-4"><h1 className="text-2xl font-bold">Solicitar soporte</h1><p>Ingresa con tu cuenta corporativa de Microsoft para crear solicitudes para ti o para otra persona y consultar su seguimiento.</p><MicrosoftSignInButton returnTo="/aplicacion"/><p className="text-sm text-slate-500">Si no aparece el acceso Microsoft, TI debe configurar el tenant y el directorio.</p></main>}
  </div>;
}
