import React, { useCallback, useEffect, useRef, useState } from 'react';
import HelpdeskBoard from '../HelpdeskBoard';
import PortalShell from './PortalShell';
import {
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock,
  Inbox,
  Monitor,
  QrCode,
  Search,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import ScanResultView from '../ScanResultView';
import { unlockAudio } from '../../utils/voiceNotifier';
import { toApiUrl } from '../../utils/apiBaseUrl';

async function playBeep() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    await context.resume();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.1, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.16);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.onended = () => context.close();
    oscillator.start();
    oscillator.stop(context.currentTime + 0.16);
  } catch {
    /* El navegador puede bloquear audio sin interacción. */
  }
}

const triggerSystemTicketNotification = async (freshNotifications) => {
  const folios = freshNotifications.map((n) => n.folio).filter(Boolean);
  const assigned = freshNotifications.some((n) => n.tipo === 'ticket_asignado');
  const title = freshNotifications.length === 1
    ? `${assigned ? 'Ticket asignado' : 'Nuevo ticket'} ${folios[0] || ''}`.trim()
    : `${freshNotifications.length} avisos de tickets`;
  const body = folios.length
    ? `Folios: ${folios.join(', ')}. Toca para revisar.`
    : 'Hay tickets por revisar.';

  if (window.SistemaQrAndroid?.notifyNewTicket) {
    window.SistemaQrAndroid.notifyNewTicket(title, body);
    return;
  }

  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

  try {
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (reg?.showNotification) {
      await reg.showNotification(title, { body, tag: 'nuevo-ticket-pool', renotify: true });
      return;
    }
    new Notification(title, { body, tag: 'nuevo-ticket-pool' });
  } catch {
    // Algunos navegadores móviles restringen Notification() fuera de Service Worker.
  }
};

export default function TechnicianPortal({ token, currentUser, onLogout, onOpenQrScanner }) {
  const [ticketCounts, setTicketCounts] = useState({ activos: 0, mios: 0 });
  const [tab, setTab] = useState('pool');
  const [unreadNotifs, setUnreadNotifs] = useState([]);
  const [alertNotifs, setAlertNotifs] = useState([]);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [baseInfo, setBaseInfo] = useState({ base_id: null, base_nombre: null });
  const [baseEquipos, setBaseEquipos] = useState([]);
  const [equiposLoading, setEquiposLoading] = useState(false);
  const [equiposSearch, setEquiposSearch] = useState('');
  const [selectedEquipmentId, setSelectedEquipmentId] = useState(null);
  const [scheduledMantenimientos, setScheduledMantenimientos] = useState([]);
  const [mantenimientosLoading, setMantenimientosLoading] = useState(false);
  const [mantenimientosSearch, setMantenimientosSearch] = useState('');
  const [notifPermission, setNotifPermission] = useState(() => (
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  ));
  const seenNotifIdsRef = useRef(new Set());
  const isNativeAndroid = Boolean(typeof window !== 'undefined' && window.SistemaQrAndroid);

  const loadScheduledMantenimientos = useCallback(async ({ silent = false } = {}) => {
    if (!token) return;
    if (!silent) setMantenimientosLoading(true);
    try {
      const res = await fetch('/api/mantenimientos?estado=programado', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const items = Array.isArray(data) ? data : [];
        items.sort((a, b) => new Date(a.fecha_programada || 0) - new Date(b.fecha_programada || 0));
        setScheduledMantenimientos(items);
      }
    } catch {
      // Ignorar errores temporales al consultar mantenimientos programados.
    } finally {
      if (!silent) setMantenimientosLoading(false);
    }
  }, [token]);

  const loadBaseEquipos = useCallback(async ({ silent = false } = {}) => {
    if (!token) return;
    if (!silent) setEquiposLoading(true);
    try {
      const res = await fetch('/api/equipos/tecnico/mi-base', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setBaseInfo({ base_id: data.base_id || null, base_nombre: data.base_nombre || null });
        setBaseEquipos(Array.isArray(data.equipos) ? data.equipos : []);
      }
    } catch {
      // Ignorar errores temporales al consultar equipos de la base.
    } finally {
      if (!silent) setEquiposLoading(false);
    }
  }, [token]);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const countsRes = await fetch('/api/mesa/resumen', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (countsRes.ok) setTicketCounts(await countsRes.json());
    } catch {
      // Ignorar errores temporales al consultar contadores.
    }
  }, [token]);

  const checkNotifications = useCallback(async () => {
    if (!token) return;
    try {
      const response = await fetch('/api/tickets/tecnico/notificaciones', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) return;
      const data = await response.json();
      const unread = Array.isArray(data) ? data.filter((n) => !n.leida) : [];
      setUnreadNotifs(unread);

      const fresh = unread.filter((n) => !seenNotifIdsRef.current.has(n.id));
      unread.forEach((n) => seenNotifIdsRef.current.add(n.id));

      if (fresh.length > 0) {
        setAlertNotifs(unread);
        load();
        if (!window.SistemaQrAndroid) playBeep();
        navigator.vibrate?.([250, 120, 250]);
        triggerSystemTicketNotification(fresh);
      }
    } catch {
      // Ignorar fallos temporales de red en sondeo en segundo plano.
    }
  }, [token, load]);

  useEffect(() => {
    seenNotifIdsRef.current = new Set();
    setUnreadNotifs([]);
    setAlertNotifs([]);
    if (!token) return undefined;

    try {
      const resolvedPath = toApiUrl('/api/tickets/tecnico/notificaciones');
      const notificationsUrl = /^https?:\/\//i.test(resolvedPath)
        ? resolvedPath
        : new URL(resolvedPath, window.location.origin).href;
      window.SistemaQrAndroid?.startBackgroundTicketPolling?.(notificationsUrl, token);
    } catch {
      // Ignorar si no es posible iniciar el sondeo en segundo plano.
    }

    load();
    loadBaseEquipos({ silent: true });
    loadScheduledMantenimientos({ silent: true });
    checkNotifications();

    const pollId = setInterval(() => {
      load();
      checkNotifications();
    }, 15000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        load();
        checkNotifications();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      clearInterval(pollId);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [token, load, loadBaseEquipos, loadScheduledMantenimientos, checkNotifications]);

  useEffect(() => {
    const handleUnlock = async () => {
      const unlocked = await unlockAudio();
      if (unlocked) {
        setAudioUnlocked(true);
        window.removeEventListener('pointerdown', handleUnlock);
        window.removeEventListener('keydown', handleUnlock);
      }
    };
    window.addEventListener('pointerdown', handleUnlock);
    window.addEventListener('keydown', handleUnlock);
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
  }, []);

  const enableAlertsAndSound = async () => {
    const unlocked = await unlockAudio();
    setAudioUnlocked(unlocked);
    await playBeep();
    navigator.vibrate?.(120);

    if (window.SistemaQrAndroid?.requestNotificationPermission) {
      window.SistemaQrAndroid.requestNotificationPermission();
      return;
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        const perm = await Notification.requestPermission();
        setNotifPermission(perm);
      } catch {
        // Ignorar si el navegador bloquea la solicitud.
      }
    }
  };

  const markNotificationsRead = async (switchToTickets = false) => {
    if (switchToTickets) {
      setSelectedEquipmentId(null);
      setTab(alertNotifs.some((n) => n.tipo === 'ticket_asignado') ? 'mine' : 'pool');
    }
    setAlertNotifs([]);
    setUnreadNotifs([]);
    try {
      await fetch('/api/tickets/tecnico/notificaciones/leidas', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // El estado local ya se limpió; el siguiente sondeo sincroniza.
    }
    load();
  };

  const handleBellClick = async () => {
    if (showActivateBtn) {
      await enableAlertsAndSound();
    }
    if (unreadNotifs.length > 0) {
      await markNotificationsRead(true);
    }
  };

  const handleLogout = useCallback(() => {
    try {
      window.SistemaQrAndroid?.stopBackgroundTicketPolling?.();
    } catch {
      // Ignorar si el puente nativo no está disponible.
    }
    onLogout?.();
  }, [onLogout]);

  if (!token) {
    return (
      <div className="min-h-dvh grid place-items-center bg-[#111112] text-white">
        <Wrench className="h-9 w-9 text-[#FEC926]" aria-hidden="true" />
      </div>
    );
  }

  const showActivateBtn = !audioUnlocked || (!isNativeAndroid && notifPermission === 'default');
  const alertFolios = alertNotifs.map((n) => n.folio).filter(Boolean);
  const hasAssignedAlert = alertNotifs.some((n) => n.tipo === 'ticket_asignado');

  const filteredBaseEquipos = baseEquipos.filter((eq) => {
    const term = equiposSearch.trim().toLowerCase();
    if (!term) return true;
    return [eq.hostname, eq.serial, eq.marca, eq.modelo, eq.area, eq.personal_asignado, eq.empleado_nombre]
      .filter(Boolean)
      .some((val) => String(val).toLowerCase().includes(term));
  });

  const filteredMantenimientos = scheduledMantenimientos.filter((m) => {
    const term = mantenimientosSearch.trim().toLowerCase();
    if (!term) return true;
    return [
      m.hostname,
      m.serial,
      m.marca,
      m.modelo,
      m.equipo_personal_asignado,
      m.equipo_area,
      m.tecnico_nombre,
      m.tipo_mantenimiento,
    ]
      .filter(Boolean)
      .some((val) => String(val).toLowerCase().includes(term));
  });

  const navItems = [
    { id: 'pool', label: 'Mesa de trabajo', shortLabel: 'Mesa', count: ticketCounts.activos, icon: Inbox },
    { id: 'mine', label: 'Mis tickets', shortLabel: 'Mis tickets', count: ticketCounts.mios, icon: UserCheck },
    { id: 'equipos', label: 'Equipos', shortLabel: 'Equipos', count: baseEquipos.length, icon: Monitor },
    { id: 'mantenimientos', label: 'Mantenimientos', shortLabel: 'Agenda', count: scheduledMantenimientos.length, icon: CalendarClock },
  ];

  const selectTab = (nextTab) => {
    setSelectedEquipmentId(null);
    setTab(nextTab);
    if (nextTab === 'equipos') {
      loadBaseEquipos({ silent: true });
    } else if (nextTab === 'mantenimientos') {
      loadScheduledMantenimientos({ silent: true });
    }
  };

  const bellTitle = unreadNotifs.length > 0
    ? `${unreadNotifs.length} alerta${unreadNotifs.length === 1 ? '' : 's'} nueva${unreadNotifs.length === 1 ? '' : 's'} · Ver tickets`
    : 'Activar alertas y sonido';

  const topNotice = alertNotifs.length > 0 ? (
    <div
      role="alert"
      className="border-b border-amber-200/80 bg-[#FFFDF4] dark:border-amber-500/20 dark:bg-[#19160E]"
    >
      <div className="mx-auto flex w-full max-w-[1800px] flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 text-xs sm:px-5 lg:px-6 xl:px-8">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#D99B00] dark:bg-[#FEC926]" aria-hidden="true" />
          <p className="min-w-0 truncate text-stone-800 dark:text-neutral-200">
            <span className="font-semibold">
              {hasAssignedAlert ? 'Ticket asignado' : 'Nuevo ticket'}
            </span>
            {alertFolios.length > 0 && (
              <span className="ml-2 hidden font-mono text-[11px] text-stone-600 dark:text-neutral-400 sm:inline">
                {alertFolios.join(', ')}
              </span>
            )}
            {alertFolios.length > 0 && (
              <span className="ml-1.5 font-mono text-[11px] text-stone-600 dark:text-neutral-400 sm:hidden">
                ({alertFolios.length})
              </span>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => markNotificationsRead(true)}
            className="cursor-pointer whitespace-nowrap font-semibold text-[#855C00] underline decoration-[#855C00]/40 underline-offset-4 transition-colors hover:text-stone-950 dark:text-[#FEC926] dark:decoration-[#FEC926]/40 dark:hover:text-amber-200"
          >
            {hasAssignedAlert ? 'Ver mis tickets' : 'Ver mesa'}
          </button>
          <button
            type="button"
            onClick={() => markNotificationsRead(false)}
            aria-label="Descartar aviso"
            title="Descartar aviso"
            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-stone-500 transition-colors hover:bg-black/5 hover:text-stone-900 dark:text-neutral-400 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <PortalShell
      portalLabel="Mesa de Ayuda"
      portalSubtitle={baseInfo.base_nombre || 'Técnico TI'}
      navItems={navItems}
      activeId={tab}
      onSelect={selectTab}
      userName={currentUser?.nombre || 'Personal de TI'}
      userSubtitle={baseInfo.base_nombre ? `Base ${baseInfo.base_nombre}` : 'Soporte TI'}
      onLogout={handleLogout}
      showBell={unreadNotifs.length > 0 || showActivateBtn}
      bellCount={unreadNotifs.length}
      bellTitle={bellTitle}
      onBellClick={handleBellClick}
      onOpenQrScanner={onOpenQrScanner}
      topNotice={topNotice}
    >
      {selectedEquipmentId ? (
        <ScanResultView
          embedded
          equipmentId={selectedEquipmentId}
          token={token}
          currentUser={currentUser}
          onLogout={handleLogout}
          onBack={() => {
            setSelectedEquipmentId(null);
            loadBaseEquipos({ silent: true });
            loadScheduledMantenimientos({ silent: true });
          }}
        />
      ) : tab === 'equipos' ? (
        <section className="client-portal-reveal overflow-hidden rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416]">
          <header className="flex flex-col gap-3 border-b border-stone-200 px-5 py-4 dark:border-neutral-800 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h1 className="text-base font-semibold tracking-tight text-stone-950 dark:text-white">
                Equipos de cómputo
              </h1>
              <span className="font-mono text-xs tabular-nums text-stone-500 dark:text-neutral-400">
                {filteredBaseEquipos.length}
                {baseInfo.base_nombre ? ` · ${baseInfo.base_nombre}` : ''}
              </span>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Buscar equipos"
                  value={equiposSearch}
                  onChange={(e) => setEquiposSearch(e.target.value)}
                  placeholder="Buscar hostname, serie o usuario..."
                  className="w-full rounded-md border border-stone-300 bg-white py-1.5 pl-8 pr-3 text-sm text-stone-900 outline-none transition-colors placeholder:text-stone-400 focus:border-stone-900 dark:border-neutral-700 dark:bg-[#1b1b1e] dark:text-white dark:focus:border-[#FEC926]"
                />
              </div>
              {onOpenQrScanner && (
                <button
                  type="button"
                  onClick={onOpenQrScanner}
                  className="client-action inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md bg-[#111112] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-stone-800 dark:bg-[#FEC926] dark:text-neutral-950 dark:hover:bg-[#eab515]"
                >
                  <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Escanear QR</span>
                </button>
              )}
            </div>
          </header>

          {equiposLoading ? (
            <div className="px-5 py-10 text-center text-sm text-stone-500 dark:text-neutral-400">
              Cargando equipos…
            </div>
          ) : filteredBaseEquipos.length === 0 ? (
            <div className="px-5 py-12 text-center text-sm text-stone-500 dark:text-neutral-400">
              {baseInfo.base_id === null && currentUser?.role === 'tecnico'
                ? 'Tu usuario aún no tiene una base asignada.'
                : 'No hay equipos que coincidan con la búsqueda.'}
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 bg-stone-50/70 text-xs font-medium text-stone-500 dark:border-neutral-800 dark:bg-white/[0.02] dark:text-neutral-400">
                      <th className="px-5 py-2.5 font-medium">Equipo</th>
                      <th className="px-4 py-2.5 font-medium">Serie</th>
                      <th className="px-4 py-2.5 font-medium">Modelo</th>
                      <th className="px-4 py-2.5 font-medium">Asignado</th>
                      <th className="px-4 py-2.5 font-medium">Estado</th>
                      <th className="w-10 px-4 py-2.5"><span className="sr-only">Abrir</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-neutral-800/80">
                    {filteredBaseEquipos.map((eq) => (
                      <tr
                        key={eq.id}
                        onClick={() => setSelectedEquipmentId(eq.id)}
                        className="cursor-pointer transition-colors hover:bg-stone-50 dark:hover:bg-white/[0.03]"
                      >
                        <td className="whitespace-nowrap px-5 py-3 font-medium text-stone-950 dark:text-white">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedEquipmentId(eq.id);
                            }}
                            className="cursor-pointer text-left hover:underline"
                          >
                            {eq.hostname || eq.modelo || `Equipo #${eq.id}`}
                          </button>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-stone-600 dark:text-neutral-400">
                          {eq.serial || 'Sin serie'}
                        </td>
                        <td className="px-4 py-3 text-stone-700 dark:text-neutral-300">
                          {[eq.marca, eq.modelo].filter(Boolean).join(' ') || '—'}
                        </td>
                        <td className="px-4 py-3 text-stone-700 dark:text-neutral-300">
                          <span>{eq.empleado_nombre || eq.personal_asignado || 'Resguardo'}</span>
                          {eq.area && <span className="text-stone-400 dark:text-neutral-500"> · {eq.area}</span>}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 dark:text-neutral-300">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} aria-hidden="true" />
                            {eq.estado_nombre || 'Activo'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right text-stone-400">
                          <ChevronRight className="ml-auto h-4 w-4" aria-hidden="true" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="divide-y divide-stone-100 dark:divide-neutral-800 md:hidden">
                {filteredBaseEquipos.map((eq) => (
                  <li key={eq.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedEquipmentId(eq.id)}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-stone-50 dark:hover:bg-white/[0.03]"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-semibold text-stone-950 dark:text-white">
                            {eq.hostname || eq.modelo || `Equipo #${eq.id}`}
                          </span>
                          <span className="shrink-0 text-xs text-stone-500 dark:text-neutral-400">
                            · {eq.estado_nombre || 'Activo'}
                          </span>
                        </div>
                        <p className="truncate font-mono text-xs text-stone-500 dark:text-neutral-400">
                          {eq.serial || 'Sin serie'} · {[eq.marca, eq.modelo].filter(Boolean).join(' ')}
                        </p>
                        <p className="truncate text-xs text-stone-600 dark:text-neutral-300">
                          {eq.empleado_nombre || eq.personal_asignado || 'Resguardo'}
                          {eq.area ? ` · ${eq.area}` : ''}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-stone-400" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      ) : tab === 'mantenimientos' ? (
        <section className="client-portal-reveal overflow-hidden rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416]">
          <header className="flex flex-col gap-3 border-b border-stone-200 px-5 py-4 dark:border-neutral-800 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h1 className="text-base font-semibold tracking-tight text-stone-950 dark:text-white">
                Mantenimientos programados
              </h1>
              <span className="font-mono text-xs tabular-nums text-stone-500 dark:text-neutral-400">
                {filteredMantenimientos.length}
              </span>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" aria-hidden="true" />
              <input
                type="search"
                aria-label="Buscar mantenimientos"
                value={mantenimientosSearch}
                onChange={(e) => setMantenimientosSearch(e.target.value)}
                placeholder="Buscar equipo, serie o área..."
                className="w-full rounded-md border border-stone-300 bg-white py-1.5 pl-8 pr-3 text-sm text-stone-900 outline-none transition-colors placeholder:text-stone-400 focus:border-stone-900 dark:border-neutral-700 dark:bg-[#1b1b1e] dark:text-white dark:focus:border-[#FEC926]"
              />
            </div>
          </header>

          {mantenimientosLoading ? (
            <div className="px-5 py-10 text-center text-sm text-stone-500 dark:text-neutral-400">
              Cargando mantenimientos…
            </div>
          ) : filteredMantenimientos.length === 0 ? (
            <div className="px-5 py-12 text-center text-sm text-stone-500 dark:text-neutral-400">
              No hay mantenimientos programados pendientes.
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 bg-stone-50/70 text-xs font-medium text-stone-500 dark:border-neutral-800 dark:bg-white/[0.02] dark:text-neutral-400">
                      <th className="px-5 py-2.5 font-medium">Fecha</th>
                      <th className="px-4 py-2.5 font-medium">Equipo</th>
                      <th className="px-4 py-2.5 font-medium">Tipo</th>
                      <th className="px-4 py-2.5 font-medium">Responsable</th>
                      <th className="px-4 py-2.5 font-medium">Técnico</th>
                      <th className="w-10 px-4 py-2.5"><span className="sr-only">Abrir</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-neutral-800/80">
                    {filteredMantenimientos.map((m) => {
                      const fecha = m.fecha_programada
                        ? new Date(m.fecha_programada).toLocaleDateString('es-MX', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })
                        : 'Sin fecha';
                      return (
                        <tr
                          key={m.id}
                          onClick={() => m.equipo_id && setSelectedEquipmentId(m.equipo_id)}
                          className="cursor-pointer transition-colors hover:bg-stone-50 dark:hover:bg-white/[0.03]"
                        >
                          <td className="whitespace-nowrap px-5 py-3 text-xs font-medium tabular-nums text-stone-700 dark:text-neutral-300">
                            <span className="inline-flex items-center gap-1.5">
                              <Clock className="h-3.5 w-3.5 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                              {fecha}
                              {m.turno && <span className="text-stone-400 dark:text-neutral-500"> · {m.turno}</span>}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (m.equipo_id) setSelectedEquipmentId(m.equipo_id);
                              }}
                              className="cursor-pointer whitespace-nowrap text-left font-medium text-stone-950 hover:underline dark:text-white"
                            >
                              {m.hostname || m.modelo || `Equipo #${m.equipo_id}`}
                            </button>
                            <div className="font-mono text-xs text-stone-500 dark:text-neutral-400">
                              {m.serial || 'Sin serie'} · {[m.marca, m.modelo].filter(Boolean).join(' ')}
                            </div>
                          </td>
                          <td className="px-4 py-3 capitalize text-stone-700 dark:text-neutral-300">
                            {m.tipo_mantenimiento || 'Preventivo'}
                          </td>
                          <td className="px-4 py-3 text-stone-700 dark:text-neutral-300">
                            {m.equipo_personal_asignado || 'Resguardo'}
                            {m.equipo_area && <span className="text-stone-400 dark:text-neutral-500"> · {m.equipo_area}</span>}
                          </td>
                          <td className="px-4 py-3 text-stone-600 dark:text-neutral-400">
                            {m.tecnico_nombre || 'Sin asignar'}
                          </td>
                          <td className="px-4 py-3 text-right text-stone-400">
                            <ChevronRight className="ml-auto h-4 w-4" aria-hidden="true" />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <ul className="divide-y divide-stone-100 dark:divide-neutral-800 md:hidden">
                {filteredMantenimientos.map((m) => {
                  const fecha = m.fecha_programada
                    ? new Date(m.fecha_programada).toLocaleDateString('es-MX', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })
                    : 'Sin fecha';
                  return (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => m.equipo_id && setSelectedEquipmentId(m.equipo_id)}
                        className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-stone-50 dark:hover:bg-white/[0.03]"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="truncate text-sm font-semibold text-stone-950 dark:text-white">
                              {m.hostname || m.modelo || `Equipo #${m.equipo_id}`}
                            </span>
                            <span className="text-xs tabular-nums text-stone-500 dark:text-neutral-400">
                              {fecha}{m.turno ? ` · ${m.turno}` : ''}
                            </span>
                          </div>
                          <p className="truncate font-mono text-xs text-stone-500 dark:text-neutral-400">
                            {m.serial || 'Sin serie'} · {[m.marca, m.modelo].filter(Boolean).join(' ')}
                          </p>
                          <p className="truncate text-xs text-stone-600 dark:text-neutral-300">
                            {m.equipo_personal_asignado || 'Resguardo'}
                            {m.equipo_area ? ` · ${m.equipo_area}` : ''}
                          </p>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-stone-400" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      ) : (
        <HelpdeskBoard
          key={tab}
          token={token}
          currentUser={currentUser}
          onlyAssigned={tab === 'mine'}
          embedded
          title={tab === 'mine' ? 'Mis tickets' : 'Mesa de trabajo'}
        />
      )}
    </PortalShell>
  );
}
