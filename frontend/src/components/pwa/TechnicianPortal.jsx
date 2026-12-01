import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, BellRing, CheckCircle, LogOut, Play, QrCode, RefreshCw, UserRound, Volume2, Wrench } from 'lucide-react';
import logoITZ from '../../assets/logotiposQR/ITZ.png';
import ScanResultView from '../ScanResultView';
import Modal from '../ui/Modal';
import { speakMessage } from '../../utils/voiceNotifier';

const APP_RELEASE_TAG = typeof __APP_RELEASE_TAG__ !== 'undefined' ? __APP_RELEASE_TAG__ : 'v1.0.7';
let sharedAudioContext = null;

const getAudioContext = () => {
  if (typeof window === 'undefined') return null;
  if (!sharedAudioContext) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) sharedAudioContext = new AudioCtx();
  }
  return sharedAudioContext;
};

const unlockAudio = async () => {
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  return ctx.state === 'running';
};

const playTicketAlertSound = async () => {
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  if (ctx.state !== 'running') return false;

  const now = ctx.currentTime;
  const playTone = (freq, startOffset, duration, peakGain) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now + startOffset);
    gain.gain.setValueAtTime(0.001, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + duration + 0.02);
  };

  playTone(880, 0, 0.16, 0.22);
  playTone(1174.66, 0.14, 0.28, 0.26);
  return true;
};

const triggerSystemTicketNotification = async (freshNotifications) => {
  const folios = freshNotifications.map((n) => n.folio).filter(Boolean);
  const title = freshNotifications.length === 1
    ? `Nuevo ticket ${folios[0] || ''}`.trim()
    : `${freshNotifications.length} nuevos tickets`;
  const body = folios.length
    ? `Folios: ${folios.join(', ')}. Toca para revisar en Pool.`
    : 'Hay nuevos tickets pendientes en Pool.';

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

const workMinutes = (from, to = new Date()) => { if (!from) return 0; let cursor = new Date(from); const end = new Date(to); let total = 0; while (cursor < end) { const open = new Date(cursor); open.setHours(8, 0, 0, 0); const close = new Date(cursor); close.setHours(17, 0, 0, 0); const start = new Date(Math.max(cursor, open)); const finish = new Date(Math.min(end, close)); if (![0, 6].includes(cursor.getDay()) && finish > start) total += (finish - start) / 60000; cursor.setDate(cursor.getDate() + 1); cursor.setHours(0, 0, 0, 0); } return Math.floor(total); };
const elapsed = (date) => { const value = workMinutes(date); return `${Math.floor(value / 60)} h ${value % 60} min`; };
const stamp = (date) => date ? new Date(date).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : 'Pendiente';

function Card({ ticket, isPool, onTake, onStart, onOpenEquipment, onFinish, tick }) {
  return (
    <article className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
      <div className="flex justify-between">
        <b className="font-mono text-sm text-amber-700">{ticket.folio}</b>
        <span className="text-[10px] font-bold rounded-full px-2 py-1 bg-slate-100">{ticket.estado.replace('_', ' ')}</span>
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
            {ticket.estado === 'en_proceso' && (
              <span className="font-bold text-indigo-700">
                Tiempo útil: {elapsed(ticket.fecha_inicio_atencion)}{tick < 0 ? '' : ''}
              </span>
            )}
          </>
        )}
      </div>
      {isPool ? (
        <button
          onClick={() => onTake(ticket)}
          className="w-full py-2.5 rounded-xl bg-amber-500 text-slate-900 text-xs font-black flex justify-center gap-1 focus-visible:ring-2 focus-visible:ring-amber-600 outline-none"
        >
          <UserRound className="w-4 h-4" />Abrir y tomar ticket
        </button>
      ) : (
        <div>
          {['abierto', 'asignado'].includes(ticket.estado) && (
            <button
              onClick={() => onStart(ticket)}
              className="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold flex justify-center gap-1 focus-visible:ring-2 focus-visible:ring-indigo-500 outline-none"
            >
              <Play className="w-4 h-4" />Iniciar ticket
            </button>
          )}
          {ticket.estado === 'en_proceso' && ticket.equipo_id && !ticket.mantenimiento_id && (
            <button
              onClick={() => onOpenEquipment(ticket)}
              className="w-full my-2 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold focus-visible:ring-2 focus-visible:ring-indigo-500 outline-none"
            >
              Abrir equipo y registrar reporte
            </button>
          )}
          {ticket.mantenimiento_id && (
            <p className="text-xs text-emerald-700 my-2">Reporte de mantenimiento vinculado</p>
          )}
          {ticket.estado === 'en_proceso' && (
            <button
              onClick={() => onFinish(ticket)}
              className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold focus-visible:ring-2 focus-visible:ring-emerald-500 outline-none"
            >
              Finalizar
            </button>
          )}
          {ticket.estado === 'resuelto' && (
            <span className="text-xs font-bold text-emerald-700 flex gap-1">
              <CheckCircle className="w-4 h-4" />Esperando confirmación del cliente
            </span>
          )}
        </div>
      )}
    </article>
  );
}

export default function TechnicianPortal({ token, currentUser, onLogout, onOpenQrScanner }) {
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
  const [tick, setTick] = useState(0);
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
        playTicketAlertSound();
        navigator.vibrate?.([250, 120, 250]);
        triggerSystemTicketNotification(fresh);
        speakMessage('Tienes una nueva orden de trabajo');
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

    load();
    checkNotifications();

    const pollId = setInterval(() => {
      load({ silent: true });
      checkNotifications();
    }, 15000);
    const tickId = setInterval(() => setTick((v) => v + 1), 60000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        load({ silent: true });
        checkNotifications();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      clearInterval(pollId);
      clearInterval(tickId);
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
    await playTicketAlertSound();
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

  const testSound = async () => {
    const unlocked = await unlockAudio();
    setAudioUnlocked(unlocked);
    await playTicketAlertSound();
    navigator.vibrate?.([150, 80, 150]);
    speakMessage('Tienes una nueva orden de trabajo');
  };

  const handleViewInPool = async () => {
    setTab('pool');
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
  if (equipmentTicket) return <ScanResultView equipmentId={equipmentTicket.equipo_id} ticketId={equipmentTicket.id} ticketFolio={equipmentTicket.folio} token={token} currentUser={currentUser} onLogout={onLogout} onBack={() => { setEquipmentTicket(null); load(); }} />;
  if (!token) return <div className="min-h-screen grid place-items-center bg-slate-900 text-white"><Wrench className="w-12 h-12 text-amber-400" /></div>;

  const showActivateBtn = !audioUnlocked || (!isNativeAndroid && notifPermission === 'default');
  const alertFolios = alertNotifs.map((n) => n.folio).filter(Boolean);

  return <div className="min-h-screen bg-slate-50 pb-10"><header className="sticky top-0 z-20 bg-gradient-to-r from-amber-600 to-orange-700 text-white"><div className="max-w-2xl mx-auto p-4 flex justify-between items-center gap-2"><div className="flex gap-3 items-center min-w-0"><img src={logoITZ} className="w-9 h-9 bg-white rounded-lg p-1 shrink-0" /><div className="min-w-0"><div className="flex items-center gap-1.5"><h1 className="font-black text-sm truncate">Mesa de Ayuda · Técnico</h1><span className="px-1.5 py-0.5 rounded bg-black/20 text-[10px] font-mono font-bold text-amber-100 shrink-0">{APP_RELEASE_TAG}</span></div><p className="text-[11px] text-amber-100 truncate">{currentUser?.nombre}</p></div></div><div className="flex items-center gap-2 shrink-0">{onOpenQrScanner && (<button type="button" onClick={onOpenQrScanner} className="px-3 py-2 bg-white text-amber-800 hover:bg-amber-50 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm transition focus-visible:ring-2 focus-visible:ring-white outline-none"><QrCode className="w-4 h-4" /><span>Escanear QR</span></button>)}<button type="button" onClick={() => { load(); checkNotifications(); }} aria-label="Actualizar" className="p-2 bg-white/15 hover:bg-white/25 rounded-lg transition"><RefreshCw className="w-4 h-4" /></button><button type="button" onClick={onLogout} aria-label="Cerrar sesión" className="p-2 bg-red-600/70 hover:bg-red-600 rounded-lg transition"><LogOut className="w-4 h-4" /></button></div></div><div className="max-w-2xl mx-auto flex px-4"><button onClick={() => setTab('pool')} className={`flex-1 py-2 text-xs font-bold border-b-2 ${tab === 'pool' ? 'border-white' : 'border-transparent'}`}>Pool ({pool.length})</button><button onClick={() => setTab('mine')} className={`flex-1 py-2 text-xs font-bold border-b-2 ${tab === 'mine' ? 'border-white' : 'border-transparent'}`}>Mis tickets ({mine.length})</button></div><div className="bg-black/15 border-t border-white/10"><div className="max-w-2xl mx-auto px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"><div className="flex items-center gap-2"><span className="inline-flex items-center gap-1 font-bold text-amber-100"><Bell className="w-3.5 h-3.5" />{unreadNotifs.length > 0 ? <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-black">{unreadNotifs.length} nueva{unreadNotifs.length === 1 ? '' : 's'}</span> : <span>Sin alertas nuevas</span>}</span></div><div className="flex items-center gap-1.5">{showActivateBtn && (<button type="button" onClick={enableAlertsAndSound} className="px-2.5 py-1 rounded-lg bg-white text-amber-900 font-black hover:bg-amber-50 transition">Activar alertas y sonido</button>)}<button type="button" onClick={testSound} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white font-bold transition"><Volume2 className="w-3.5 h-3.5" />Probar alerta</button></div></div></div></header><main className="max-w-2xl mx-auto p-4 space-y-3">{alertNotifs.length > 0 && (<div role="alert" className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-3.5 shadow-md flex items-center justify-between gap-3"><div className="flex items-center gap-2.5 min-w-0"><div className="p-2 rounded-xl bg-amber-500 text-slate-900 shrink-0"><BellRing className="w-4 h-4" /></div><div className="min-w-0"><p className="text-xs font-black text-amber-950">Nuevo ticket recibido</p><p className="text-[11px] text-amber-800 truncate">{alertFolios.length ? `Folio${alertFolios.length > 1 ? 's' : ''}: ${alertFolios.join(', ')}` : 'Hay tickets nuevos esperando en Pool.'}</p></div></div><button type="button" onClick={handleViewInPool} className="shrink-0 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-900 text-xs font-black transition">Ver en Pool</button></div>)}{error && <p role="alert" className="bg-red-50 text-red-700 rounded-xl p-3 text-xs">{error}</p>}{loading ? <p className="text-sm text-slate-500">Cargando…</p> : (tab === 'pool' ? pool : mine).map((ticket) => <Card key={ticket.id} ticket={ticket} isPool={tab === 'pool'} onTake={take} onStart={start} onOpenEquipment={setEquipmentTicket} onFinish={(t) => { setFinish(t); setConfirming(false); }} tick={tick} />)}{!loading && !(tab === 'pool' ? pool : mine).length && <p className="bg-white p-8 rounded-2xl text-center text-sm text-slate-500">No hay tickets en esta bandeja.</p>}</main>
    {finish && (
      <Modal
        isOpen={Boolean(finish)}
        onClose={closeFinish}
        titleId="tech-finish-title"
        overlayClassName="fixed inset-0 z-50 bg-black/50 p-4 flex items-center justify-center animate-fade-in"
        className="bg-white max-w-md w-full rounded-3xl p-5 space-y-3 shadow-2xl"
      >
        <h2 id="tech-finish-title" className="font-black">Diagnóstico y solución</h2>
        <p className="text-xs text-slate-500">Fecha de finalización: {new Date().toLocaleDateString('es-MX')}</p>
        <textarea rows="3" value={diagnostico} onChange={(e) => setDiagnostico(e.target.value)} placeholder="Diagnóstico *" className="w-full border rounded-xl p-2 text-sm focus:ring-2 focus:ring-emerald-500 outline-none" />
        <textarea rows="3" value={solucion} onChange={(e) => setSolucion(e.target.value)} placeholder="Solución *" className="w-full border rounded-xl p-2 text-sm focus:ring-2 focus:ring-emerald-500 outline-none" />
        <textarea rows="2" value={observaciones} onChange={(e) => setObservaciones(e.target.value)} placeholder="Observaciones" className="w-full border rounded-xl p-2 text-sm focus:ring-2 focus:ring-emerald-500 outline-none" />
        <div className="flex gap-2">
          <button type="button" onClick={closeFinish} className="flex-1 py-2 rounded-xl bg-slate-100 text-sm font-bold focus-visible:ring-2 focus-visible:ring-slate-400 outline-none">Cancelar</button>
          <button type="button" disabled={!diagnostico.trim() || !solucion.trim()} onClick={() => setConfirming(true)} className="flex-1 py-2 rounded-xl bg-emerald-600 disabled:opacity-50 text-white text-sm font-bold focus-visible:ring-2 focus-visible:ring-emerald-500 outline-none">Finalizar ticket</button>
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
        <CheckCircle className="w-12 h-12 mx-auto text-emerald-600" />
        <h2 id="tech-confirm-title" className="font-black">¿Finalizar ticket?</h2>
        <p className="text-sm text-slate-600">El diagnóstico y la solución se enviarán al cliente para que confirme el cierre.</p>
        <div className="flex gap-2">
          <button type="button" onClick={() => setConfirming(false)} className="flex-1 py-2.5 rounded-xl bg-slate-100 font-bold text-sm focus-visible:ring-2 focus-visible:ring-slate-400 outline-none">Revisar</button>
          <button type="button" onClick={complete} className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-sm focus-visible:ring-2 focus-visible:ring-emerald-500 outline-none">Sí, finalizar</button>
        </div>
      </Modal>
    )}
  </div>;
}
