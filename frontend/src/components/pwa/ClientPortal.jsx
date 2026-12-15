import React, { useEffect, useState } from 'react';
import MicrosoftSignInButton from '../MicrosoftSignInButton';
import HelpdeskBoard from '../HelpdeskBoard';
import { toApiUrl } from '../../utils/apiBaseUrl';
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
  return <div className="min-h-screen bg-slate-50 dark:bg-neutral-950 text-slate-900 dark:text-white">
    <header className="bg-neutral-950 text-white p-4 flex flex-wrap justify-between gap-3"><b>Mesa de ayuda TI</b><div className="flex items-center gap-4"><span>{session?.user?.nombre}</span>{session?<button onClick={logout}>Cerrar sesión</button>:<button onClick={onBackRole}>Acceso personal TI</button>}</div></header>
    {error&&<p role="alert" className="p-4 text-red-700">{error}</p>}
    {session?.token?<HelpdeskBoard token={session.token} currentUser={session.user}/>:<main className="max-w-md mx-auto mt-16 p-7 rounded-2xl border bg-white dark:bg-neutral-900 space-y-4"><h1 className="text-2xl font-bold">Solicitar soporte</h1><p>Ingresa con tu cuenta corporativa de Microsoft para crear solicitudes para ti o para otra persona y consultar su seguimiento.</p><MicrosoftSignInButton returnTo="/aplicacion"/><p className="text-sm text-slate-500">Si no aparece el acceso Microsoft, TI debe configurar el tenant y el directorio.</p></main>}
  </div>;
}
