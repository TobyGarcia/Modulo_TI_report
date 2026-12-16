import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Angry, BellRing, CheckCircle, Clock, Frown, KeyRound, LogOut, Meh, Menu, Send, Smile, SmilePlus, Volume2, X } from 'lucide-react';
import ItzLogo from '../ui/ItzLogo';
import MicrosoftSignInButton from '../MicrosoftSignInButton';
import Modal from '../ui/Modal';
import TicketChat from './TicketChat';
import { useTicketChats } from './TicketChatProvider';
import { playAlertChime, speakMessage, unlockAudio } from '../../utils/voiceNotifier';
import { toApiUrl } from '../../utils/apiBaseUrl';
import useMessageAlerts from '../../hooks/useMessageAlerts';

const isEmbeddedIframe = typeof window !== 'undefined' && window.self !== window.top;

const MENUS = {
  'Soporte Técnico': ['No prende / no inicia', 'Se reinicia', 'Malware (virus)', 'Archivos perdidos', 'Internet', 'Contraseñas', 'Bloqueo / lentitud', 'Mensaje de error', 'Conexión de red', 'Configuración de impresora / escáner', 'Otros'],
  'Revisión y Mantenimiento': ['Impresora', 'Teclado / mouse', 'Pantalla', 'Regulador', 'Interno', 'Sonido', 'Escáner', 'Otros'],
  'Instalar / reinstalar programas': ['Todos (completa)', 'Antivirus', 'Office 365', 'Cliente de correo', 'Lector PDF', 'Teams', 'Otros'],
  'Copia de seguridad': ['Mis documentos', 'Mis imágenes', 'Favoritos', 'Descargas', 'Correo electrónico', 'Escritorio', 'Nube personal', 'Otro'],
  'Solicitud de equipo de informática': ['Laptop', 'Impresora multifuncional', 'Teclado', 'Escáner o lector', 'Mouse', 'Otro'],
  'Correo institucional': ['Alta', 'Baja', 'Modificación', 'Suspensión', 'Configuración cliente de correo']
};
const KEY = 'helpdesk_tickets';
const saved = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
const stamp = (value) => value ? new Date(value).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : 'Pendiente';

const triggerClientWebNotification = async (title, body) => {
  if (typeof window !== 'undefined' && window.SistemaQrAndroid?.notifyNewTicket) {
    window.SistemaQrAndroid.notifyNewTicket(title, body);
    return;
  }
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (reg?.showNotification) {
      await reg.showNotification(title, { body, tag: 'cliente-ticket-estado', renotify: true });
      return;
    }
    new Notification(title, { body, tag: 'cliente-ticket-estado' });
  } catch {
    // Ignorar si el navegador restringe Notification() fuera de Service Worker.
  }
};

export default function ClientPortal({ onBackRole }) {
  const { clearChats, openChat } = useTicketChats();
  const [session, setSession] = useState(() => { try { return JSON.parse(localStorage.getItem('cliente_pin_session') || 'null'); } catch { return null; } });
  useMessageAlerts(session?.token, session?.user?.id, messages => {
    messages.filter(message => ['admin', 'supervisor'].includes(message.autor_rol)).forEach(message => {
      openChat({ ticketId: message.ticket_id, folio: message.folio, token: session.token });
    });
  });
  const [pin, setPin] = useState(''); const [loginError, setLoginError] = useState('');
  const [page, setPage] = useState('inicio'); const [step, setStep] = useState(1); const [menuOpen, setMenuOpen] = useState(false);
  const [records, setRecords] = useState(saved()); const [tickets, setTickets] = useState([]); const [created, setCreated] = useState(null);
  const [loading, setLoading] = useState(false); const [error, setError] = useState(''); const [rateTicket, setRateTicket] = useState(null); const [rating, setRating] = useState(0); const [comments, setComments] = useState('');
  const [form, setForm] = useState({ nombre: '', area: '', puesto: '', email: '', proyecto: '', telefono: '', equipo: 'personal', equipo_id: '', area_afectada_id: '', menu: '', submenu: '', observaciones: '', prioridad: 'media' });
  const [equipmentOptions, setEquipmentOptions] = useState([]); const [equipmentLoading, setEquipmentLoading] = useState(false);
  const [areaOptions, setAreaOptions] = useState([]); const [areaLoading, setAreaLoading] = useState(false);
  const [statusBanner, setStatusBanner] = useState(null);
  const [notifPermission, setNotifPermission] = useState(() => (typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'));
  const [voiceActivated, setVoiceActivated] = useState(false);
  const prevStatusesRef = useRef(new Map());
  const hasInitializedStatusesRef = useRef(false);
  const notifiedAcceptedRef = useRef(new Set());
  const notifiedResolvedRef = useRef(new Set());
  const set = (key, value) => setForm((old) => ({
    ...old,
    [key]: key === 'telefono' ? String(value).replace(/\D/g, '').slice(0, 10) : value
  }));
  useEffect(() => { if (session?.user) setForm((old) => ({ ...old, nombre: session.user.nombre || old.nombre, area: session.user.area || old.area, puesto: session.user.puesto || old.puesto, email: session.user.email || old.email })); }, [session]);
  useEffect(() => { if (rateTicket) setRating(0); }, [rateTicket]);
  const loadFormOptions = useCallback(async ({ silent = false, resetSelection = false } = {}) => {
    if (!session?.token || !form.equipo) return;
    if (form.equipo === 'red_internet') {
      setEquipmentOptions([]);
      if (resetSelection) {
        set('equipo_id', '');
        setAreaOptions([]);
        set('area_afectada_id', '');
      }
      if (!silent) setAreaLoading(true);
      try {
        const response = await fetch('/api/catalogos/areas', {
          headers: { Authorization: `Bearer ${session.token}` },
          cache: 'no-store'
        });
        const items = response.ok ? await response.json() : [];
        setAreaOptions(Array.isArray(items) ? items : []);
      } catch {
        if (!silent) setAreaOptions([]);
      } finally {
        if (!silent) setAreaLoading(false);
      }
      return;
    }

    if (resetSelection) {
      setAreaOptions([]);
      set('area_afectada_id', '');
      setEquipmentOptions([]);
      set('equipo_id', '');
    }
    const endpoint = form.equipo === 'personal' ? '/api/equipos/mis-asignados' : `/api/equipos/recursos-soporte?recurso=${form.equipo}`;
    if (!silent) setEquipmentLoading(true);
    try {
      const response = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${session.token}` },
        cache: 'no-store'
      });
      const items = response.ok ? await response.json() : [];
      setEquipmentOptions(Array.isArray(items) ? items : []);
    } catch {
      if (!silent) setEquipmentOptions([]);
    } finally {
      if (!silent) setEquipmentLoading(false);
    }
  }, [session?.token, form.equipo]);

  useEffect(() => {
    loadFormOptions({ silent: false, resetSelection: true });
  }, [loadFormOptions]);

  const refreshClientSession = useCallback(async () => {
    if (!session?.token) return;
    try {
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${session.token}` },
        cache: 'no-store'
      });
      if (res.status === 401 || res.status === 403) {
        clearChats();
        window.SistemaQrAndroid?.stopBackgroundTicketPolling?.();
        localStorage.removeItem('cliente_pin_session');
        setSession(null);
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data?.user && JSON.stringify(session.user) !== JSON.stringify(data.user)) {
        const next = { token: session.token, user: data.user };
        localStorage.setItem('cliente_pin_session', JSON.stringify(next));
        setSession(next);
      }
    } catch {
      // Ignorar fallos temporales de red al refrescar perfil del cliente.
    }
  }, [session?.token, session?.user, clearChats]);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!session?.token) return;
    if (!silent) setLoading(true);
    try {
      const res = await fetch('/api/tickets/cliente/mis-tickets', { headers: { Authorization: `Bearer ${session.token}` }, cache: 'no-store' });
      if (res.status === 401 || res.status === 403) {
        clearChats();
        window.SistemaQrAndroid?.stopBackgroundTicketPolling?.();
        localStorage.removeItem('cliente_pin_session');
        setSession(null);
        return;
      }
      if (!res.ok) {
        if (!silent) setTickets([]);
        return;
      }
      const data = await res.json();
      const list = Array.isArray(data) ? data : [];
      setTickets(list);

      if (!hasInitializedStatusesRef.current) {
        const initialMap = new Map();
        list.forEach((t) => initialMap.set(t.id, t.estado));
        prevStatusesRef.current = initialMap;
        hasInitializedStatusesRef.current = true;
        return;
      }

      list.forEach((t) => {
        const prevEstado = prevStatusesRef.current.get(t.id);
        const isResolved = Boolean(t.calificacion_pendiente);
        const isAcceptedState = ['abierto', 'asignado', 'en_proceso'].includes(t.estado);
        const transitionedToAccepted = !prevEstado
          ? isAcceptedState
          : ['pendiente_aprobacion', 'nuevo', 'abierto'].includes(prevEstado) && prevEstado !== t.estado && isAcceptedState;

        if (isResolved && !['resuelto', 'cerrado'].includes(prevEstado) && !notifiedResolvedRef.current.has(t.id)) {
          notifiedResolvedRef.current.add(t.id);
          setStatusBanner({ type: 'resolved', folio: t.folio, ticket: t });
          triggerClientWebNotification(
            'Tu orden ha sido resuelta',
            `Ticket ${t.folio}: califica el servicio para poder crear otro ticket.`
          );
          void playAlertChime('resolved');
          speakMessage('Tu ticket ha sido cerrado. Por favor califica el servicio.');
        } else if (transitionedToAccepted && !notifiedAcceptedRef.current.has(t.id)) {
          notifiedAcceptedRef.current.add(t.id);
          setStatusBanner({ type: 'accepted', folio: t.folio, ticket: t });
          triggerClientWebNotification(
            'Tu orden ha sido aceptada',
            `Ticket ${t.folio} ya está siendo atendido por soporte técnico.`
          );
          void playAlertChime('accepted');
          speakMessage('Tu orden ha sido aceptada');
        }
        prevStatusesRef.current.set(t.id, t.estado);
      });
    } catch {
      // Ignorar fallos temporales de red en sondeo en segundo plano.
    } finally {
      if (!silent) setLoading(false);
    }
  }, [session?.token, clearChats]);

  useEffect(() => {
    if (!session?.token) return undefined;
    refreshClientSession();
    const onVisibleOrFocus = () => {
      if (document.visibilityState === 'visible') {
        refreshClientSession();
        loadFormOptions({ silent: true, resetSelection: false });
      }
    };
    document.addEventListener('visibilitychange', onVisibleOrFocus);
    window.addEventListener('focus', onVisibleOrFocus);
    return () => {
      document.removeEventListener('visibilitychange', onVisibleOrFocus);
      window.removeEventListener('focus', onVisibleOrFocus);
    };
  }, [session?.token, refreshClientSession, loadFormOptions]);

  useEffect(() => {
    prevStatusesRef.current = new Map();
    hasInitializedStatusesRef.current = false;
    notifiedAcceptedRef.current = new Set();
    notifiedResolvedRef.current = new Set();
    setStatusBanner(null);
    if (!session?.token) return undefined;

    load({ silent: true });
    const pollId = window.setInterval(() => load({ silent: true }), 15000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        load({ silent: true });
      }
    };
    const onFirstGesture = () => {
      void unlockAudio();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pointerdown', onFirstGesture, { once: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { once: true, passive: true });

    return () => {
      window.clearInterval(pollId);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, [session?.token, load]);

  useEffect(() => {
    if (!session?.token || !window.SistemaQrAndroid?.startBackgroundRatingPolling) return undefined;
    try {
      const endpoint = toApiUrl('/api/tickets/cliente/mis-tickets');
      const absolute = /^https?:\/\//i.test(endpoint) ? endpoint : new URL(endpoint, window.location.origin).href;
      window.SistemaQrAndroid.startBackgroundRatingPolling(absolute, session.token);
    } catch (err) { console.error('No fue posible iniciar los recordatorios:', err); }
    // El servicio debe seguir activo al cerrar la ventana; se detiene al cerrar sesión.
    return undefined;
  }, [session?.token]);

  const pendingRatings = tickets.filter(t => t.calificacion_pendiente);
  const activeTicket = tickets.find(t => ['nuevo', 'pendiente_aprobacion', 'abierto', 'asignado', 'en_proceso', 'resuelto'].includes(t.estado));
  const pendingRatingsRef = useRef([]);
  pendingRatingsRef.current = pendingRatings;
  useEffect(() => {
    if (!session?.token) return undefined;
    const timer = window.setInterval(() => {
      const pending = pendingRatingsRef.current[0];
      if (!pending) return;
      setStatusBanner({ type: 'resolved', folio: pending.folio, ticket: pending });
      if (!window.SistemaQrAndroid?.startBackgroundRatingPolling) triggerClientWebNotification('Calificación pendiente', `Califica el ticket ${pending.folio} para crear otro.`);
    }, 10 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [session?.token]);

  useEffect(() => { if (page === 'tickets' && session?.token) load(); }, [page, session?.token, load]);

  const enableVoiceAlerts = async () => {
    const unlocked = await unlockAudio();
    if (unlocked) {
      await playAlertChime('accepted');
    }
    if (typeof window !== 'undefined' && window.SistemaQrAndroid?.requestNotificationPermission) {
      window.SistemaQrAndroid.requestNotificationPermission();
    }
    if (!isEmbeddedIframe && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        const perm = await Notification.requestPermission();
        setNotifPermission(perm);
      } catch {
        // Ignorar si el navegador bloquea la solicitud.
      }
    }
    speakMessage('Avisos de voz activados');
    setVoiceActivated(true);
  };
  const login = async (event) => { event.preventDefault(); setLoginError(''); setLoading(true); try { const res = await fetch('/api/auth/cliente-pin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) }); const data = await res.json(); if (!res.ok) throw new Error(data.error || 'No fue posible iniciar sesión'); const next = { token: data.token, user: data.user }; localStorage.setItem('cliente_pin_session', JSON.stringify(next)); setSession(next); setPin(''); } catch (e) { setLoginError(e.message); } finally { setLoading(false); } };
  const logout = () => { clearChats(); window.SistemaQrAndroid?.stopBackgroundTicketPolling?.(); localStorage.removeItem('cliente_pin_session'); setSession(null); setPage('inicio'); setCreated(null); onBackRole?.(); };
  const submit = async (event) => { event.preventDefault(); setError(''); if (pendingRatings.length || activeTicket) { setError(pendingRatings.length ? 'Califica el ticket pendiente antes de crear otro.' : 'Espera a que finalice tu ticket antes de crear otro.'); return; } setLoading(true); try { const res = await fetch('/api/tickets', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ equipo_id: form.equipo_id || null, tipo_recurso: form.equipo, area_afectada_id: form.area_afectada_id || null, solicitante_nombre: form.nombre, solicitante_email: form.email, solicitante_telefono: form.telefono, solicitante_puesto: form.puesto, area_solicitante: form.area, proyecto_nombre: form.proyecto, numero_orden: `ORD-${Date.now().toString().slice(-6)}`, categoria_falla: `${form.menu} · ${form.submenu || 'Otro'}`, descripcion_problema: form.observaciones, tipo_servicio: 'correctivo', prioridad: form.prioridad, fotos_evidencia: [] }) }); const data = await res.json(); if (!res.ok) { if (res.status === 409) load({ silent: true }); throw new Error(data.error || 'No se pudo crear el ticket'); } if (data?.ticket?.id) { prevStatusesRef.current.set(data.ticket.id, data.ticket.estado || 'nuevo'); setTickets((old) => [data.ticket, ...old.filter((item) => item.id !== data.ticket.id)]); } const next = [{ folio: data.ticket.folio, token: data.access_token }, ...records]; localStorage.setItem(KEY, JSON.stringify(next)); setRecords(next); setCreated(data.ticket); setStep(1); } catch (e) { setError(e.message); } finally { setLoading(false); } };
  const rate = async () => { if (!rating) { setError('Selecciona una calificación antes de finalizar.'); return; } const res = await fetch(`/api/tickets/cliente/${rateTicket.id}/calificar`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ calificacion: rating, comentarios_cierre: comments }) }); if (res.ok) { setError(''); setComments(''); setRateTicket(null); load(); } else { const data = await res.json().catch(() => ({})); setError(data.error || 'No fue posible guardar la evaluación.'); } };
  const states = { nuevo: 'Nuevo', pendiente_aprobacion: 'Pendiente', abierto: 'Asignado', asignado: 'Asignado', en_proceso: 'En Progreso', resuelto: 'Cerrado', cerrado: 'Cerrado' };
  // Es una función de render, no un componente JSX: así no se desmonta el
  // input en cada pulsación y conserva el foco al escribir.
  const field = (id, label, required = true) => <label className="block text-xs font-bold text-neutral-700">{label}<input required={required} type={id === 'telefono' ? 'tel' : id === 'email' ? 'email' : 'text'} inputMode={id === 'telefono' ? 'numeric' : undefined} maxLength={id === 'telefono' ? 10 : undefined} pattern={id === 'telefono' ? '[0-9]{10}' : undefined} value={form[id]} onChange={(e) => set(id, e.target.value)} className="itz-input mt-1 !py-2.5 font-normal" /></label>;
  if (!session?.token) return (
    <div className="min-h-screen bg-black relative overflow-hidden flex items-center justify-center p-4">
      <div className="pointer-events-none absolute -top-32 -left-32 w-96 h-96 rounded-full bg-[#FEC926]/10 blur-3xl" aria-hidden="true" />
      <form onSubmit={login} className="relative z-10 w-full max-w-sm rounded-3xl bg-white border border-[#E5E5E2] border-t-[4px] border-t-[#FEC926] p-7 shadow-2xl space-y-5">
        <div className="text-center space-y-2">
          <div className="flex justify-center pb-1">
            <ItzLogo variant="principal" className="h-11" alt="ITZ Oil & Gas" />
          </div>
          <h1 className="font-extrabold text-xl text-black tracking-tight">Mesa de Ayuda TI</h1>
          <p className="text-xs text-neutral-500">Ingresa tu PIN personal de 4 dígitos para levantar y consultar tickets.</p>
        </div>
        {loginError && <p role="alert" className="text-xs bg-red-50 border border-red-200 text-red-700 font-medium p-3 rounded-xl">{loginError}</p>}
        <label className="block text-xs font-bold text-neutral-700 uppercase tracking-wider">
          PIN de cliente
          <div className="relative mt-1.5">
            <KeyRound className="absolute left-3.5 top-3 w-4 h-4 text-[#8A6500]" />
            <input required autoFocus type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength="4" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} className="itz-input !pl-10 text-center text-lg font-extrabold tracking-[0.45em]" placeholder="••••" />
          </div>
        </label>
        <button disabled={loading} className="itz-btn-gold w-full !py-3 shadow-sm">{loading ? 'Validando…' : 'Entrar a Mesa de Ayuda'}</button>
        <MicrosoftSignInButton returnTo="/aplicacion" disabled={loading} label="Entrar con Microsoft" forceLight onAuthError={setLoginError} onAuthSuccess={(tok, usr) => { const next = { token: tok, user: usr }; try { localStorage.setItem('cliente_pin_session', JSON.stringify(next)); } catch {} setSession(next); }} />
        {onBackRole && <button type="button" onClick={onBackRole} className="w-full text-xs font-semibold text-neutral-500 hover:text-black underline transition-colors">Volver a elegir acceso</button>}
      </form>
    </div>
  );
  return <div className="min-h-screen bg-[#F6F6F4] text-black pb-12"><header className="sticky top-0 z-30 bg-black text-white border-b-[3px] border-[#FEC926] shadow-md"><div className="max-w-5xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3"><div className="flex items-center gap-3.5 min-w-0"><ItzLogo variant="blanco" className="h-8 shrink-0" alt="ITZ Oil & Gas" /><div className="h-7 w-px bg-white/15 shrink-0 hidden sm:block" /><div className="min-w-0"><h1 className="font-extrabold text-sm sm:text-base leading-tight tracking-tight break-words">Mesa de Ayuda TI</h1><p className="text-xs font-semibold text-[#FEC926] leading-snug break-words">{session.user?.nombre || 'Empleado'}</p><p className="text-[11px] text-neutral-400 leading-snug break-words hidden sm:block">Reporta y da seguimiento a tu solicitud</p></div></div><div className="flex items-center gap-2 shrink-0">{(!voiceActivated || (!isEmbeddedIframe && notifPermission === 'default')) && <button type="button" onClick={enableVoiceAlerts} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FEC926] text-black text-xs font-extrabold hover:bg-[#E5B217] transition focus-visible:ring-2 focus-visible:ring-white outline-none"><Volume2 className="w-4 h-4" /><span className="hidden sm:inline">Activar avisos de voz</span><span className="sm:hidden">Voz</span></button>}<button onClick={() => setMenuOpen(!menuOpen)} className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition focus-visible:ring-2 focus-visible:ring-[#FEC926] outline-none" title="Menú" aria-label="Menú"><Menu className="w-5 h-5" /></button><button onClick={logout} className="p-2 rounded-xl bg-red-600/90 hover:bg-red-600 text-white transition focus-visible:ring-2 focus-visible:ring-white outline-none" title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut className="w-5 h-5" /></button></div></div>{menuOpen && <div className="max-w-5xl mx-auto px-4 pb-3 flex gap-2 border-t border-white/10 pt-2.5"><button onClick={() => { setPage('inicio'); setMenuOpen(false); }} className={`text-xs font-bold px-3.5 py-2 rounded-xl transition focus-visible:ring-2 focus-visible:ring-[#FEC926] outline-none ${page === 'inicio' ? 'bg-[#FEC926] text-black' : 'bg-white/10 text-white hover:bg-white/20'}`}>Inicio</button><button onClick={() => { setPage('tickets'); setMenuOpen(false); }} className={`text-xs font-bold px-3.5 py-2 rounded-xl transition focus-visible:ring-2 focus-visible:ring-[#FEC926] outline-none ${page === 'tickets' ? 'bg-[#FEC926] text-black' : 'bg-white/10 text-white hover:bg-white/20'}`}>Mis tickets</button></div>}</header><main className="max-w-7xl mx-auto p-4 sm:p-6 space-y-4">
    {statusBanner && (
      <div
        role={statusBanner.type === 'resolved' ? 'alert' : 'status'}
        className={`sticky top-20 z-20 rounded-2xl border-2 p-4 shadow-lg flex items-center justify-between gap-3 ${
          statusBanner.type === 'resolved'
            ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
            : 'border-[#FEC926] bg-[#FFF9E6] text-black'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className={`p-2 rounded-xl shrink-0 ${statusBanner.type === 'resolved' ? 'bg-emerald-600 text-white' : 'bg-black text-[#FEC926]'}`}>
            <BellRing className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold">
              {statusBanner.type === 'resolved'
                ? 'Tu ticket fue cerrado. Califica el servicio.'
                : 'Tu orden ha sido aceptada'}
            </p>
            <p className="text-[11px] opacity-80 truncate font-mono">Folio: {statusBanner.folio}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (statusBanner.type === 'resolved' && statusBanner.ticket) {
                setPage('tickets');
                setRateTicket(statusBanner.ticket);
              } else {
                setPage('tickets');
              }
              setStatusBanner(null);
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition ${
              statusBanner.type === 'resolved' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-black hover:bg-neutral-800 text-[#FEC926]'
            }`}
          >
            {statusBanner.type === 'resolved' ? 'Calificar servicio' : 'Ver ticket'}
          </button>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            aria-label="Cerrar notificación"
            className="p-1.5 rounded-lg text-neutral-500 hover:bg-black/5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    )}
    {created && (
      <Modal
        isOpen={Boolean(created)}
        onClose={() => { setCreated(null); setPage('inicio'); }}
        titleId="client-created-title"
        overlayClassName="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm p-4 flex items-center justify-center animate-fade-in"
        className="bg-white max-w-sm w-full rounded-3xl border border-[#E5E5E2] border-t-[4px] border-t-[#FEC926] p-7 text-center space-y-4 shadow-2xl"
      >
        <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto">
          <CheckCircle className="w-9 h-9 text-emerald-600" />
        </div>
        <h2 id="client-created-title" className="font-extrabold text-xl text-black">Ticket registrado</h2>
        <p className="text-sm text-neutral-600">Folio: <b className="font-mono text-black bg-[#FFF9E6] border border-[#FCE48D] px-2 py-0.5 rounded-md">{created.folio}</b></p>
        <p className="text-sm text-neutral-600">Tu solicitud está en espera de atención. Podrás crear otra cuando termine y califiques el servicio.</p>
        <button type="button" onClick={() => { setCreated(null); setPage('inicio'); }} className="itz-btn-dark w-full">Entendido</button>
      </Modal>
    )}
    <div className="grid items-start gap-5 lg:grid-cols-2"><div>{pendingRatings.length > 0 ? <div className="rounded-2xl border-2 border-[#FEC926] bg-[#FFF9E6] p-6 text-sm text-black shadow-sm"><p className="font-extrabold text-base">Tienes una calificación pendiente</p><p className="mt-2 text-neutral-700">Califica el servicio antes de crear otro ticket.</p><button type="button" onClick={() => setRateTicket(pendingRatings[0])} className="itz-btn-dark mt-4 !text-[#FEC926]">Calificar ticket {pendingRatings[0].folio}</button></div> : activeTicket ? <div className="rounded-2xl border border-[#FCE48D] bg-[#FFF9E6] p-6 text-sm text-black shadow-sm"><p className="font-extrabold text-base">Ticket en espera</p><p className="mt-2 text-neutral-700">Tu ticket <span className="font-mono font-bold">{activeTicket.folio}</span> está en atención. Podrás crear otro cuando finalice y califiques el servicio.</p></div> : <form onSubmit={submit} className="itz-card p-6 space-y-5"><div className="flex items-center justify-between gap-3"><div><h2 className="font-extrabold text-lg text-black itz-title-rule">Levantar ticket</h2><p className="text-xs text-neutral-500 mt-1.5">Paso {step} de 3</p></div><div className="flex items-center gap-1.5" aria-hidden="true">{[1, 2, 3].map((s) => <span key={s} className={`h-2 rounded-full transition-all ${s === step ? 'w-8 bg-[#FEC926]' : s < step ? 'w-4 bg-black' : 'w-4 bg-neutral-200'}`} />)}</div></div>{error && <p role="alert" className="text-xs bg-red-50 border border-red-200 text-red-700 font-medium p-3 rounded-xl">{error}</p>}{step === 1 && <div className="space-y-3"><h3 className="font-bold text-sm text-black">Datos del solicitante</h3>{field('nombre', 'Nombre completo *')}{field('area', 'Área *')}{field('puesto', 'Puesto *')}{field('email', 'Correo electrónico *')}{field('proyecto', 'Proyecto / edificio *')}{field('telefono', 'Teléfono (opcional)', false)}<button type="button" onClick={() => { if (!form.nombre.trim() || !form.area.trim() || !form.puesto.trim() || !form.email.trim() || !form.proyecto.trim() || (form.telefono && form.telefono.length !== 10)) { setError('Completa los datos obligatorios y proporciona un teléfono de 10 dígitos si lo deseas.'); return; } setError(''); setStep(2); }} className="itz-btn-dark w-full !py-3">Continuar</button></div>}{step === 2 && <div className="space-y-4"><h3 className="font-bold text-sm text-black">Información de soporte</h3><label className="block text-xs font-bold text-neutral-700">Tipo de recurso afectado<select value={form.equipo} onChange={(e) => set('equipo', e.target.value)} className="itz-input mt-1 !py-2.5 font-normal"><option value="personal">Mi equipo personal</option><option value="impresora">Impresora</option><option value="periferico">Periférico de cómputo</option><option value="red_internet">Red o Internet</option></select></label>{form.equipo === 'red_internet' ? <label className="block text-xs font-bold text-neutral-700">Área donde presenta la falla<select required value={form.area_afectada_id} onChange={(e) => set('area_afectada_id', e.target.value)} disabled={areaLoading || !areaOptions.length} className="itz-input mt-1 !py-2.5 font-normal disabled:bg-neutral-100"><option value="">{areaLoading ? 'Cargando áreas…' : areaOptions.length ? 'Selecciona el área afectada' : 'No hay áreas registradas'}</option>{areaOptions.map((area) => <option key={area.id} value={area.id}>{area.nombre}</option>)}</select></label> : <label className="block text-xs font-bold text-neutral-700">{form.equipo === 'personal' ? 'Equipo asignado a mi usuario' : form.equipo === 'impresora' ? 'Impresora que presenta la falla' : 'Periférico que presenta la falla'}<select required value={form.equipo_id} onChange={(e) => set('equipo_id', e.target.value)} disabled={equipmentLoading || !equipmentOptions.length} className="itz-input mt-1 !py-2.5 font-normal disabled:bg-neutral-100"><option value="">{equipmentLoading ? 'Cargando equipos…' : equipmentOptions.length ? 'Selecciona un equipo' : 'No hay equipos disponibles'}</option>{equipmentOptions.map((item) => <option key={item.id} value={item.id}>{[item.tipo_equipo_nombre, item.hostname, item.marca, item.modelo, item.serial ? `S/N ${item.serial}` : '', item.area ? `Área ${item.area}` : 'Área no registrada'].filter(Boolean).join(' · ')}</option>)}</select></label>}<p className="text-xs bg-[#FFF9E6] border border-[#FCE48D] text-[#8A6500] font-medium p-3 rounded-xl">{form.equipo === 'red_internet' ? 'Selecciona el área donde ocurre la falla de red o internet.' : 'La selección se adjuntará al ticket para que TI identifique el recurso exacto antes de atenderlo.'}</p><div className="flex gap-2.5"><button type="button" onClick={() => setStep(1)} className="itz-btn-outline flex-1 !py-3">Atrás</button><button type="button" disabled={form.equipo === 'red_internet' ? !form.area_afectada_id : !form.equipo_id} onClick={() => setStep(3)} className="itz-btn-dark flex-1 !py-3">Continuar</button></div></div>}{step === 3 && <div className="space-y-3"><h3 className="font-bold text-sm text-black">Motivo de solicitud</h3><select required value={form.menu} onChange={(e) => { set('menu',e.target.value); set('submenu',''); }} className="itz-input !py-2.5"><option value="">Selecciona una categoría</option>{Object.keys(MENUS).map((x) => <option key={x}>{x}</option>)}</select><select required disabled={!form.menu} value={form.submenu} onChange={(e) => set('submenu',e.target.value)} className="itz-input !py-2.5"><option value="">Selecciona el motivo</option>{(MENUS[form.menu] || []).map((x) => <option key={x}>{x}</option>)}</select><select value={form.prioridad} onChange={(e) => set('prioridad',e.target.value)} className="itz-input !py-2.5"><option value="baja">Prioridad: Baja</option><option value="media">Prioridad: Media</option><option value="alta">Prioridad: Alta</option><option value="critica">Prioridad: Crítica</option></select><textarea required rows="4" value={form.observaciones} onChange={(e) => set('observaciones',e.target.value)} placeholder="Observaciones: describe el problema o solicitud" className="itz-input !py-2.5" /><div className="flex gap-2.5"><button type="button" onClick={() => setStep(2)} className="itz-btn-outline flex-1 !py-3">Atrás</button><button disabled={loading} className="itz-btn-gold flex-1 !py-3 shadow-sm"><Send className="w-4 h-4" />{loading ? 'Enviando…' : 'Crear ticket'}</button></div></div>}</form>}
      </div><section className="itz-card p-6 space-y-3.5"><h2 className="font-extrabold text-lg text-black itz-title-rule">Mis tickets</h2><p className="text-xs text-neutral-500">Solicitudes activas y calificaciones pendientes</p>{loading && <p className="text-sm text-neutral-500">Consultando…</p>}{tickets.filter(t => t.estado !== 'cerrado' || t.calificacion_pendiente).map(t => <details key={t.id} className="rounded-xl border border-[#E5E5E2] bg-[#F6F6F4]/50 p-3.5"><summary className="cursor-pointer text-sm font-bold text-black flex items-center justify-between gap-2"><span><span className="font-mono text-black bg-[#FFF9E6] border border-[#FCE48D] px-2 py-0.5 rounded-md mr-2">{t.folio}</span>{states[t.estado] || t.estado}</span></summary><div className="mt-3 space-y-2.5"><p className="text-sm font-bold text-black">{t.categoria_falla}</p><p className="text-xs text-neutral-500">Solicitante: {t.solicitante_nombre} · {stamp(t.created_at)}</p>{['cerrado', 'resuelto'].includes(t.estado) && <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-950 space-y-1"><p><b>Diagnóstico:</b> {t.diagnostico_tecnico}</p><p><b>Solución:</b> {t.solucion_tecnico}</p>{t.calificacion_pendiente && <button type="button" onClick={() => setRateTicket(t)} className="mt-2 inline-flex px-3 py-1.5 rounded-lg bg-black text-[#FEC926] font-bold">Calificar servicio</button>}</div>}<TicketChat ticketId={t.id} folio={t.folio} token={session.token} /></div></details>)}{!loading && !tickets.some(t => t.estado !== 'cerrado' || t.calificacion_pendiente) && <p className="text-sm text-neutral-500 py-4 text-center bg-[#F6F6F4] rounded-xl border border-dashed border-[#E5E5E2]">No tienes tickets activos ni pendientes de calificar.</p>}</section></div>
  </main>{rateTicket && (
    <Modal
      isOpen={Boolean(rateTicket)}
      onClose={() => setRateTicket(null)}
      titleId="client-rate-title"
      overlayClassName="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm p-4 flex items-center justify-center animate-fade-in"
      className="bg-white max-w-sm w-full rounded-3xl border border-[#E5E5E2] border-t-[4px] border-t-[#FEC926] p-6 space-y-4 shadow-2xl"
    >
      <h3 id="client-rate-title" className="font-extrabold text-lg text-black">¿Cómo fue el servicio?</h3>{error && <p role="alert" className="text-xs text-red-700 font-medium">{error}</p>}
      <p className="text-xs text-neutral-600">¿Qué tan satisfecho estás con nuestro servicio?</p>
      <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Satisfacción con el servicio">
        {[[Angry, 'Muy insatisfecho'], [Frown, 'Insatisfecho'], [Meh, 'Neutral'], [Smile, 'Satisfecho'], [SmilePlus, 'Muy satisfecho']].map(([Icon, label], index) => {
          const value = index + 1;
          return <button key={value} type="button" role="radio" aria-checked={rating === value} onClick={() => setRating(value)} aria-label={label} className={`flex min-w-0 flex-col items-center gap-1 rounded-xl p-2 transition focus-visible:ring-2 focus-visible:ring-[#FEC926] outline-none ${rating === value ? 'bg-[#FFF9E6] text-black ring-2 ring-[#FEC926]' : 'text-neutral-500 hover:bg-neutral-100'}`}>
            <Icon aria-hidden="true" className="w-7 h-7" /><span className="text-[9px] font-semibold leading-tight text-center break-words">{label}</span>
          </button>;
        })}
      </div>
      <textarea rows="3" value={comments} onChange={(e) => setComments(e.target.value)} placeholder="Comentarios, observaciones o sugerencias" className="itz-input !py-2.5" />
      <div className="flex gap-2.5">
        <button type="button" onClick={() => setRateTicket(null)} className="itz-btn-outline flex-1">Cancelar</button>
        <button type="button" onClick={rate} className="itz-btn-gold flex-1">Finalizar</button>
      </div>
    </Modal>
  )}</div>;
}
