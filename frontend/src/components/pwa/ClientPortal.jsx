import React, { useEffect, useState } from 'react';
import { LogOut } from 'lucide-react';
import ItzLogo from '../ui/ItzLogo';
import MicrosoftSignInButton from '../MicrosoftSignInButton';
import HelpdeskBoard from '../HelpdeskBoard';
import { toApiUrl } from '../../utils/apiBaseUrl';

export default function ClientPortal({ onBackRole }) {
  const [session, setSession] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('cliente_pin_session') || 'null');
    } catch {
      return null;
    }
  });
  const [error, setError] = useState('');

  const logout = () => {
    localStorage.removeItem('cliente_pin_session');
    setSession(null);
  };

  useEffect(() => {
    if (!session?.token) return undefined;
    const validate = async () => {
      try {
        const res = await fetch(toApiUrl('/api/auth/me'), {
          headers: { Authorization: `Bearer ${session.token}` },
          cache: 'no-store'
        });
        if ([401, 403].includes(res.status)) {
          logout();
          setError('Tu sesión expiró o sus permisos cambiaron. Vuelve a ingresar.');
        }
      } catch {
        // Each operation also validates the current account on the server.
      }
    };
    validate();
    const timer = setInterval(validate, 30000);
    return () => clearInterval(timer);
  }, [session?.token]);

  if (!session?.token) {
    return (
      <div className="min-h-screen bg-black relative overflow-hidden flex items-center justify-center p-4">
        <div className="pointer-events-none absolute -top-32 -left-32 w-96 h-96 rounded-full bg-[#FEC926]/10 blur-3xl" aria-hidden="true" />
        <main className="relative z-10 w-full max-w-sm rounded-3xl bg-white border border-[#E5E5E2] border-t-[4px] border-t-[#FEC926] p-7 shadow-2xl space-y-5">
          <div className="text-center space-y-2">
            <div className="flex justify-center pb-1">
              <ItzLogo variant="principal" className="h-11" alt="ITZ Oil & Gas" />
            </div>
            <h1 className="font-extrabold text-xl text-black tracking-tight">Mesa de Ayuda TI</h1>
            <p className="text-xs text-neutral-500">
              Ingresa con tu cuenta corporativa de Microsoft para crear solicitudes y consultar su seguimiento.
            </p>
          </div>
          {error && (
            <p role="alert" className="text-xs bg-red-50 border border-red-200 text-red-700 font-medium p-3 rounded-xl">
              {error}
            </p>
          )}
          <MicrosoftSignInButton
            returnTo="/aplicacion"
            label="Entrar con Microsoft"
            forceLight
            onAuthError={setError}
            onAuthSuccess={(tok, usr) => {
              const next = { token: tok, user: usr };
              try {
                localStorage.setItem('cliente_pin_session', JSON.stringify(next));
              } catch {}
              setSession(next);
            }}
          />
          {onBackRole && (
            <button
              type="button"
              onClick={onBackRole}
              className="w-full text-xs font-semibold text-neutral-500 hover:text-black underline transition-colors"
            >
              Acceso personal TI
            </button>
          )}
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F6F4] text-black pb-12">
      <header className="sticky top-0 z-30 bg-black text-white border-b-[3px] border-[#FEC926] shadow-md">
        <div className="max-w-5xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <ItzLogo variant="blanco" className="h-8 shrink-0" alt="ITZ Oil & Gas" />
            <div className="h-7 w-px bg-white/15 shrink-0 hidden sm:block" />
            <div className="min-w-0">
              <h1 className="font-extrabold text-sm sm:text-base leading-tight tracking-tight break-words">Mesa de Ayuda TI</h1>
              <p className="text-xs font-semibold text-[#FEC926] leading-snug break-words">{session.user?.nombre || 'Empleado'}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="p-2 rounded-xl bg-red-600/90 hover:bg-red-600 text-white transition focus-visible:ring-2 focus-visible:ring-white outline-none"
            title="Cerrar sesión"
            aria-label="Cerrar sesión"
          >
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </header>
      {error && <p role="alert" className="max-w-7xl mx-auto p-4 text-xs font-semibold text-red-700">{error}</p>}
      <HelpdeskBoard token={session.token} currentUser={session.user} />
    </div>
  );
}
