import React, { useCallback, useEffect, useState } from 'react';
import MicrosoftSignInButton from '../MicrosoftSignInButton';
import HelpdeskBoard from '../HelpdeskBoard';
import PortalShell from './PortalShell';
import TechAuthStage from '../auth/TechAuthStage';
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
      <TechAuthStage
        title="Mesa de Ayuda"
        footer={
          staffAction ? (
            <button
              type="button"
              onClick={staffAction}
              className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-md text-xs font-medium text-neutral-400 transition-colors hover:bg-white/[0.04] hover:text-white"
            >
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Acceso personal TI</span>
            </button>
          ) : null
        }
      >
        {error && (
          <p
            role="alert"
            aria-live="assertive"
            className="mb-4 rounded-md border border-red-500/30 bg-red-950/40 px-3 py-2.5 text-xs font-medium text-red-300"
          >
            {error}
          </p>
        )}

        <MicrosoftSignInButton
          returnTo="/aplicacion"
          hideDivider
          forceDark
          onAuthError={setError}
          onAuthSuccess={(tok, usr) => {
            const next = { token: tok, user: usr };
            try {
              localStorage.setItem('cliente_pin_session', JSON.stringify(next));
            } catch {}
            setSession(next);
          }}
        />
      </TechAuthStage>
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
