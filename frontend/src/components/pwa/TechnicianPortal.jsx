import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Bell, BellRing, CheckCircle, LogOut, Play, QrCode, RefreshCw, UserRound, Wrench } from 'lucide-react';
import ItzLogo from '../ui/ItzLogo';
import ScanResultView from '../ScanResultView';
import Modal from '../ui/Modal';
import TicketChat from './TicketChat';
import { unlockAudio } from '../../utils/voiceNotifier';
import { toApiUrl } from '../../utils/apiBaseUrl';
import { ticketBoardLabel } from '../../utils/ticketBoard';

const APP_RELEASE_TAG = typeof __APP_RELEASE_TAG__ !== 'undefined' ? __APP_RELEASE_TAG__ : 'v1.0.7';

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
    <article className="itz-card p-4 space-y-3">
      <div className="flex justify-between items-center gap-2">
        <b className="font-mono text-xs text-black bg-[#FFF9E6] border border-[#FCE48D] px-2.5 py-0.5 rounded-md">{ticket.folio}</b>
        <span className="text-[10px] font-bold uppercase tracking-wider rounded-full px-2.5 py-1 bg-neutral-100 text-neutral-700">{ticketBoardLabel(ticket.estado)}</span>
      </div>
      <h3 className="font-extrabold text-sm text-black">{ticket.categoria_falla}</h3>
      <p className="text-xs text-neutral-600 leading-relaxed">{ticket.descripcion_problema}</p>
      <div className="grid grid-cols-2 text-[11px] gap-1.5 text-neutral-500 bg-[#F6F6F4] rounded-xl p-2.5">
        <span>Solicita: <b className="text-black">{ticket.solicitante_nombre}</b></span>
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
          className="itz-btn-gold w-full !py-2.5 !text-xs shadow-sm"
        >
          <UserRound className="w-4 h-4" />Abrir y tomar ticket
        </button>
      ) : (
        <div className="space-y-2">
          {['abierto', 'asignado'].includes(ticket.estado) && (
            <button
              onClick={() => onStart(ticket)}
              className="itz-btn-dark w-full !py-2.5 !text-xs"
            >
              <Play className="w-4 h-4 text-[#FEC926]" />Iniciar ticket
            </button>
          )}
          {onOpenEquipment && ticket.estado === 'en_proceso' && ticket.equipo_id && !ticket.mantenimiento_id && (
            <button type="button" onClick={() => onOpenEquipment(ticket)} className="itz-btn-dark w-full !py-2.5 !text-xs !text-[#FEC926]">
              Abrir equipo y registrar reporte
            </button>
          )}
          {ticket.mantenimiento_id && (
            <p className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">Reporte de mantenimiento vinculado</p>
          )}
          {ticket.estado === 'en_proceso' && (
            <button
              onClick={() => onFinish(ticket)}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors focus-visible:ring-2 focus-visible:ring-[#FEC926] outline-none"
            >
              Finalizar
            </button>
          )}
          {ticket.estado === 'resuelto' && (
            <span className="text-xs font-bold text-[#8A6500] bg-[#FFF9E6] border border-[#FCE48D] rounded-lg px-2.5 py-2 flex items-center gap-1.5">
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
  const [notifPermission, setNotifPermission] = useState(() => (
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  ));
  const seenNotifIdsRef = useRef(new Set());
  const isNativeAndroid = Boolean(typeof window !== 'undefined' && window.SistemaQrAndroid);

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
  if (!token) return <div className="min-h-screen grid place-items-center bg-black text-white"><Wrench className="w-12 h-12 text-[#FEC926]" /></div>;

  const showActivateBtn = !audioUnlocked || (!isNativeAndroid && notifPermission === 'default');
  const alertFolios = alertNotifs.map((n) => n.folio).filter(Boolean);

  return <div className="min-h-screen bg-[#F6F6F4] pb-28 text-black">
    <header className="sticky top-0 z-30 bg-black text-white border-b-[3px] border-[#FEC926] shadow-md">
      <div className="max-w-2xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
        <div className="flex gap-3 items-center min-w-0 flex-1">
          <ItzLogo variant="blanco" className="h-8 shrink-0" alt="ITZ Oil & Gas" />
          <div className="h-6 w-px bg-white/15 shrink-0 hidden sm:block" />
          <div className="min-w-0 flex-1">
            <h1 className="font-extrabold text-sm sm:text-base leading-snug tracking-tight break-words">Mesa de Ayuda · Técnico</h1>
            <p className="text-xs font-semibold text-[#FEC926] break-words">{currentUser?.nombre || 'Personal de TI'}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" onClick={() => { load(); checkNotifications(); }} aria-label="Actualizar" className="p-2.5 bg-white/10 hover:bg-white/20 rounded-xl transition focus-visible:ring-2 focus-visible:ring-[#FEC926] outline-none"><RefreshCw className="w-4 h-4" /></button>
          <button type="button" onClick={handleLogout} aria-label="Cerrar sesión" className="p-2.5 bg-red-600/90 hover:bg-red-600 rounded-xl transition focus-visible:ring-2 focus-visible:ring-white outline-none"><LogOut className="w-4 h-4" /></button>
        </div>
      </div>
    </header>
    <div className="bg-[#FFF9E6] border-b border-[#FCE48D]">
      <div className="max-w-2xl mx-auto px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-bold text-[#8A6500]"><Bell className="w-4 h-4" />{unreadNotifs.length > 0 ? `${unreadNotifs.length} alerta${unreadNotifs.length === 1 ? '' : 's'} nueva${unreadNotifs.length === 1 ? '' : 's'}` : 'Sin alertas nuevas'}</span>
        <div className="flex flex-wrap items-center gap-2">
          {showActivateBtn && <button type="button" onClick={enableAlertsAndSound} className="rounded-lg bg-black hover:bg-neutral-800 px-2.5 py-1.5 font-bold text-[#FEC926] transition focus-visible:ring-2 focus-visible:ring-[#FEC926] outline-none">Activar alertas y sonido</button>}
          <span className="font-mono font-semibold text-neutral-600">{APP_RELEASE_TAG}</span>
        </div>
      </div>
    </div>
    <div className="max-w-2xl mx-auto px-4 pt-4">
      <div role="group" aria-label="Bandejas de tickets" className="flex gap-1.5 p-1.5 rounded-2xl border border-[#E5E5E2] bg-white text-xs font-bold shadow-xs">
        <button type="button" aria-pressed={tab === 'pool'} onClick={() => setTab('pool')} className={`flex-1 rounded-xl py-3 transition ${tab === 'pool' ? 'bg-black text-[#FEC926] shadow-sm' : 'text-neutral-600 hover:bg-neutral-100 hover:text-black'}`}>Pool ({pool.length})</button>
        <button type="button" aria-pressed={tab === 'mine'} onClick={() => setTab('mine')} className={`flex-1 rounded-xl py-3 transition ${tab === 'mine' ? 'bg-black text-[#FEC926] shadow-sm' : 'text-neutral-600 hover:bg-neutral-100 hover:text-black'}`}>Mis tickets ({mine.length})</button>
      </div>
    </div>
    <main className="max-w-2xl mx-auto p-4 space-y-3">{alertNotifs.length > 0 && (<div role="alert" className="rounded-2xl border-2 border-[#FEC926] bg-[#FFF9E6] p-3.5 shadow-md flex items-center justify-between gap-3"><div className="flex items-center gap-2.5 min-w-0"><div className="p-2 rounded-xl bg-black text-[#FEC926] shrink-0"><BellRing className="w-4 h-4" /></div><div className="min-w-0"><p className="text-xs font-extrabold text-black">{alertNotifs.some(n => n.tipo === 'ticket_asignado') ? 'Ticket asignado' : 'Nuevo ticket recibido'}</p><p className="text-[11px] text-[#8A6500] font-semibold truncate">{alertFolios.length ? `Folio${alertFolios.length > 1 ? 's' : ''}: ${alertFolios.join(', ')}` : 'Hay tickets nuevos esperando en Pool.'}</p></div></div><button type="button" onClick={handleViewInPool} className="shrink-0 px-3.5 py-2 rounded-xl bg-[#FEC926] hover:bg-[#E5B217] text-black text-xs font-extrabold transition">{alertNotifs.some(n => n.tipo === 'ticket_asignado') ? 'Ver mis tickets' : 'Ver en Pool'}</button></div>)}{error && <p role="alert" className="bg-red-50 border border-red-200 text-red-700 font-medium rounded-xl p-3 text-xs">{error}</p>}{loading ? <p className="text-sm text-neutral-500">Cargando…</p> : (tab === 'pool' ? pool : mine).map((ticket) => <Card key={ticket.id} ticket={ticket} token={token} isPool={tab === 'pool'} onTake={take} onStart={start} onOpenEquipment={isNativeApp ? undefined : setEquipmentTicket} onFinish={(t) => { if (isNativeApp) setFinishReminder(t); else { setFinish(t); setConfirming(false); } }} />)}{!loading && !(tab === 'pool' ? pool : mine).length && <p className="itz-card p-8 text-center text-sm text-neutral-500">No hay tickets en esta bandeja.</p>}</main>
    {onOpenQrScanner && (
      <nav aria-label="Escáner QR" className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E5E5E2] bg-white/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
        <div className="relative max-w-2xl mx-auto flex items-center justify-center h-16 text-xs font-bold">
          <button type="button" onClick={onOpenQrScanner} aria-label="Escanear código QR" className="absolute left-1/2 -translate-x-1/2 -top-6 flex h-16 w-16 flex-col items-center justify-center rounded-full border-4 border-white bg-[#FEC926] hover:bg-[#E5B217] text-black shadow-xl transition focus-visible:ring-2 focus-visible:ring-black outline-none"><QrCode className="w-5 h-5" /><span className="text-[10px] font-extrabold">QR</span></button>
        </div>
      </nav>
    )}
    {finishReminder && (
      <Modal
        isOpen={Boolean(finishReminder)}
        onClose={() => setFinishReminder(null)}
        titleId="tech-report-reminder-title"
        overlayClassName="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm p-4 flex items-center justify-center animate-fade-in"
        className="bg-white max-w-sm w-full rounded-3xl border border-[#E5E5E2] border-t-[4px] border-t-[#FEC926] p-6 text-center space-y-4 shadow-2xl"
      >
        <div className="w-14 h-14 rounded-2xl bg-[#FFF9E6] border border-[#FCE48D] flex items-center justify-center mx-auto">
          <AlertTriangle className="w-7 h-7 text-[#8A6500]" />
        </div>
        <h2 id="tech-report-reminder-title" className="font-extrabold text-black">Antes de finalizar</h2>
        <p className="text-sm font-semibold text-neutral-700">Recuerde levantar su reporte al finalizar escaneando el QR del equipo.</p>
        <p className="text-xs text-neutral-500">El reporte documenta el trabajo realizado y queda vinculado al equipo correcto.</p>
        <div className="grid gap-2">
          <button type="button" onClick={() => { setFinishReminder(null); onOpenQrScanner?.(); }} className="itz-btn-gold w-full">Escanear QR ahora</button>
          <button type="button" onClick={() => { setFinish(finishReminder); setFinishReminder(null); setConfirming(false); }} className="itz-btn-dark w-full">Ya levanté el reporte</button>
          <button type="button" onClick={() => setFinishReminder(null)} className="itz-btn-outline w-full">Volver al ticket</button>
        </div>
      </Modal>
    )}
    {finish && (
      <Modal
        isOpen={Boolean(finish)}
        onClose={closeFinish}
        titleId="tech-finish-title"
        overlayClassName="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm p-4 flex items-center justify-center animate-fade-in"
        className="bg-white max-w-md w-full rounded-3xl border border-[#E5E5E2] border-t-[4px] border-t-[#FEC926] p-6 space-y-3 shadow-2xl"
      >
        <h2 id="tech-finish-title" className="font-extrabold text-black">Diagnóstico y solución</h2>
        <div className="rounded-xl bg-[#F6F6F4] border border-[#E5E5E2] p-3 text-xs text-neutral-700 space-y-1"><p><b>Cliente:</b> {finish.solicitante_nombre || 'No indicado'}</p><p><b>Falla:</b> {finish.categoria_falla || 'No indicada'}</p><p className="whitespace-pre-wrap"><b>Descripción:</b> {finish.descripcion_problema || 'No indicada'}</p></div>
        <p className="text-xs text-neutral-500">Fecha de finalización: {new Date().toLocaleDateString('es-MX')}</p>
        <textarea rows="3" value={diagnostico} onChange={(e) => setDiagnostico(e.target.value)} placeholder="Diagnóstico *" className="itz-input !py-2.5" />
        <textarea rows="3" value={solucion} onChange={(e) => setSolucion(e.target.value)} placeholder="Solución *" className="itz-input !py-2.5" />
        <textarea rows="2" value={observaciones} onChange={(e) => setObservaciones(e.target.value)} placeholder="Observaciones" className="itz-input !py-2.5" />
        <div className="flex gap-2.5">
          <button type="button" onClick={closeFinish} className="itz-btn-outline flex-1">Cancelar</button>
          <button type="button" disabled={!diagnostico.trim() || !solucion.trim()} onClick={() => setConfirming(true)} className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-bold transition">Finalizar ticket</button>
        </div>
      </Modal>
    )}
    {confirming && (
      <Modal
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        titleId="tech-confirm-title"
        overlayClassName="fixed inset-0 z-[60] bg-black/65 backdrop-blur-sm p-4 flex items-center justify-center animate-fade-in"
        className="bg-white max-w-sm w-full rounded-3xl border border-[#E5E5E2] border-t-[4px] border-t-emerald-500 p-6 text-center space-y-4 shadow-2xl"
      >
        <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto">
          <CheckCircle className="w-8 h-8 text-emerald-600" />
        </div>
        <h2 id="tech-confirm-title" className="font-extrabold text-black">¿Finalizar ticket?</h2>
        <p className="text-sm text-neutral-600">El diagnóstico y la solución se enviarán al cliente para que confirme el cierre.</p>
        <div className="flex gap-2.5">
          <button type="button" onClick={() => setConfirming(false)} className="itz-btn-outline flex-1">Revisar</button>
          <button type="button" onClick={complete} className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm transition">Sí, finalizar</button>
        </div>
      </Modal>
    )}
  </div>;
}
