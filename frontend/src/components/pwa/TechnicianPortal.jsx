import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Bell, BellRing, Calendar, CheckCircle, ChevronRight, Clock, Laptop, List, LogOut, MapPin, Menu, Moon, Play, QrCode, RefreshCw, Search, Sun, Ticket, UserRound, Wrench, X } from 'lucide-react';
import logoITZ from '../../assets/logotiposQR/ITZ.png';
import ScanResultView from '../ScanResultView';
import Modal from '../ui/Modal';
import TicketChat from './TicketChat';
import { unlockAudio } from '../../utils/voiceNotifier';
import { toApiUrl } from '../../utils/apiBaseUrl';
import { ticketBoardLabel } from '../../utils/ticketBoard';
import { useTheme } from '../../hooks/useTheme.jsx';

const APP_RELEASE_TAG = typeof __APP_RELEASE_TAG__ !== 'undefined' ? __APP_RELEASE_TAG__ : 'v1.0.14';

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
    oscillator.connect(gain); gain.connect(context.destination);
    oscillator.onended = () => context.close();
    oscillator.start(); oscillator.stop(context.currentTime + 0.16);
  } catch { /* El navegador puede bloquear audio sin interacción. */ }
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

const stamp = (date) => date ? new Date(date).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : 'Pendiente';

function Card({ ticket, isPool, onTake, onStart, onFinish, onOpenEquipment, token }) {
  return (
    <article className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
      <div className="flex justify-between">
        <b className="font-mono text-sm text-amber-700">{ticket.folio}</b>
        <span className="text-[10px] font-bold rounded-full px-2 py-1 bg-slate-100">{ticketBoardLabel(ticket.estado)}</span>
      </div>
      <h3 className="font-bold text-sm">{ticket.categoria_falla}</h3>
      <p className="text-xs text-slate-600">{ticket.descripcion_problema}</p>
      <div className="grid grid-cols-2 text-[11px] gap-1 text-slate-500">
        <span>Solicita: <b>{ticket.solicitante_nombre}</b></span>
        <span>Creado: {stamp(ticket.created_at)}</span>
        {!isPool && (
          <>
            <span>Abierto: {stamp(ticket.fecha_abierto)}</span>
            <span>Iniciado: {stamp(ticket.fecha_inicio_atencion)}</span>
          </>
        )}
      </div>
      <TicketChat ticketId={ticket.id} folio={ticket.folio} token={token} />
      {isPool ? (
        <button
          onClick={() => onTake(ticket)}
          className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-900 text-xs font-black flex justify-center gap-1 focus-visible:ring-2 focus-visible:ring-amber-600 outline-none"
        >
          <UserRound className="w-4 h-4" />Abrir y tomar ticket
        </button>
      ) : (
        <div>
          {['abierto', 'asignado'].includes(ticket.estado) && (
            <button
              onClick={() => onStart(ticket)}
              className="w-full py-2.5 rounded-xl bg-[#1c1917] text-white text-xs font-bold flex justify-center gap-1 focus-visible:ring-2 focus-visible:ring-amber-600 outline-none"
            >
              <Play className="w-4 h-4" />Iniciar ticket
            </button>
          )}
          {onOpenEquipment && ticket.estado === 'en_proceso' && ticket.equipo_id && !ticket.mantenimiento_id && (
            <button type="button" onClick={() => onOpenEquipment(ticket)} className="w-full mb-2 py-2.5 rounded-xl bg-[#1c1917] text-amber-400 text-xs font-bold focus-visible:ring-2 focus-visible:ring-amber-500 outline-none">
              Abrir equipo y registrar reporte
            </button>
          )}
          {ticket.mantenimiento_id && (
            <p className="text-xs text-amber-800 my-2">Reporte de mantenimiento vinculado</p>
          )}
          {ticket.estado === 'en_proceso' && (
            <button
              onClick={() => onFinish(ticket)}
              className="w-full py-2.5 rounded-xl bg-amber-800 text-white text-xs font-bold focus-visible:ring-2 focus-visible:ring-amber-600 outline-none"
            >
              Finalizar
            </button>
          )}
          {ticket.estado === 'resuelto' && (
            <span className="text-xs font-bold text-amber-800 flex gap-1">
              <CheckCircle className="w-4 h-4" />Esperando confirmación del cliente
            </span>
          )}
        </div>
      )}
    </article>
  );
}

export default function TechnicianPortal({ token, currentUser, onLogout, onOpenQrScanner, isNativeApp = false }) {
  const [pool, setPool] = useState([]);
  const [mine, setMine] = useState([]);
  const [tab, setTab] = useState('pool');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [finish, setFinish] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [diagnostico, setDiagnostico] = useState('');
  const [solucion, setSolucion] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [finishReminder, setFinishReminder] = useState(null);
  const [equipmentTicket, setEquipmentTicket] = useState(null);
  const [unreadNotifs, setUnreadNotifs] = useState([]);
  const [alertNotifs, setAlertNotifs] = useState([]);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [baseInfo, setBaseInfo] = useState({ base_id: null, base_nombre: null });
  const [baseEquipos, setBaseEquipos] = useState([]);
  const [equiposLoading, setEquiposLoading] = useState(false);
  const [equiposSearch, setEquiposSearch] = useState('');
  const [equiposMode, setEquiposMode] = useState('options'); // 'options' | 'lista'
  const [selectedEquipmentId, setSelectedEquipmentId] = useState(null);
  const [qrNotice, setQrNotice] = useState('');
  const [scheduledMantenimientos, setScheduledMantenimientos] = useState([]);
  const [mantenimientosLoading, setMantenimientosLoading] = useState(false);
  const [mantenimientosSearch, setMantenimientosSearch] = useState('');
  const { isDark, toggleTheme } = useTheme();
  const [notifPermission, setNotifPermission] = useState(() => (
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  ));
  const seenNotifIdsRef = useRef(new Set());
  const isNativeAndroid = Boolean(typeof window !== 'undefined' && window.SistemaQrAndroid);

  const loadScheduledMantenimientos = useCallback(async ({ silent = false } = {}) => {
    if (!token) return;
    if (!silent) setMantenimientosLoading(true);
    try {
      const res = await fetch('/api/mantenimientos?estado=Programado&mi_base=true', {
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

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!token) return;
    if (!silent) setLoading(true);
    try {
      const authHeaders = { Authorization: `Bearer ${token}` };
      const [poolRes, mineRes] = await Promise.all([
        fetch('/api/tickets/tecnico/pool', { headers: authHeaders }),
        fetch('/api/tickets/tecnico/mis-tickets', { headers: authHeaders }),
      ]);
      if (poolRes.ok) setPool(await poolRes.json());
      if (mineRes.ok) setMine(await mineRes.json());
    } finally {
      if (!silent) setLoading(false);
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
        load({ silent: true });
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
      load({ silent: true });
      checkNotifications();
    }, 15000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        load({ silent: true });
        checkNotifications();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      clearInterval(pollId);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [token, load, checkNotifications]);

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

  const handleViewInPool = async () => {
    setTab(alertNotifs.some(n => n.tipo === 'ticket_asignado') ? 'mine' : 'pool');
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
    load({ silent: true });
  };

  const headers = { Authorization: `Bearer ${token}` };
  const request = async (url, method = 'PUT', body) => {
    setError('');
    const response = await fetch(url, {
      method,
      headers: body ? { ...headers, 'Content-Type': 'application/json' } : headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'No fue posible actualizar el ticket');
    await load();
    return data;
  };
  const take = async (ticket) => { try { await request(`/api/tickets/${ticket.id}/tomar`); setTab('mine'); } catch (e) { setError(e.message); } };
  const start = async (ticket) => { try { await request(`/api/tickets/${ticket.id}/iniciar`); } catch (e) { setError(e.message); } };
  const complete = async () => { try { await request(`/api/tickets/${finish.id}/finalizar`, 'POST', { diagnostico, solucion, observaciones }); setFinish(null); setConfirming(false); setDiagnostico(''); setSolucion(''); setObservaciones(''); } catch (e) { setError(e.message); setConfirming(false); } };
  const closeFinish = () => { setFinish(null); setConfirming(false); };
  const handleLogout = useCallback(() => {
    try {
      window.SistemaQrAndroid?.stopBackgroundTicketPolling?.();
    } catch {
      // Ignorar si el puente nativo no está disponible.
    }
    onLogout?.();
  }, [onLogout]);

  if (equipmentTicket) return <ScanResultView equipmentId={equipmentTicket.equipo_id} ticketId={equipmentTicket.id} ticketFolio={equipmentTicket.folio} token={token} currentUser={currentUser} onLogout={handleLogout} onBack={() => { setEquipmentTicket(null); load(); }} />;
  if (selectedEquipmentId) return <ScanResultView equipmentId={selectedEquipmentId} token={token} currentUser={currentUser} onLogout={handleLogout} onBack={() => { setSelectedEquipmentId(null); loadBaseEquipos({ silent: true }); }} />;
  if (!token) return <div className="min-h-screen grid place-items-center bg-slate-900 text-white"><Wrench className="w-12 h-12 text-amber-400" /></div>;

  const showActivateBtn = !audioUnlocked || (!isNativeAndroid && notifPermission === 'default');
  const alertFolios = alertNotifs.map((n) => n.folio).filter(Boolean);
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
    return [m.hostname, m.serial, m.marca, m.modelo, m.equipo_personal_asignado, m.equipo_area, m.tecnico_nombre, m.tipo_mantenimiento]
      .filter(Boolean)
      .some((val) => String(val).toLowerCase().includes(term));
  });

  const activeSectionMeta = {
    pool: { label: 'Pool de Tickets', count: pool.length, icon: Ticket },
    mine: { label: 'Mis tickets', count: mine.length, icon: Wrench },
    equipos: { label: 'Equipos de Cómputo', count: baseEquipos.length, icon: Laptop },
    mantenimientos: { label: 'Mantenimientos Programados', count: scheduledMantenimientos.length, icon: Calendar },
  }[tab] || { label: 'Pool de Tickets', count: pool.length, icon: Ticket };

  const handleOpenEquipmentQr = () => {
    setQrNotice('');
    if (onOpenQrScanner) {
      onOpenQrScanner();
      return;
    }
    setQrNotice('El escáner de cámara está disponible en la app móvil. Usa "Ver lista" para abrir un equipo.');
  };

  const selectMenuTab = (nextTab) => {
    setTab(nextTab);
    if (nextTab === 'equipos') {
      setQrNotice('');
      loadBaseEquipos({ silent: true });
    } else if (nextTab === 'mantenimientos') {
      loadScheduledMantenimientos({ silent: true });
    }
    setMenuOpen(false);
  };

  return <div className="min-h-screen bg-slate-50 dark:bg-neutral-950 pb-28 text-slate-900 dark:text-neutral-100">
    {/* Menú de hamburguesa lateral */}
    {menuOpen && (
      <div className="fixed inset-0 z-50 flex">
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm"
          onClick={() => setMenuOpen(false)}
          aria-hidden="true"
        />
        <aside className="relative z-10 w-72 max-w-[85vw] bg-[#1c1917] text-white h-full flex flex-col justify-between shadow-2xl border-r border-amber-900/40">
          <div>
            <div className="p-4 border-b border-neutral-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <img src={logoITZ} alt="ITZ" className="w-9 h-9 bg-white rounded-xl p-1 object-contain shrink-0" />
                <div className="min-w-0">
                  <p className="font-bold text-sm truncate">{currentUser?.nombre || 'Técnico TI'}</p>
                  <p className="text-[11px] text-amber-400 font-mono truncate">
                    {baseInfo.base_nombre ? `Base: ${baseInfo.base_nombre}` : 'Mesa de Ayuda'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Cerrar menú"
                className="p-2 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="p-3 space-y-1.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => selectMenuTab('pool')}
                className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl transition ${
                  tab === 'pool' ? 'bg-[#e6b520] text-black' : 'text-neutral-300 hover:bg-neutral-800'
                }`}
              >
                <span className="flex items-center gap-2.5"><Ticket className="w-4 h-4" />Pool de Tickets</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] bg-black/20">{pool.length}</span>
              </button>

              <button
                type="button"
                onClick={() => selectMenuTab('mine')}
                className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl transition ${
                  tab === 'mine' ? 'bg-[#e6b520] text-black' : 'text-neutral-300 hover:bg-neutral-800'
                }`}
              >
                <span className="flex items-center gap-2.5"><Wrench className="w-4 h-4" />Mis tickets</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] bg-black/20">{mine.length}</span>
              </button>

              <button
                type="button"
                onClick={() => selectMenuTab('equipos')}
                className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl transition ${
                  tab === 'equipos' ? 'bg-[#e6b520] text-black' : 'text-neutral-300 hover:bg-neutral-800'
                }`}
              >
                <span className="flex items-center gap-2.5"><Laptop className="w-4 h-4" />Equipos de Cómputo</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] bg-black/20">{baseEquipos.length}</span>
              </button>

              <button
                type="button"
                onClick={() => selectMenuTab('mantenimientos')}
                className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl transition ${
                  tab === 'mantenimientos' ? 'bg-[#e6b520] text-black' : 'text-neutral-300 hover:bg-neutral-800'
                }`}
              >
                <span className="flex items-center gap-2.5"><Calendar className="w-4 h-4" />Mantenimientos</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] bg-black/20">{scheduledMantenimientos.length}</span>
              </button>

              {onOpenQrScanner && (
                <button
                  type="button"
                  onClick={() => { setMenuOpen(false); onOpenQrScanner(); }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-3 rounded-xl text-amber-300 hover:bg-neutral-800 transition"
                >
                  <QrCode className="w-4 h-4" />
                  <span>Escanear QR</span>
                </button>
              )}
            </nav>
          </div>

          <div className="p-3 border-t border-neutral-800 flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              title={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              className="p-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-amber-300 transition"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-red-900/90 hover:bg-red-800 text-white text-xs font-bold transition"
            >
              <LogOut className="w-4 h-4" />
              <span>Cerrar sesión</span>
            </button>
          </div>
        </aside>
      </div>
    )}

    <header className="bg-[#1c1917] text-white shadow-sm">
      <div className="max-w-2xl mx-auto px-4 py-4 flex items-start justify-between gap-3">
        <div className="flex gap-2.5 items-center min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Abrir menú"
            className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-amber-400 transition shrink-0 focus-visible:ring-2 focus-visible:ring-amber-400 outline-none"
          >
            <Menu className="w-5 h-5" />
          </button>
          <img src={logoITZ} alt="ITZ" className="w-10 h-10 bg-white dark:bg-white rounded-xl p-1 object-contain shrink-0" />
          <div className="min-w-0 flex-1">
            <h1 className="font-bold text-base leading-snug break-words">Mesa de Ayuda · Técnico</h1>
            <p className="text-xs text-amber-400 break-words">
              {currentUser?.nombre || 'Personal de TI'}
              {baseInfo.base_nombre ? ` · ${baseInfo.base_nombre}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" onClick={() => { load(); loadBaseEquipos({ silent: true }); loadScheduledMantenimientos({ silent: true }); checkNotifications(); }} aria-label="Actualizar" className="p-3 bg-white/10 hover:bg-white/20 rounded-xl focus-visible:ring-2 focus-visible:ring-amber-400 outline-none"><RefreshCw className="w-4 h-4" /></button>
        </div>
      </div>
    </header>
    <div className="bg-amber-50 border-b border-amber-100">
      <div className="max-w-2xl mx-auto px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-amber-950"><Bell className="w-4 h-4" />{unreadNotifs.length > 0 ? `${unreadNotifs.length} alerta${unreadNotifs.length === 1 ? '' : 's'} nueva${unreadNotifs.length === 1 ? '' : 's'}` : 'Sin alertas nuevas'}</span>
        <div className="flex flex-wrap items-center gap-2">
          {showActivateBtn && <button type="button" onClick={enableAlertsAndSound} className="rounded-lg bg-black px-2.5 py-1.5 font-bold text-white focus-visible:ring-2 focus-visible:ring-amber-600 outline-none">Activar alertas y sonido</button>}
          <span className="font-mono text-amber-950">{APP_RELEASE_TAG}</span>
        </div>
      </div>
    </div>
    <div className="max-w-2xl mx-auto px-4 pt-4">
      <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          {React.createElement(activeSectionMeta.icon, { className: 'w-4 h-4 text-amber-700 shrink-0' })}
          <span className="font-extrabold text-sm text-slate-900 truncate">{activeSectionMeta.label}</span>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
            {activeSectionMeta.count}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 transition shrink-0"
        >
          <Menu className="w-3.5 h-3.5" />
          <span>Secciones</span>
        </button>
      </div>
    </div>
    <main className="max-w-2xl mx-auto p-4 space-y-3">
      {alertNotifs.length > 0 && (<div role="alert" className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-3.5 shadow-md flex items-center justify-between gap-3"><div className="flex items-center gap-2.5 min-w-0"><div className="p-2 rounded-xl bg-amber-500 text-slate-900 shrink-0"><BellRing className="w-4 h-4" /></div><div className="min-w-0"><p className="text-xs font-black text-amber-950">{alertNotifs.some(n => n.tipo === 'ticket_asignado') ? 'Ticket asignado' : 'Nuevo ticket recibido'}</p><p className="text-[11px] text-amber-800 truncate">{alertFolios.length ? `Folio${alertFolios.length > 1 ? 's' : ''}: ${alertFolios.join(', ')}` : 'Hay tickets nuevos esperando en Pool.'}</p></div></div><button type="button" onClick={handleViewInPool} className="shrink-0 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-900 text-xs font-black transition">{alertNotifs.some(n => n.tipo === 'ticket_asignado') ? 'Ver mis tickets' : 'Ver en Pool'}</button></div>)}
      {error && <p role="alert" className="bg-red-50 text-red-700 rounded-xl p-3 text-xs">{error}</p>}

      {tab === 'equipos' ? (
        <div className="space-y-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 rounded-xl bg-amber-50 text-amber-800 shrink-0">
                <MapPin className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 truncate">
                  Equipos de Cómputo · {baseInfo.base_nombre || 'Sin base asignada'}
                </p>
                <p className="text-[11px] text-slate-500">
                  {baseEquipos.length} equipo{baseEquipos.length === 1 ? '' : 's'} disponible{baseEquipos.length === 1 ? '' : 's'} en tu base
                </p>
              </div>
            </div>
            {equiposMode === 'lista' && (
              <button
                type="button"
                onClick={() => setEquiposMode('options')}
                className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Opciones</span>
              </button>
            )}
          </div>

          {equiposMode === 'options' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => { setEquiposMode('lista'); setQrNotice(''); }}
                className="bg-white rounded-2xl border border-slate-200 hover:border-amber-400 p-5 text-left shadow-sm transition space-y-2 group"
              >
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-800 flex items-center justify-center group-hover:scale-105 transition">
                  <List className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">Ver lista</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Explorar equipos de cómputo asignados a tu base y abrir su ficha.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={handleOpenEquipmentQr}
                className="bg-white rounded-2xl border border-slate-200 hover:border-amber-400 p-5 text-left shadow-sm transition space-y-2 group"
              >
                <div className="w-10 h-10 rounded-xl bg-[#1c1917] text-amber-400 flex items-center justify-center group-hover:scale-105 transition">
                  <QrCode className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">Escanear QR</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Abrir el escáner para entrar directo con la etiqueta QR del equipo.
                  </p>
                </div>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={equiposSearch}
                  onChange={(e) => setEquiposSearch(e.target.value)}
                  placeholder="Buscar por hostname, serial, marca, usuario..."
                  className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              {equiposLoading ? (
                <p className="text-sm text-slate-500">Cargando equipos de tu base…</p>
              ) : filteredBaseEquipos.length === 0 ? (
                <div className="bg-white p-8 rounded-2xl text-center text-sm text-slate-500 border border-slate-200">
                  {baseInfo.base_id === null && currentUser?.role === 'tecnico'
                    ? 'Tu usuario aún no tiene una base asignada.'
                    : 'No se encontraron equipos de cómputo en tu base.'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredBaseEquipos.map((eq) => (
                    <button
                      key={eq.id}
                      type="button"
                      onClick={() => setSelectedEquipmentId(eq.id)}
                      className="w-full text-left bg-white rounded-2xl border border-slate-200 hover:border-amber-400 p-4 shadow-sm transition flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-slate-900 truncate">
                            {eq.hostname || eq.modelo || `Equipo #${eq.id}`}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            {eq.estado_nombre || 'Activo'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 font-mono truncate">
                          S/N: {eq.serial || 'Sin serie'} · {eq.marca || ''} {eq.modelo || ''}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          Asignado: <b>{eq.empleado_nombre || eq.personal_asignado || 'Resguardo'}</b>
                          {eq.area ? ` · ${eq.area}` : ''}
                        </p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {qrNotice && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs font-semibold text-amber-900">
              {qrNotice}
            </div>
          )}
        </div>
      ) : tab === 'mantenimientos' ? (
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={mantenimientosSearch}
              onChange={(e) => setMantenimientosSearch(e.target.value)}
              placeholder="Buscar programado por equipo, serial, área o técnico..."
              className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          {mantenimientosLoading ? (
            <p className="text-sm text-slate-500">Cargando mantenimientos programados…</p>
          ) : filteredMantenimientos.length === 0 ? (
            <div className="bg-white p-8 rounded-2xl text-center text-sm text-slate-500 border border-slate-200">
              No hay mantenimientos programados pendientes.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredMantenimientos.map((m) => {
                const fecha = m.fecha_programada
                  ? new Date(m.fecha_programada).toLocaleDateString('es-MX', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })
                  : 'Sin fecha';
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => m.equipo_id && setSelectedEquipmentId(m.equipo_id)}
                    className="w-full text-left bg-white rounded-2xl border border-slate-200 hover:border-amber-400 p-4 shadow-sm transition flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-slate-900 truncate">
                          {m.hostname || m.modelo || `Equipo #${m.equipo_id}`}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 capitalize">
                          {m.tipo_mantenimiento || 'Preventivo'}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                          <Clock className="w-3 h-3" />
                          {fecha}{m.turno ? ` · ${m.turno}` : ''}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 font-mono truncate">
                        S/N: {m.serial || 'Sin serie'} · {m.marca || ''} {m.modelo || ''}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        Responsable: <b>{m.equipo_personal_asignado || 'Resguardo'}</b>
                        {m.equipo_area ? ` · ${m.equipo_area}` : ''}
                        {m.tecnico_nombre ? ` · Técnico: ${m.tecnico_nombre}` : ''}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          {loading ? <p className="text-sm text-slate-500">Cargando…</p> : (tab === 'pool' ? pool : mine).map((ticket) => <Card key={ticket.id} ticket={ticket} token={token} isPool={tab === 'pool'} onTake={take} onStart={start} onOpenEquipment={isNativeApp ? undefined : setEquipmentTicket} onFinish={(t) => { if (isNativeApp) setFinishReminder(t); else { setFinish(t); setConfirming(false); } }} />)}
          {!loading && !(tab === 'pool' ? pool : mine).length && <p className="bg-white p-8 rounded-2xl text-center text-sm text-slate-500">No hay tickets en esta bandeja.</p>}
        </>
      )}
    </main>
    {onOpenQrScanner && (
      <nav aria-label="Escáner QR" className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
        <div className="relative max-w-2xl mx-auto flex items-center justify-center h-16 text-xs font-bold">
          <button type="button" onClick={onOpenQrScanner} aria-label="Escanear código QR" className="absolute left-1/2 -translate-x-1/2 -top-6 flex h-16 w-16 flex-col items-center justify-center rounded-full border-4 border-white bg-amber-500 text-slate-950 shadow-lg focus-visible:ring-2 focus-visible:ring-amber-700 outline-none"><QrCode className="w-5 h-5" /><span className="text-[10px]">QR</span></button>
        </div>
      </nav>
    )}
    {finishReminder && (
      <Modal
        isOpen={Boolean(finishReminder)}
        onClose={() => setFinishReminder(null)}
        titleId="tech-report-reminder-title"
        overlayClassName="fixed inset-0 z-50 bg-black/65 p-4 flex items-center justify-center animate-fade-in"
        className="bg-white max-w-sm w-full rounded-3xl border border-amber-300 p-6 text-center space-y-4 shadow-2xl"
      >
        <AlertTriangle className="w-12 h-12 mx-auto text-amber-500" />
        <h2 id="tech-report-reminder-title" className="font-black text-slate-900">Antes de finalizar</h2>
        <p className="text-sm font-semibold text-slate-700">Recuerde levantar su reporte al finalizar escaneando el QR del equipo.</p>
        <p className="text-xs text-slate-500">El reporte documenta el trabajo realizado y queda vinculado al equipo correcto.</p>
        <div className="grid gap-2">
          <button type="button" onClick={() => { setFinishReminder(null); onOpenQrScanner?.(); }} className="w-full py-2.5 rounded-xl bg-[#1c1917] text-amber-400 text-sm font-black focus-visible:ring-2 focus-visible:ring-amber-500 outline-none">Escanear QR ahora</button>
          <button type="button" onClick={() => { setFinish(finishReminder); setFinishReminder(null); setConfirming(false); }} className="w-full py-2.5 rounded-xl bg-amber-800 text-white text-sm font-bold focus-visible:ring-2 focus-visible:ring-amber-600 outline-none">Ya levanté el reporte</button>
          <button type="button" onClick={() => setFinishReminder(null)} className="w-full py-2 rounded-xl bg-slate-100 text-slate-700 text-sm font-bold focus-visible:ring-2 focus-visible:ring-slate-400 outline-none">Volver al ticket</button>
        </div>
      </Modal>
    )}
    {finish && (
      <Modal
        isOpen={Boolean(finish)}
        onClose={closeFinish}
        titleId="tech-finish-title"
        overlayClassName="fixed inset-0 z-50 bg-black/50 p-4 flex items-center justify-center animate-fade-in"
        className="bg-white max-w-md w-full rounded-3xl p-5 space-y-3 shadow-2xl"
      >
        <h2 id="tech-finish-title" className="font-black">Diagnóstico y solución</h2>
        <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700 space-y-1"><p><b>Cliente:</b> {finish.solicitante_nombre || 'No indicado'}</p><p><b>Falla:</b> {finish.categoria_falla || 'No indicada'}</p><p className="whitespace-pre-wrap"><b>Descripción:</b> {finish.descripcion_problema || 'No indicada'}</p></div>
        <p className="text-xs text-slate-500">Fecha de finalización: {new Date().toLocaleDateString('es-MX')}</p>
        <textarea rows="3" value={diagnostico} onChange={(e) => setDiagnostico(e.target.value)} placeholder="Diagnóstico *" className="w-full border rounded-xl p-2 text-sm focus:ring-2 focus:ring-amber-600 outline-none" />
        <textarea rows="3" value={solucion} onChange={(e) => setSolucion(e.target.value)} placeholder="Solución *" className="w-full border rounded-xl p-2 text-sm focus:ring-2 focus:ring-amber-600 outline-none" />
        <textarea rows="2" value={observaciones} onChange={(e) => setObservaciones(e.target.value)} placeholder="Observaciones" className="w-full border rounded-xl p-2 text-sm focus:ring-2 focus:ring-amber-600 outline-none" />
        <div className="flex gap-2">
          <button type="button" onClick={closeFinish} className="flex-1 py-2 rounded-xl bg-slate-100 text-sm font-bold focus-visible:ring-2 focus-visible:ring-slate-400 outline-none">Cancelar</button>
          <button type="button" disabled={!diagnostico.trim() || !solucion.trim()} onClick={() => setConfirming(true)} className="flex-1 py-2 rounded-xl bg-amber-800 disabled:opacity-50 text-white text-sm font-bold focus-visible:ring-2 focus-visible:ring-amber-600 outline-none">Finalizar ticket</button>
        </div>
      </Modal>
    )}
    {confirming && (
      <Modal
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        titleId="tech-confirm-title"
        overlayClassName="fixed inset-0 z-[60] bg-black/65 p-4 flex items-center justify-center animate-fade-in"
        className="bg-white max-w-sm w-full rounded-3xl p-6 text-center space-y-4 shadow-2xl"
      >
        <CheckCircle className="w-12 h-12 mx-auto text-amber-800" />
        <h2 id="tech-confirm-title" className="font-black">¿Finalizar ticket?</h2>
        <p className="text-sm text-slate-600">El diagnóstico y la solución se enviarán al cliente para que confirme el cierre.</p>
        <div className="flex gap-2">
          <button type="button" onClick={() => setConfirming(false)} className="flex-1 py-2.5 rounded-xl bg-slate-100 font-bold text-sm focus-visible:ring-2 focus-visible:ring-slate-400 outline-none">Revisar</button>
          <button type="button" onClick={complete} className="flex-1 py-2.5 rounded-xl bg-amber-800 text-white font-bold text-sm focus-visible:ring-2 focus-visible:ring-amber-600 outline-none">Sí, finalizar</button>
        </div>
      </Modal>
    )}
  </div>;
}
