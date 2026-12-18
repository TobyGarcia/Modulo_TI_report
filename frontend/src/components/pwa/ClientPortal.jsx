import React, { useCallback, useEffect, useState } from 'react';
import MicrosoftSignInButton from '../MicrosoftSignInButton';
import HelpdeskBoard from '../HelpdeskBoard';
import PortalShell from './PortalShell';
import ItzLogo from '../ui/ItzLogo';
import { toApiUrl } from '../../utils/apiBaseUrl';
import { Inbox, PlusCircle, ShieldCheck } from 'lucide-react';

export default function ClientPortal({ onBackRole, onAdminAccess }) {
  const [session, setSession] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('cliente_pin_session') || 'null');
    } catch {
      return null;
    }
  });
  const [error, setError] = useState('');
  const [section, setSection] = useState('nueva'); // 'nueva' | 'solicitudes'
  const [boardInstance, setBoardInstance] = useState(0);
  const [activeTicketCount, setActiveTicketCount] = useState(0);

  const logout = useCallback(() => {
    localStorage.removeItem('cliente_pin_session');
    setSession(null);
  }, []);

  useEffect(() => {
    if (!session?.token) return undefined;
    const validate = async () => {
      try {
        const res = await fetch(toApiUrl('/api/auth/me'), {
          headers: { Authorization: `Bearer ${session.token}` },
          cache: 'no-store',
        });
        if ([401, 403].includes(res.status)) {
          logout();
          setError('Tu sesión expiró o sus permisos cambiaron. Vuelve a ingresar.');
        }
      } catch {
        /* Each operation also validates the current account on the server. */
      }
    };
    validate();
    const timer = setInterval(validate, 30000);
    return () => clearInterval(timer);
  }, [session?.token, logout]);

  const handleSelectSection = (nextSection) => {
    setSection(nextSection);
    setBoardInstance((n) => n + 1);
  };

  const handleCreatingChange = useCallback((isCreating) => {
    setSection(isCreating ? 'nueva' : 'solicitudes');
  }, []);

  if (!session?.token) {
    const staffAction = onBackRole || onAdminAccess;
    return (
      <div className="client-portal-shell flex min-h-dvh flex-col items-center justify-center px-4 py-10 text-stone-900 dark:text-neutral-100">
        <main
          id="main-content"
          className="client-portal-reveal w-full max-w-md rounded-lg border border-stone-200 bg-white p-7 dark:border-neutral-800 dark:bg-[#141416] sm:p-8"
        >
          <div className="mb-6 flex items-center justify-between border-b border-stone-200 pb-5 dark:border-neutral-800">
            <div>
              <ItzLogo variant="principal" className="h-8 w-auto dark:hidden" alt="ITZ Oil & Gas" />
              <ItzLogo variant="blanco" className="hidden h-8 w-auto dark:block" alt="ITZ Oil & Gas" />
            </div>
            <span className="text-xs font-medium text-stone-500 dark:text-neutral-400">Soporte TI</span>
          </div>

          <h1 className="text-xl font-semibold tracking-tight text-stone-950 dark:text-white">
            Mesa de Ayuda
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-stone-600 dark:text-neutral-400">
            Ingresa con tu cuenta corporativa de Microsoft para crear solicitudes y consultar su seguimiento.
          </p>

          {error && (
            <p
              role="alert"
              aria-live="assertive"
              className="mt-4 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
            >
              {error}
            </p>
          )}

          <div className="mt-6">
            <MicrosoftSignInButton
              returnTo="/aplicacion"
              onAuthError={setError}
              onAuthSuccess={(tok, usr) => {
                const next = { token: tok, user: usr };
                try {
                  localStorage.setItem('cliente_pin_session', JSON.stringify(next));
                } catch {}
                setSession(next);
              }}
            />
          </div>

          {staffAction && (
            <div className="mt-6 border-t border-stone-200 pt-4 text-center dark:border-neutral-800">
              <button
                type="button"
                onClick={staffAction}
                className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-stone-500 transition-colors hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white"
              >
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Acceso personal TI</span>
              </button>
            </div>
          )}
        </main>
      </div>
    );
  }

  const navItems = [
    { id: 'nueva', label: 'Nueva solicitud', shortLabel: 'Nueva', icon: PlusCircle },
    { id: 'solicitudes', label: 'Mis solicitudes', shortLabel: 'Solicitudes', count: activeTicketCount, icon: Inbox },
  ];

  return (
    <PortalShell
      portalLabel="Mesa de Ayuda"
      portalSubtitle="Soporte TI"
      navItems={navItems}
      activeId={section}
      onSelect={handleSelectSection}
      userName={session.user?.nombre || 'Colaborador'}
      userSubtitle={session.user?.puesto || session.user?.area || 'Empleado'}
      onLogout={logout}
      topNotice={
        error ? (
          <div
            role="alert"
            aria-live="assertive"
            className="border-b border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-200"
          >
            <div className="mx-auto max-w-[1680px]">{error}</div>
          </div>
        ) : null
      }
    >
      <HelpdeskBoard
        key={`client-${boardInstance}`}
        token={session.token}
        currentUser={session.user}
        embedded
        title="Mis solicitudes"
        initialCreating={section === 'nueva'}
        onCreatingChange={handleCreatingChange}
        onTicketsCountChange={setActiveTicketCount}
      />
    </PortalShell>
  );
}
