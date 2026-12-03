import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BellRing, CheckCircle, Clock, KeyRound, LogOut, Menu, Send, Star, Volume2, X } from 'lucide-react';
import logoITZ from '../../assets/logotiposQR/ITZ.png';
import Modal from '../ui/Modal';
import { playAlertChime, speakMessage, unlockAudio } from '../../utils/voiceNotifier';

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

export default function ClientPortal({ onStaffAccess }) {
  const [session, setSession] = useState(() => { try { return JSON.parse(localStorage.getItem('cliente_pin_session') || 'null'); } catch { return null; } });
  const [pin, setPin] = useState(''); const [loginError, setLoginError] = useState('');
  const [page, setPage] = useState('inicio'); const [step, setStep] = useState(1); const [menuOpen, setMenuOpen] = useState(false);
  const [records, setRecords] = useState(saved()); const [tickets, setTickets] = useState([]); const [created, setCreated] = useState(null);
  const [loading, setLoading] = useState(false); const [error, setError] = useState(''); const [rateTicket, setRateTicket] = useState(null); const [rating, setRating] = useState(0); const [comments, setComments] = useState(''); const [clock, setClock] = useState(Date.now());
  const [form, setForm] = useState({ nombre: '', area: '', puesto: '', email: '', proyecto: '', telefono: '', equipo: 'personal', equipo_id: '', menu: '', submenu: '', observaciones: '', prioridad: 'media' });
  const [equipmentOptions, setEquipmentOptions] = useState([]); const [equipmentLoading, setEquipmentLoading] = useState(false);
  const [statusBanner, setStatusBanner] = useState(null);
  const [notifPermission, setNotifPermission] = useState(() => (typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'));
  const [voiceActivated, setVoiceActivated] = useState(false);
  const prevStatusesRef = useRef(new Map());
  const hasInitializedStatusesRef = useRef(false);
  const notifiedAcceptedRef = useRef(new Set());
  const notifiedResolvedRef = useRef(new Set());
  const set = (key, value) => setForm((old) => ({ ...old, [key]: value }));
  useEffect(() => { if (session?.user) setForm((old) => ({ ...old, nombre: session.user.nombre || old.nombre, area: session.user.area || old.area, puesto: session.user.puesto || old.puesto, email: session.user.email || old.email })); }, [session]);
  useEffect(() => { if (rateTicket) setRating(0); }, [rateTicket]);
  useEffect(() => { const id = window.setInterval(() => setClock(Date.now()), 10000); return () => window.clearInterval(id); }, []);
  useEffect(() => {
    if (!session?.token || !form.equipo) return;
    const endpoint = form.equipo === 'personal' ? '/api/equipos/mis-asignados' : `/api/equipos/recursos-soporte?recurso=${form.equipo}`;
    setEquipmentLoading(true); setEquipmentOptions([]); set('equipo_id', '');
    fetch(endpoint, { headers: { Authorization: `Bearer ${session.token}` } })
      .then((response) => response.ok ? response.json() : [])
      .then((items) => setEquipmentOptions(Array.isArray(items) ? items : []))
      .catch(() => setEquipmentOptions([]))
      .finally(() => setEquipmentLoading(false));
  }, [session?.token, form.equipo]);
  const load = useCallback(async ({ silent = false } = {}) => {
    if (!session?.token) return;
    if (!silent) setLoading(true);
    try {
      const res = await fetch('/api/tickets/cliente/mis-tickets', { headers: { Authorization: `Bearer ${session.token}` } });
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
        const isResolved = t.estado === 'resuelto';
        const isAcceptedState = ['abierto', 'asignado', 'en_proceso'].includes(t.estado);
        const transitionedToAccepted = !prevEstado
          ? isAcceptedState
          : ['pendiente_aprobacion', 'nuevo', 'abierto'].includes(prevEstado) && prevEstado !== t.estado && isAcceptedState;

        if (isResolved && prevEstado !== 'resuelto' && !notifiedResolvedRef.current.has(t.id)) {
          notifiedResolvedRef.current.add(t.id);
          setStatusBanner({ type: 'resolved', folio: t.folio, ticket: t });
          triggerClientWebNotification(
            'Tu orden ha sido resuelta',
            `Ticket ${t.folio}: favor de cerrar ticket y calificar el servicio.`
          );
          void playAlertChime('resolved');
          speakMessage('Tu orden ha sido resuelta, favor de cerrar ticket');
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
  }, [session?.token]);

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
  const logout = () => { localStorage.removeItem('cliente_pin_session'); setSession(null); setPage('inicio'); setCreated(null); };
  const submit = async (event) => { event.preventDefault(); setError(''); setLoading(true); try { const res = await fetch('/api/tickets', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ equipo_id: form.equipo_id || null, solicitante_nombre: form.nombre, solicitante_email: form.email, solicitante_telefono: form.telefono, solicitante_puesto: form.puesto, area_solicitante: form.area, proyecto_nombre: form.proyecto, numero_orden: `ORD-${Date.now().toString().slice(-6)}`, categoria_falla: `${form.menu} · ${form.submenu || 'Otro'}`, descripcion_problema: form.observaciones, tipo_servicio: 'correctivo', prioridad: form.prioridad, fotos_evidencia: [] }) }); const data = await res.json(); if (!res.ok) throw new Error(data.error || 'No se pudo crear el ticket'); if (data?.ticket?.id) { prevStatusesRef.current.set(data.ticket.id, data.ticket.estado || 'nuevo'); setTickets((old) => [data.ticket, ...old.filter((item) => item.id !== data.ticket.id)]); } const next = [{ folio: data.ticket.folio, token: data.access_token }, ...records]; localStorage.setItem(KEY, JSON.stringify(next)); setRecords(next); setCreated(data.ticket); setStep(1); } catch (e) { setError(e.message); } finally { setLoading(false); } };
  const rate = async () => { if (!rating) { setError('Selecciona una calificación antes de finalizar.'); return; } const res = await fetch(`/api/tickets/cliente/${rateTicket.id}/calificar`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ calificacion: rating, comentarios_cierre: comments }) }); if (res.ok) { setRateTicket(null); load(); } else setError('No fue posible guardar la evaluación.'); };
  const states = { nuevo: 'Nuevo', pendiente_aprobacion: 'Pendiente', abierto: 'Abierto', asignado: 'Asignado', en_proceso: 'En Progreso', resuelto: 'Resuelto', cerrado: 'Cerrado' };
  const ticketTime = (ticket) => {
    // Al resolverlo se detiene la medición. La calificación sólo cambia el
    // estado a "cerrado", por lo que también debe conservarse detenido.
    if (['resuelto', 'cerrado'].includes(ticket.estado)) return null;
    const from = ticket.estado === 'en_proceso' ? ticket.fecha_inicio_atencion : ticket.estado === 'abierto' ? ticket.fecha_abierto : ticket.created_at;
    const value = Math.max(0, Math.floor((clock - new Date(from).getTime()) / 60000));
    return value >= 60 ? `${Math.floor(value / 60)} h ${value % 60} min` : `${value} min`;
  };
  // Es una función de render, no un componente JSX: así no se desmonta el
  // input en cada pulsación y conserva el foco al escribir.
  const field = (id, label, required = true) => <label className="block text-xs font-bold text-slate-600">{label}<input required={required} value={form[id]} onChange={(e) => set(id, e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 p-2.5 font-normal focus:ring-2 focus:ring-blue-500 outline-none" /></label>;
  if (!session?.token) return <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4"><form onSubmit={login} className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl space-y-4"><div className="text-center"><img src={logoITZ} alt="ITZ" className="w-14 h-14 bg-slate-50 rounded-xl p-1 mx-auto mb-3" /><h1 className="font-black text-lg">Mesa de Ayuda TI</h1><p className="text-xs text-slate-500 mt-1">Ingresa tu PIN para consultar y levantar tickets.</p></div>{loginError && <p role="alert" className="text-xs bg-red-50 text-red-700 p-3 rounded-xl">{loginError}</p>}<label className="block text-xs font-bold text-slate-600">PIN DE CLIENTE<div className="relative mt-1"><KeyRound className="absolute left-3 top-3 w-4 h-4 text-blue-600" /><input required autoFocus type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength="6" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} className="w-full border rounded-xl py-2.5 pl-9 text-center tracking-[0.4em] focus:ring-2 focus:ring-blue-500 outline-none" placeholder="••••••" /></div></label><button disabled={loading} className="w-full py-3 bg-blue-700 text-white rounded-xl text-sm font-bold focus-visible:ring-2 focus-visible:ring-blue-500 outline-none">{loading ? 'Validando…' : 'Entrar'}</button>{onStaffAccess && <button type="button" onClick={() => onStaffAccess('tecnico')} className="w-full py-2 border border-amber-300 text-amber-800 rounded-xl text-xs font-bold focus-visible:ring-2 focus-visible:ring-amber-500 outline-none">Acceso técnico</button>}</form></div>;
  return <div className="min-h-screen bg-slate-50 text-slate-900 pb-12"><header className="sticky top-0 z-30 bg-[#2346b8] text-white shadow-sm"><div className="max-w-5xl mx-auto p-4 flex items-center justify-between gap-2"><div className="flex items-center gap-3 min-w-0"><img src={logoITZ} alt="ITZ" className="w-10 h-10 rounded-lg bg-white object-contain p-1 shrink-0" /><div className="min-w-0"><h1 className="font-bold leading-tight break-words">Mesa de Ayuda TI</h1><p className="text-xs text-blue-100 leading-snug break-words">Reporta y da seguimiento a tu solicitud</p></div></div><div className="flex items-center gap-2 shrink-0">{(!voiceActivated || (!isEmbeddedIframe && notifPermission === 'default')) && <button type="button" onClick={enableVoiceAlerts} className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-white text-blue-900 text-xs font-black hover:bg-blue-50 transition focus-visible:ring-2 focus-visible:ring-white outline-none"><Volume2 className="w-4 h-4" /><span className="hidden sm:inline">Activar avisos de voz</span><span className="sm:hidden">Voz</span></button>}<button onClick={() => setMenuOpen(!menuOpen)} className="p-2 rounded-lg bg-white/15 focus-visible:ring-2 focus-visible:ring-white outline-none" title="Menú" aria-label="Menú"><Menu className="w-5 h-5" /></button><button onClick={logout} className="p-2 rounded-lg bg-red-500/80 focus-visible:ring-2 focus-visible:ring-white outline-none" title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut className="w-5 h-5" /></button></div></div>{menuOpen && <div className="max-w-2xl mx-auto px-4 pb-3 flex gap-2"><button onClick={() => { setPage('inicio'); setMenuOpen(false); }} className="text-xs font-bold bg-white/15 px-3 py-2 rounded-lg focus-visible:ring-2 focus-visible:ring-white outline-none">Inicio</button><button onClick={() => { setPage('tickets'); setMenuOpen(false); }} className="text-xs font-bold bg-white/15 px-3 py-2 rounded-lg focus-visible:ring-2 focus-visible:ring-white outline-none">Mis tickets</button>{onStaffAccess && <button onClick={() => onStaffAccess('tecnico')} className="text-xs font-bold bg-amber-400 text-slate-900 px-3 py-2 rounded-lg focus-visible:ring-2 focus-visible:ring-white outline-none">Acceso técnico</button>}</div>}</header><main className="max-w-2xl mx-auto p-4 space-y-4">
    {statusBanner && (
      <div
        role={statusBanner.type === 'resolved' ? 'alert' : 'status'}
        className={`sticky top-20 z-20 rounded-2xl border-2 p-4 shadow-md flex items-center justify-between gap-3 ${
          statusBanner.type === 'resolved'
            ? 'border-emerald-400 bg-emerald-50 text-emerald-950'
            : 'border-blue-400 bg-blue-50 text-blue-950'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className={`p-2 rounded-xl shrink-0 ${statusBanner.type === 'resolved' ? 'bg-emerald-500 text-white' : 'bg-blue-600 text-white'}`}>
            <BellRing className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black">
              {statusBanner.type === 'resolved'
                ? 'Tu orden ha sido resuelta, favor de cerrar ticket'
                : 'Tu orden ha sido aceptada'}
            </p>
            <p className="text-[11px] opacity-80 truncate">Folio: {statusBanner.folio}</p>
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
            className={`px-3 py-2 rounded-xl text-xs font-black text-white transition ${
              statusBanner.type === 'resolved' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {statusBanner.type === 'resolved' ? 'Cerrar y calificar' : 'Ver ticket'}
          </button>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            aria-label="Cerrar notificación"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-black/5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    )}
    {page === 'inicio' && !created && (
      <section className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-10 shadow-sm sm:mt-6">
        <p className="text-sm text-slate-500">Hola,</p>
        <h2 className="text-xl sm:text-2xl font-bold break-words">{session.user?.nombre || 'cliente'}</h2>
        <p className="text-base font-semibold mt-1">¿Qué quieres hacer hoy?</p>
        <div className="grid sm:grid-cols-2 gap-4 mt-6">
          <button type="button" onClick={() => { setPage('nuevo'); setStep(1); }} className="min-h-36 p-6 text-left rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold focus-visible:ring-2 focus-visible:ring-blue-500 outline-none">
            <Send className="mb-4" />Levantar un ticket<p className="text-xs font-normal text-blue-100 mt-2">Te guiaremos paso a paso.</p>
          </button>
          <button type="button" onClick={() => setPage('tickets')} className="min-h-36 p-6 text-left rounded-2xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 font-bold focus-visible:ring-2 focus-visible:ring-blue-500 outline-none">
            <div className="flex justify-between items-start gap-2"><Clock className="mb-4" /><span className="rounded-full bg-blue-50 px-3 py-1 text-[10px] text-blue-700">{loading ? 'Consultando…' : `${tickets.filter(ticket => ticket.estado !== 'cerrado').length} en curso`}</span></div>
            Revisar mis tickets<p className="text-xs font-normal text-slate-500 mt-2">Consulta avance y solución.</p>
          </button>
        </div>
      </section>
    )}
    {created && (
      <Modal
        isOpen={Boolean(created)}
        onClose={() => { setCreated(null); setPage('inicio'); }}
        titleId="client-created-title"
        overlayClassName="fixed inset-0 z-50 bg-black/50 p-4 flex items-center justify-center animate-fade-in"
        className="bg-white max-w-sm w-full rounded-3xl border border-emerald-300 p-7 text-center space-y-4 shadow-2xl"
      >
        <CheckCircle className="w-14 h-14 text-emerald-500 mx-auto" />
        <h2 id="client-created-title" className="font-black text-xl">Ticket registrado</h2>
        <p className="text-sm text-slate-600">Folio: <b className="font-mono text-blue-700">{created.folio}</b></p>
        <p className="text-sm font-semibold">¿Deseas crear otro ticket?</p>
        <div className="flex gap-2">
          <button onClick={() => { setForm((old) => ({ ...old, menu: '', submenu: '', observaciones: '', prioridad: 'media' })); setCreated(null); setStep(1); setPage('nuevo'); }} className="flex-1 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-bold focus-visible:ring-2 focus-visible:ring-blue-500 outline-none">Sí</button>
          <button onClick={() => { setCreated(null); setPage('inicio'); }} className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-sm font-bold focus-visible:ring-2 focus-visible:ring-blue-500 outline-none">No</button>
        </div>
      </Modal>
    )}
    {page === 'nuevo' && <form onSubmit={submit} className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-5"><div className="flex justify-between"><div><h2 className="font-black">Levantar ticket</h2><p className="text-xs text-slate-500">Paso {step} de 3</p></div><button type="button" onClick={() => setPage('inicio')} aria-label="Cerrar" className="p-1 rounded-lg focus-visible:ring-2 focus-visible:ring-blue-500 outline-none"><X /></button></div>{error && <p role="alert" className="text-xs bg-red-50 text-red-700 p-3 rounded-xl">{error}</p>}{step === 1 && <div className="space-y-3"><h3 className="font-bold text-sm">Datos del solicitante</h3>{field('nombre', 'Nombre completo *')}{field('area', 'Área *')}{field('puesto', 'Puesto *')}{field('email', 'Correo electrónico *')}{field('proyecto', 'Proyecto / edificio *')}{field('telefono', 'Teléfono (opcional)', false)}<button type="button" onClick={() => setStep(2)} className="w-full py-3 rounded-xl bg-blue-600 text-white font-bold text-sm focus-visible:ring-2 focus-visible:ring-blue-500 outline-none">Continuar</button></div>}{step === 2 && <div className="space-y-4"><h3 className="font-bold text-sm">Información de soporte</h3><label className="block text-xs font-bold text-slate-600">Tipo de equipo afectado<select value={form.equipo} onChange={(e) => set('equipo', e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 p-2.5 font-normal focus:ring-2 focus:ring-blue-500 outline-none"><option value="personal">Mi equipo personal</option><option value="impresora">Impresora</option><option value="periferico">Periférico de cómputo</option><option value="access_point">Access point</option></select></label><label className="block text-xs font-bold text-slate-600">{form.equipo === 'personal' ? 'Equipo asignado a mi usuario' : form.equipo === 'impresora' ? 'Impresora que presenta la falla' : form.equipo === 'periferico' ? 'Periférico que presenta la falla' : 'Access point del área afectada'}<select required value={form.equipo_id} onChange={(e) => set('equipo_id', e.target.value)} disabled={equipmentLoading || !equipmentOptions.length} className="mt-1 w-full rounded-xl border border-slate-300 p-2.5 font-normal disabled:bg-slate-100 focus:ring-2 focus:ring-blue-500 outline-none"><option value="">{equipmentLoading ? 'Cargando equipos…' : equipmentOptions.length ? 'Selecciona un equipo' : 'No hay equipos disponibles'}</option>{equipmentOptions.map((item) => <option key={item.id} value={item.id}>{[item.tipo_equipo_nombre, item.hostname, item.marca, item.modelo, item.serial ? `S/N ${item.serial}` : ''].filter(Boolean).join(' · ')}</option>)}</select></label><p className="text-xs bg-blue-50 text-blue-800 p-3 rounded-xl">La selección se adjuntará al ticket para que TI identifique el recurso exacto antes de atenderlo.</p><div className="flex gap-2"><button type="button" onClick={() => setStep(1)} className="flex-1 py-3 rounded-xl bg-slate-100 font-bold text-sm focus-visible:ring-2 focus-visible:ring-blue-500 outline-none">Atrás</button><button type="button" disabled={!form.equipo_id} onClick={() => setStep(3)} className="flex-1 py-3 rounded-xl bg-blue-600 disabled:opacity-50 text-white font-bold text-sm focus-visible:ring-2 focus-visible:ring-blue-500 outline-none">Continuar</button></div></div>}{step === 3 && <div className="space-y-3"><h3 className="font-bold text-sm">Motivo de solicitud</h3><select required value={form.menu} onChange={(e) => { set('menu',e.target.value); set('submenu',''); }} className="w-full rounded-xl border border-slate-300 p-2.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none"><option value="">Selecciona una categoría</option>{Object.keys(MENUS).map((x) => <option key={x}>{x}</option>)}</select><select required disabled={!form.menu} value={form.submenu} onChange={(e) => set('submenu',e.target.value)} className="w-full rounded-xl border border-slate-300 p-2.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none"><option value="">Selecciona el motivo</option>{(MENUS[form.menu] || []).map((x) => <option key={x}>{x}</option>)}</select><select value={form.prioridad} onChange={(e) => set('prioridad',e.target.value)} className="w-full rounded-xl border border-slate-300 p-2.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none"><option value="baja">Baja</option><option value="media">Media</option><option value="alta">Alta</option><option value="critica">Crítica</option></select><textarea required rows="4" value={form.observaciones} onChange={(e) => set('observaciones',e.target.value)} placeholder="Observaciones: describe el problema o solicitud" className="w-full rounded-xl border border-slate-300 p-2.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none" /><div className="flex gap-2"><button type="button" onClick={() => setStep(2)} className="flex-1 py-3 rounded-xl bg-slate-100 font-bold text-sm focus-visible:ring-2 focus-visible:ring-blue-500 outline-none">Atrás</button><button disabled={loading} className="flex-1 py-3 rounded-xl bg-emerald-600 text-white font-bold text-sm focus-visible:ring-2 focus-visible:ring-emerald-500 outline-none">{loading ? 'Enviando…' : 'Crear ticket'}</button></div></div>}</form>}
    {page === 'tickets' && <section className="space-y-3"><div className="flex justify-between"><div><h2 className="font-black">Mis tickets</h2><p className="text-xs text-slate-500">Solicitudes asociadas a tu cuenta</p></div><button onClick={load} className="text-xs font-bold text-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500 outline-none rounded">Actualizar</button></div>{loading && <p className="text-sm text-slate-500">Consultando…</p>}{!loading && !tickets.length && <div className="bg-white p-8 rounded-2xl text-center text-sm text-slate-500">No tienes tickets registrados.</div>}{tickets.map((t) => <article key={t.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3"><div className="flex justify-between gap-2"><b className="font-mono text-sm text-blue-700">{t.folio}</b><span className="text-[10px] font-bold bg-blue-50 text-blue-800 px-2 py-1 rounded-full">{states[t.estado] || t.estado}</span></div><p className="font-bold text-sm">{t.categoria_falla}</p><p className="text-xs text-slate-600">Fecha y hora de creación: {stamp(t.created_at)}</p>{ticketTime(t) && <p className="text-xs font-bold text-indigo-700 bg-indigo-50 rounded-lg px-2 py-1">Tiempo de atención: {ticketTime(t)}</p>}{t.estado === 'resuelto' && <div className="text-xs bg-emerald-50 p-3 rounded-xl"><b>Diagnóstico:</b> {t.diagnostico_tecnico}<br/><b>Solución:</b> {t.solucion_tecnico || 'Registrada por el técnico'}{!t.calificacion_servicio && <button onClick={() => setRateTicket(t)} className="block mt-3 text-emerald-700 font-bold focus-visible:ring-2 focus-visible:ring-emerald-500 outline-none rounded">Confirmar y calificar servicio</button>}</div>}</article>)}</section>}
  </main>{rateTicket && (
    <Modal
      isOpen={Boolean(rateTicket)}
      onClose={() => setRateTicket(null)}
      titleId="client-rate-title"
      overlayClassName="fixed inset-0 z-50 bg-black/50 p-4 flex items-center justify-center animate-fade-in"
      className="bg-white max-w-sm w-full rounded-3xl p-5 space-y-4 shadow-2xl"
    >
      <h3 id="client-rate-title" className="font-black">¿Cómo fue el servicio?</h3>
      <div className="flex justify-between">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" onClick={() => setRating(n)} aria-label={`Calificar con ${n} estrellas`} className="rounded-lg p-1 focus-visible:ring-2 focus-visible:ring-amber-500 outline-none">
            <Star className={`w-8 h-8 ${n <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
          </button>
        ))}
      </div>
      <textarea rows="3" value={comments} onChange={(e) => setComments(e.target.value)} placeholder="Comentarios, observaciones o sugerencias" className="w-full border rounded-xl p-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none" />
      <div className="flex gap-2">
        <button type="button" onClick={() => setRateTicket(null)} className="flex-1 py-2 bg-slate-100 rounded-xl text-sm font-bold focus-visible:ring-2 focus-visible:ring-blue-500 outline-none">Cancelar</button>
        <button type="button" onClick={rate} className="flex-1 py-2 bg-emerald-600 text-white rounded-xl text-sm font-bold focus-visible:ring-2 focus-visible:ring-emerald-500 outline-none">Finalizar</button>
      </div>
    </Modal>
  )}</div>;
}
