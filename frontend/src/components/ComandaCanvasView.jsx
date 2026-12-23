import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Columns3,
  ExternalLink,
  Flag,
  LayoutGrid,
  List,
  LogOut,
  Maximize2,
  Minimize2,
  Monitor,
  Play,
  RefreshCw,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { toApiUrl } from '../utils/apiBaseUrl';
import {
  playAlertChime,
  speakMessage,
  unlockAudio,
} from '../utils/voiceNotifier';
import ItzLogo from './ui/ItzLogo';

const POLL_INTERVAL_MS = 5000;
const NEW_GREEN_WINDOW_MS = 5 * 60 * 1000; // 5 minutos en verde para tickets recién llegados

const PRIORITY_RANK = {
  urgente: 0,
  critica: 0,
  alta: 1,
  media: 2,
  baja: 3,
};

const STATE_LABELS = {
  nuevo: 'Nuevo',
  abierto: 'Abierto',
  pendiente_aprobacion: 'Pendiente',
  asignado: 'Asignado',
  en_proceso: 'En proceso',
};

const DENSITY_CONFIG = {
  compacto: { minWidth: '280px', padding: 'p-3.5', titleSize: 'text-sm', descClamp: 'line-clamp-2' },
  normal: { minWidth: '330px', padding: 'p-4', titleSize: 'text-base', descClamp: 'line-clamp-3' },
  grande: { minWidth: '400px', padding: 'p-5', titleSize: 'text-lg', descClamp: 'line-clamp-4' },
};

function readBoolPref(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === 'true';
  } catch {
    return fallback;
  }
}

function readStrPref(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function writePref(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Ignorar errores de almacenamiento local.
  }
}

function motiveLabel(ticket) {
  if (ticket?.motivo_otro) {
    return `${ticket.motivo_opcion || 'Otros'}: ${ticket.motivo_otro}`;
  }
  return ticket?.motivo_opcion || ticket?.titulo || ticket?.categoria_falla || 'Solicitud de servicio';
}

function formatElapsed(dateValue, nowMs) {
  if (!dateValue) return 'Reciente';
  const created = new Date(dateValue).getTime();
  if (Number.isNaN(created)) return 'Reciente';
  const diffSec = Math.max(0, Math.floor((nowMs - created) / 1000));
  if (diffSec < 60) return 'Hace un momento';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `Hace ${mins} min`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
}

function priorityStyle(prioridad) {
  const norm = String(prioridad || 'baja').toLowerCase();
  if (norm === 'urgente' || norm === 'critica') {
    return {
      label: 'Urgente',
      badge: 'border-red-500/40 bg-red-500/15 text-red-300',
      border: 'border-red-500/60',
      bar: 'bg-red-500',
    };
  }
  if (norm === 'alta') {
    return {
      label: 'Alta',
      badge: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
      border: 'border-orange-500/50',
      bar: 'bg-orange-500',
    };
  }
  if (norm === 'media') {
    return {
      label: 'Media',
      badge: 'border-[#FEC926]/40 bg-[#FEC926]/15 text-[#FEC926]',
      border: 'border-[#FEC926]/40',
      bar: 'bg-[#FEC926]',
    };
  }
  return {
    label: 'Baja',
    badge: 'border-neutral-700 bg-neutral-800/80 text-neutral-300',
    border: 'border-neutral-800',
    bar: 'bg-neutral-600',
  };
}

function getSemaphoreTheme(ticket, nowMs) {
  const estado = String(ticket?.estado || '').toLowerCase();

  if (estado === 'en_proceso') {
    return {
      key: 'proceso',
      label: 'En proceso',
      rowBg: 'border-[#FEC926]/65 bg-[#FEC926]/[0.12]',
      bar: 'bg-[#FEC926]',
      badge: 'bg-[#FEC926] text-neutral-950',
      dot: 'bg-[#FEC926]',
      timeTone: 'text-[#FEC926]',
    };
  }

  if (estado === 'asignado') {
    return {
      key: 'asignado',
      label: 'Asignado',
      rowBg: 'border-blue-500/75 bg-blue-600/[0.20]',
      bar: 'bg-blue-500',
      badge: 'bg-blue-600 text-white',
      dot: 'bg-blue-400',
      timeTone: 'text-blue-300',
    };
  }

  // Nuevo / Abierto / Pendiente: verde los primeros 5 minutos, luego rojo recordando que no ha sido atendido.
  const createdMs = ticket?.created_at ? new Date(ticket.created_at).getTime() : nowMs;
  const ageMs = Number.isNaN(createdMs) ? 0 : Math.max(0, nowMs - createdMs);
  const isWithinGreenWindow = ageMs < NEW_GREEN_WINDOW_MS;

  if (isWithinGreenWindow) {
    return {
      key: 'nuevo_verde',
      label: 'Nuevo',
      rowBg: 'border-emerald-500/70 bg-emerald-500/[0.14]',
      bar: 'bg-emerald-500',
      badge: 'bg-emerald-500 text-neutral-950',
      dot: 'bg-emerald-400',
      timeTone: 'text-emerald-300',
    };
  }

  return {
    key: 'sin_atender',
    label: 'Sin atender',
    rowBg: 'border-red-500/75 bg-red-500/[0.15]',
    bar: 'bg-red-500',
    badge: 'bg-red-600 text-white motion-safe:animate-pulse',
    dot: 'bg-red-500',
    timeTone: 'text-red-300 font-bold',
  };
}

function ComandaRow({
  ticket,
  isFresh,
  nowMs,
  density,
  onSelect,
}) {
  const prio = priorityStyle(ticket.prioridad);
  const sem = getSemaphoreTheme(ticket, nowMs);
  const elapsed = formatElapsed(ticket.created_at, nowMs);
  const isUnassigned = !ticket.tecnico_id;
  const isCompact = density === 'compacto';

  return (
    <article
      onClick={() => onSelect(ticket)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(ticket);
        }
      }}
      tabIndex={0}
      role="button"
      aria-label={`Ticket ${ticket.folio}: ${motiveLabel(ticket)}`}
      className={`group relative flex cursor-pointer items-center justify-between gap-2.5 overflow-hidden rounded-lg border ${
        isCompact ? 'px-3 py-2' : 'px-3.5 py-2.5'
      } text-left transition-colors hover:brightness-110 focus-visible:outline-2 focus-visible:outline-[#FEC926] ${sem.rowBg} ${
        isFresh ? 'ring-1 ring-white/60' : ''
      }`}
    >
      {/* Barra lateral semáforo */}
      <div className={`absolute inset-y-0 left-0 w-1.5 ${sem.bar}`} />

      {/* Bloque izquierdo: estado semáforo, folio, motivo y descripción en 1 línea */}
      <div className="min-w-0 flex-1 pl-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${sem.badge}`}>
            {sem.label}
          </span>
          <span className="font-mono text-xs font-bold tracking-tight text-white">
            {ticket.folio}
          </span>
          {ticket.base_clave && (
            <span className="rounded bg-black/35 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-neutral-200">
              {ticket.base_clave}
            </span>
          )}
          <span className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${prio.badge}`}>
            <Flag className="h-2.5 w-2.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            {prio.label}
          </span>
        </div>

        <div className="mt-1 flex min-w-0 items-baseline gap-2">
          <h3 className={`truncate font-bold text-white ${density === 'grande' ? 'text-base' : 'text-sm'}`}>
            {motiveLabel(ticket)}
          </h3>
          {ticket.descripcion_problema && (
            <p className="hidden min-w-0 flex-1 truncate text-xs text-neutral-300 sm:block">
              — {ticket.descripcion_problema}
            </p>
          )}
        </div>
      </div>

      {/* Bloque derecho: solicitante, técnico y tiempo transcurrido */}
      <div className="flex shrink-0 flex-col items-end gap-1 text-right text-[11px]">
        <span className={`inline-flex items-center gap-1 font-mono tabular-nums ${sem.timeTone}`}>
          <Clock className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          {elapsed}
        </span>
        <span className="max-w-[150px] truncate font-medium text-neutral-200">
          {ticket.solicitante_nombre || 'Sin solicitante'}
        </span>
        <span className={`max-w-[150px] truncate ${isUnassigned ? 'font-bold text-red-300' : 'text-neutral-300'}`}>
          {ticket.tecnico_nombre || 'Sin asignar'}
        </span>
      </div>
    </article>
  );
}

function ComandaCard({
  ticket,
  isFresh,
  nowMs,
  density,
  onSelect,
}) {
  const prio = priorityStyle(ticket.prioridad);
  const sem = getSemaphoreTheme(ticket, nowMs);
  const cfg = DENSITY_CONFIG[density] || DENSITY_CONFIG.normal;
  const elapsed = formatElapsed(ticket.created_at, nowMs);
  const isUnassigned = !ticket.tecnico_id;

  return (
    <article
      onClick={() => onSelect(ticket)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(ticket);
        }
      }}
      tabIndex={0}
      role="button"
      aria-label={`Ticket ${ticket.folio}: ${motiveLabel(ticket)}`}
      className={`group relative flex cursor-pointer flex-col justify-between gap-2.5 overflow-hidden rounded-xl border ${cfg.padding} text-left transition-all hover:brightness-110 focus-visible:outline-2 focus-visible:outline-[#FEC926] ${sem.rowBg} ${
        isFresh ? 'ring-1 ring-white/60' : ''
      }`}
    >
      {/* Barra superior semáforo */}
      <div className={`absolute inset-x-0 top-0 h-1.5 ${sem.bar}`} />

      {/* Header de tarjeta */}
      <header className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-sm font-bold tracking-tight text-white">
            {ticket.folio}
          </span>
          <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${sem.badge}`}>
            {sem.label}
          </span>
        </div>

        <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${prio.badge}`}>
          <Flag className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
          {prio.label}
        </span>
      </header>

      {/* Contenido principal */}
      <div className="min-w-0 space-y-1">
        <h3 className={`font-bold leading-snug text-white ${cfg.titleSize}`}>
          {motiveLabel(ticket)}
        </h3>
        {ticket.descripcion_problema && (
          <p className={`text-xs leading-relaxed text-neutral-200 ${cfg.descClamp}`}>
            {ticket.descripcion_problema}
          </p>
        )}
      </div>

      {/* Pie con solicitante, área/base, técnico y tiempo */}
      <footer className="mt-auto space-y-1.5 border-t border-white/[0.1] pt-2 text-xs text-neutral-300">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex min-w-0 items-center gap-1.5 text-neutral-100">
            <User className="h-3.5 w-3.5 shrink-0 text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate font-medium">{ticket.solicitante_nombre || 'Sin solicitante'}</span>
          </span>
          {ticket.base_clave && (
            <span className="shrink-0 rounded bg-black/35 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-neutral-200">
              {ticket.base_clave}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className={`inline-flex min-w-0 items-center gap-1.5 ${isUnassigned ? 'text-red-300 font-bold' : 'text-neutral-200'}`}>
            <Users className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate">
              {ticket.tecnico_nombre || 'Sin asignar'}
            </span>
          </span>
          <span className={`inline-flex shrink-0 items-center gap-1 font-mono text-[11px] tabular-nums ${sem.timeTone}`}>
            <Clock className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            {elapsed}
          </span>
        </div>
      </footer>
    </article>
  );
}

export default function ComandaCanvasView({ token, currentUser, onLogout }) {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastSync, setLastSync] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Preferencias persistentes para el monitor / mini PC
  const [soundEnabled, setSoundEnabled] = useState(() => readBoolPref('comanda_sound_enabled', true));
  const [voiceEnabled, setVoiceEnabled] = useState(() => readBoolPref('comanda_voice_enabled', true));
  const [windowsNotifEnabled, setWindowsNotifEnabled] = useState(() => readBoolPref('comanda_win_notif_enabled', true));
  const [layoutMode, setLayoutMode] = useState(() => readStrPref('comanda_layout_mode_v2', 'rows')); // 'rows' | 'canvas' | 'columns'
  const [density, setDensity] = useState(() => readStrPref('comanda_density', 'compacto')); // 'compacto' | 'normal' | 'grande'
  const [baseFilter, setBaseFilter] = useState('todas');
  const [priorityFilter, setPriorityFilter] = useState('todas');

  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [notifPermission, setNotifPermission] = useState(() => (
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  ));
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [startingId, setStartingId] = useState(null);
  const [freshTickets, setFreshTickets] = useState(() => new Map());
  const [comandaKey, setComandaKey] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get('key');
      if (fromUrl) {
        localStorage.setItem('comanda_access_key', fromUrl);
        return fromUrl;
      }
      return localStorage.getItem('comanda_access_key') || '';
    } catch {
      return '';
    }
  });
  const [requiresKey, setRequiresKey] = useState(false);
  const [keyInput, setKeyInput] = useState('');

  const knownIdsRef = useRef(null);
  const audioUnlockedRef = useRef(false);
  const soundEnabledRef = useRef(soundEnabled);
  const voiceEnabledRef = useRef(voiceEnabled);
  const windowsNotifRef = useRef(windowsNotifEnabled);

  useEffect(() => { soundEnabledRef.current = soundEnabled; writePref('comanda_sound_enabled', soundEnabled); }, [soundEnabled]);
  useEffect(() => { voiceEnabledRef.current = voiceEnabled; writePref('comanda_voice_enabled', voiceEnabled); }, [voiceEnabled]);
  useEffect(() => { windowsNotifRef.current = windowsNotifEnabled; writePref('comanda_win_notif_enabled', windowsNotifEnabled); }, [windowsNotifEnabled]);
  useEffect(() => { writePref('comanda_layout_mode_v2', layoutMode); }, [layoutMode]);
  useEffect(() => { writePref('comanda_density', density); }, [density]);

  // Reloj en vivo (cada segundo para el reloj, también actualiza tiempos transcurridos)
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      setFreshTickets((prev) => {
        if (prev.size === 0) return prev;
        let changed = false;
        const next = new Map();
        prev.forEach((expiresAt, id) => {
          if (expiresAt > now) next.set(id, expiresAt);
          else changed = true;
        });
        return changed ? next : prev;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Sincronizar estado de pantalla completa
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const showWindowsNotification = useCallback(async (ticketList) => {
    if (!windowsNotifRef.current || typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted') return;

    const items = ticketList.slice(0, 3);
    for (const item of items) {
      const title = `Nuevo ticket ${item.folio || ''}`.trim();
      const body = `${motiveLabel(item)}\nSolicita: ${item.solicitante_nombre || 'Usuario'}${item.area_afectada ? ` · ${item.area_afectada}` : ''}`;
      const options = {
        body,
        tag: `comanda-ticket-${item.id}`,
        renotify: true,
        requireInteraction: String(item.prioridad || '').toLowerCase() === 'urgente',
      };
      try {
        const reg = await navigator.serviceWorker?.getRegistration?.();
        if (reg?.showNotification) {
          await reg.showNotification(title, options);
        } else {
          new Notification(title, options);
        }
      } catch {
        // Ignorar si el navegador bloquea notificaciones en segundo plano.
      }
    }
  }, []);

  const triggerAlertsForTickets = useCallback(async (newTickets) => {
    if (!newTickets.length) return;

    // 1. Notificación nativa de Windows
    void showWindowsNotification(newTickets);

    // 2. Sonido (timbre suave tipo siguiente turno) + Voz femenina
    if (!soundEnabledRef.current) return;

    const played = await playAlertChime('turno');
    if (played) {
      audioUnlockedRef.current = true;
      setAudioUnlocked(true);
    }

    if (voiceEnabledRef.current) {
      setTimeout(() => {
        speakMessage('Tienes un ticket nuevo.', { preferFemale: true, rate: 0.96, pitch: 1.1 });
      }, 650);
    }
  }, [showWindowsNotification]);

  const handleUnlockAudioAndNotifications = useCallback(async () => {
    const ok = await unlockAudio();
    if (ok) {
      audioUnlockedRef.current = true;
      setAudioUnlocked(true);
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        const perm = await Notification.requestPermission();
        setNotifPermission(perm);
      } catch {
        // Ignorar
      }
    }
  }, []);

  const handleTestAlert = useCallback(async () => {
    await handleUnlockAudioAndNotifications();
    const sample = [{
      id: `test-${Date.now()}`,
      folio: 'PRUEBA-001',
      prioridad: 'media',
      motivo_opcion: 'Tienes un ticket nuevo',
      solicitante_nombre: currentUser?.nombre || 'Mesa de Ayuda',
      area_afectada: 'Monitor Comanda',
    }];
    await triggerAlertsForTickets(sample);
  }, [handleUnlockAudioAndNotifications, triggerAlertsForTickets, currentUser?.nombre]);

  const fetchTickets = useCallback(async () => {
    try {
      const headers = {};
      if (comandaKey) headers['X-Comanda-Key'] = comandaKey;
      const response = await fetch(toApiUrl('/api/mesa/comanda/tickets'), {
        headers,
        cache: 'no-store',
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        if (response.status === 401 && data.requiresKey) {
          setRequiresKey(true);
          setLoading(false);
          return;
        }
        throw new Error(data.error || `Error ${response.status}`);
      }
      setRequiresKey(false);
      const rows = await response.json();
      const list = Array.isArray(rows) ? rows : [];

      if (knownIdsRef.current === null) {
        knownIdsRef.current = new Set(list.map((t) => t.id));
      } else {
        const newlyArrived = list.filter((t) => !knownIdsRef.current.has(t.id));
        list.forEach((t) => knownIdsRef.current.add(t.id));
        if (newlyArrived.length > 0) {
          const expiresAt = Date.now() + NEW_GREEN_WINDOW_MS;
          setFreshTickets((prev) => {
            const next = new Map(prev);
            newlyArrived.forEach((t) => next.set(t.id, expiresAt));
            return next;
          });
          void triggerAlertsForTickets(newlyArrived);
        }
      }

      setTickets(list);
      setLastSync(new Date());
      setError('');
    } catch (err) {
      setError(err.message || 'No fue posible actualizar los tickets');
    } finally {
      setLoading(false);
    }
  }, [comandaKey, triggerAlertsForTickets]);

  useEffect(() => {
    fetchTickets();
    const timer = setInterval(fetchTickets, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [fetchTickets]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignorar si el navegador restringe pantalla completa.
    }
  };

  const handleStartAttention = async (ticket) => {
    if (!ticket) return;
    setStartingId(ticket.id);
    try {
      const response = await fetch(toApiUrl(`/api/mesa/tickets/${ticket.id}/iniciar`), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'No fue posible iniciar atención');
      }
      setSelectedTicket(null);
      await fetchTickets();
    } catch (err) {
      setError(err.message);
    } finally {
      setStartingId(null);
    }
  };

  const availableBases = useMemo(() => {
    const set = new Set();
    tickets.forEach((t) => {
      if (t.base_clave) set.add(String(t.base_clave).toUpperCase());
    });
    return Array.from(set).sort();
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    return tickets
      .filter((t) => {
        if (baseFilter !== 'todas' && String(t.base_clave || '').toUpperCase() !== baseFilter) return false;
        if (priorityFilter !== 'todas') {
          const p = String(t.prioridad || '').toLowerCase();
          if (priorityFilter === 'urgente') {
            if (p !== 'urgente' && p !== 'critica') return false;
          } else if (p !== priorityFilter) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        const aFresh = freshTickets.has(a.id) ? 0 : 1;
        const bFresh = freshTickets.has(b.id) ? 0 : 1;
        if (aFresh !== bFresh) return aFresh - bFresh;

        const aRank = PRIORITY_RANK[String(a.prioridad || 'baja').toLowerCase()] ?? 3;
        const bRank = PRIORITY_RANK[String(b.prioridad || 'baja').toLowerCase()] ?? 3;
        if (aRank !== bRank) return aRank - bRank;

        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
  }, [tickets, baseFilter, priorityFilter, freshTickets]);

  const stats = useMemo(() => {
    let nuevos = 0;
    let asignados = 0;
    let enProceso = 0;
    let urgentes = 0;
    filteredTickets.forEach((t) => {
      if (t.estado === 'en_proceso') enProceso += 1;
      else if (t.estado === 'asignado') asignados += 1;
      else nuevos += 1;

      const p = String(t.prioridad || '').toLowerCase();
      if (p === 'urgente' || p === 'critica' || p === 'alta') urgentes += 1;
    });
    return { total: filteredTickets.length, nuevos, asignados, enProceso, urgentes };
  }, [filteredTickets]);

  const columns = useMemo(() => ({
    nuevos: filteredTickets.filter((t) => !['asignado', 'en_proceso'].includes(t.estado)),
    asignados: filteredTickets.filter((t) => t.estado === 'asignado'),
    enProceso: filteredTickets.filter((t) => t.estado === 'en_proceso'),
  }), [filteredTickets]);

  const clockStr = useMemo(() => new Date(nowMs).toLocaleTimeString('es-MX', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }), [nowMs]);

  const dateStr = useMemo(() => new Date(nowMs).toLocaleDateString('es-MX', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  }), [nowMs]);

  const canManageTickets = Boolean(token && ['admin', 'supervisor', 'tecnico'].includes(currentUser?.role));
  const gridCfg = DENSITY_CONFIG[density] || DENSITY_CONFIG.normal;

  if (requiresKey) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[#0B0B0D] p-4 text-neutral-100">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = keyInput.trim();
            if (!trimmed) return;
            writePref('comanda_access_key', trimmed);
            setComandaKey(trimmed);
            setRequiresKey(false);
            setLoading(true);
          }}
          className="w-full max-w-sm space-y-4 rounded-2xl border border-white/15 bg-[#151518] p-6 shadow-2xl"
        >
          <div className="flex items-center gap-3">
            <ItzLogo variant="blanco" className="h-8 w-auto" alt="ITZ Oil & Gas" />
            <div className="h-5 w-px bg-white/10" aria-hidden="true" />
            <h1 className="text-base font-bold text-white">Comanda Monitor</h1>
          </div>
          <p className="text-xs text-neutral-400">
            Ingresa la clave de acceso del monitor para visualizar los tickets en vivo.
          </p>
          <input
            type="password"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder="Clave de acceso"
            autoFocus
            className="w-full rounded-lg border border-white/15 bg-[#0B0B0D] px-3 py-2 text-sm text-white placeholder:text-neutral-500 focus:border-[#FEC926] focus:outline-none"
          />
          <button
            type="submit"
            className="w-full cursor-pointer rounded-lg bg-[#FEC926] px-4 py-2 text-sm font-extrabold text-neutral-950 hover:bg-[#eab515]"
          >
            Entrar al monitor
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex flex-col bg-[#0B0B0D] text-neutral-100 select-none">
      {/* Barra superior compacta estilo monitor / comanda */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#111114]/95 px-3 py-2 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Marca + Título */}
          <div className="flex items-center gap-2.5">
            <ItzLogo variant="blanco" className="h-6 w-auto" alt="ITZ Oil & Gas" />
            <div className="h-5 w-px bg-white/10" aria-hidden="true" />
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-extrabold tracking-tight text-white sm:text-base">
                Comanda
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 motion-safe:animate-ping" />
                En vivo
              </span>
              <span className="hidden sm:inline text-[11px] font-mono text-neutral-400">
                {lastSync
                  ? lastSync.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
                  : '…'}
              </span>
            </div>
          </div>

          {/* Contadores rápidos */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <div className="flex items-center gap-1 rounded border border-white/[0.08] bg-[#18181c] px-2 py-0.5">
              <span className="text-neutral-400">Activos</span>
              <span className="font-mono font-bold tabular-nums text-white">{stats.total}</span>
            </div>
            <div className="flex items-center gap-1 rounded border border-[#FEC926]/30 bg-[#FEC926]/10 px-2 py-0.5">
              <span className="text-[#FEC926]">Pend.</span>
              <span className="font-mono font-bold tabular-nums text-[#FEC926]">{stats.nuevos}</span>
            </div>
            <div className="flex items-center gap-1 rounded border border-sky-500/30 bg-sky-500/10 px-2 py-0.5">
              <span className="text-sky-300">Proc.</span>
              <span className="font-mono font-bold tabular-nums text-sky-300">{stats.enProceso}</span>
            </div>
            {stats.urgentes > 0 && (
              <div className="flex items-center gap-1 rounded border border-red-500/40 bg-red-500/15 px-2 py-0.5">
                <AlertTriangle className="h-3 w-3 text-red-400" aria-hidden="true" />
                <span className="font-mono font-bold tabular-nums text-red-200">{stats.urgentes}</span>
              </div>
            )}
          </div>

          {/* Controles compactos */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="hidden xl:inline font-mono text-sm font-extrabold tabular-nums text-white pr-1" title={dateStr}>
              {clockStr}
            </span>

            <button
              type="button"
              onClick={handleTestAlert}
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-white/15 bg-white/[0.06] px-2 py-1 text-[11px] font-semibold text-neutral-100 transition-colors hover:bg-white/[0.12]"
              title="Probar sonido, voz y notificación de Windows"
            >
              <Play className="h-3 w-3 text-[#FEC926]" aria-hidden="true" />
              <span>Probar</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (!soundEnabled) {
                  void handleUnlockAudioAndNotifications();
                }
                setSoundEnabled((prev) => !prev);
              }}
              className={`inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold transition-colors ${
                soundEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                  : 'border-neutral-700 bg-neutral-800 text-neutral-400 hover:text-white'
              }`}
              title={soundEnabled ? 'Silenciar alertas de sonido' : 'Activar alertas de sonido'}
            >
              {soundEnabled ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
              <span className="hidden sm:inline">{soundEnabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => setVoiceEnabled((prev) => !prev)}
              className={`inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold transition-colors ${
                voiceEnabled && soundEnabled
                  ? 'border-[#FEC926]/40 bg-[#FEC926]/15 text-[#FEC926]'
                  : 'border-neutral-700 bg-neutral-800 text-neutral-400 hover:text-white'
              }`}
              title="Leer en voz alta los tickets nuevos"
            >
              <span>Voz {voiceEnabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
                  const perm = await Notification.requestPermission();
                  setNotifPermission(perm);
                }
                setWindowsNotifEnabled((prev) => !prev);
              }}
              className={`inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold transition-colors ${
                windowsNotifEnabled && notifPermission === 'granted'
                  ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                  : 'border-neutral-700 bg-neutral-800 text-neutral-400 hover:text-white'
              }`}
              title="Notificaciones de escritorio en Windows"
            >
              {windowsNotifEnabled ? <Bell className="h-3 w-3" /> : <BellOff className="h-3 w-3" />}
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex cursor-pointer items-center justify-center rounded border border-white/15 bg-white/[0.06] p-1 text-neutral-200 transition-colors hover:bg-white/[0.12]"
              title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
              aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>

            {canManageTickets && (
              <a
                href="/"
                className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/[0.06] px-2 py-1 text-[11px] font-medium text-neutral-200 transition-colors hover:bg-white/[0.12]"
                title="Ir al panel administrativo"
              >
                <ExternalLink className="h-3 w-3" />
              </a>
            )}

            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex cursor-pointer items-center justify-center rounded border border-white/10 p-1 text-neutral-400 transition-colors hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300"
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Barra secundaria: vista, filtros y leyenda semáforo */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded border border-white/10 bg-[#18181c] p-0.5">
              <button
                type="button"
                onClick={() => setLayoutMode('rows')}
                className={`inline-flex cursor-pointer items-center gap-1 rounded px-2 py-0.5 font-semibold transition-colors ${
                  layoutMode === 'rows' ? 'bg-[#FEC926] text-neutral-950' : 'text-neutral-400 hover:text-white'
                }`}
              >
                <List className="h-3 w-3" />
                <span>Filas</span>
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('canvas')}
                className={`inline-flex cursor-pointer items-center gap-1 rounded px-2 py-0.5 font-semibold transition-colors ${
                  layoutMode === 'canvas' ? 'bg-[#FEC926] text-neutral-950' : 'text-neutral-400 hover:text-white'
                }`}
              >
                <LayoutGrid className="h-3 w-3" />
                <span>Tarjetas</span>
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('columns')}
                className={`inline-flex cursor-pointer items-center gap-1 rounded px-2 py-0.5 font-semibold transition-colors ${
                  layoutMode === 'columns' ? 'bg-[#FEC926] text-neutral-950' : 'text-neutral-400 hover:text-white'
                }`}
              >
                <Columns3 className="h-3 w-3" />
                <span>Columnas</span>
              </button>
            </div>

            {availableBases.length > 0 && (
              <select
                value={baseFilter}
                onChange={(e) => setBaseFilter(e.target.value)}
                aria-label="Filtrar por base"
                className="rounded border border-white/10 bg-[#18181c] px-2 py-1 text-[11px] text-neutral-200 focus:border-[#FEC926] focus:outline-none"
              >
                <option value="todas">Bases</option>
                {availableBases.map((base) => (
                  <option key={base} value={base}>{base}</option>
                ))}
              </select>
            )}

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              aria-label="Filtrar por prioridad"
              className="rounded border border-white/10 bg-[#18181c] px-2 py-1 text-[11px] text-neutral-200 focus:border-[#FEC926] focus:outline-none"
            >
              <option value="todas">Prioridad</option>
              <option value="urgente">Urgente</option>
              <option value="alta">Alta</option>
              <option value="media">Media</option>
              <option value="baja">Baja</option>
            </select>

            <button
              type="button"
              onClick={fetchTickets}
              className="inline-flex cursor-pointer items-center rounded border border-white/10 bg-[#18181c] p-1 text-neutral-300 transition-colors hover:text-white"
              title="Actualizar ahora"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
          </div>

          {/* Leyenda de semáforo */}
          <div className="flex flex-wrap items-center gap-2.5 text-[10px] font-semibold text-neutral-300">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Nuevo (&lt;5m)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-red-500" />
              Sin atender (&ge;5m)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-blue-500" />
              Asignado
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#FEC926]" />
              En proceso
            </span>
          </div>
        </div>
      </header>

      {/* Banner de desbloqueo de audio / notificaciones para Windows */}
      {soundEnabled && !audioUnlocked && (
        <div className="border-b border-[#FEC926]/30 bg-[#FEC926]/10 px-4 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-medium text-[#FEC926] sm:text-sm">
              Los navegadores bloquean el sonido automático hasta hacer clic. Activa el audio para escuchar los tickets nuevos en este monitor.
            </p>
            <button
              type="button"
              onClick={handleUnlockAudioAndNotifications}
              className="cursor-pointer rounded-lg bg-[#FEC926] px-3.5 py-1.5 text-xs font-extrabold text-neutral-950 transition-colors hover:bg-[#eab515]"
            >
              Activar sonido y avisos de Windows
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="mx-4 mt-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
          {error}
        </div>
      )}

      {/* Área principal Canvas */}
      <main className="flex-1 p-2.5 sm:p-3">
        {loading ? (
          <div className="grid place-items-center py-24 text-neutral-400">
            <div className="flex flex-col items-center gap-3">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#FEC926] border-t-transparent" />
              <p className="text-sm">Cargando comanda de tickets…</p>
            </div>
          </div>
        ) : filteredTickets.length === 0 ? (
          <div className="grid place-items-center rounded-2xl border border-dashed border-white/10 bg-[#121215] py-24 text-center">
            <div className="space-y-2 px-4">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" strokeWidth={1.5} />
              <h2 className="text-lg font-bold text-white">Sin tickets pendientes</h2>
              <p className="text-sm text-neutral-400">
                En cuanto llegue un nuevo ticket aparecerá aquí automáticamente con alerta de sonido.
              </p>
            </div>
          </div>
        ) : layoutMode === 'rows' ? (
          <section aria-label="Lista de comanda en filas" className="flex flex-col gap-2">
            {filteredTickets.map((ticket) => (
              <ComandaRow
                key={ticket.id}
                ticket={ticket}
                isFresh={freshTickets.has(ticket.id)}
                nowMs={nowMs}
                density={density}
                onSelect={setSelectedTicket}
              />
            ))}
          </section>
        ) : layoutMode === 'canvas' ? (
          <section
            aria-label="Canvas de tickets activos"
            className="grid gap-4"
            style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${gridCfg.minWidth}, 1fr))` }}
          >
            {filteredTickets.map((ticket) => (
              <ComandaCard
                key={ticket.id}
                ticket={ticket}
                isFresh={freshTickets.has(ticket.id)}
                nowMs={nowMs}
                density={density}
                onSelect={setSelectedTicket}
              />
            ))}
          </section>
        ) : (
          <section aria-label="Comanda por columnas" className="grid gap-4 lg:grid-cols-3">
            {[
              { key: 'nuevos', title: 'Por atender', accent: 'border-[#FEC926]/50 text-[#FEC926]', items: columns.nuevos },
              { key: 'asignados', title: 'Asignados', accent: 'border-violet-500/50 text-violet-300', items: columns.asignados },
              { key: 'enProceso', title: 'En proceso', accent: 'border-sky-500/50 text-sky-300', items: columns.enProceso },
            ].map((col) => (
              <div key={col.key} className="flex flex-col rounded-xl border border-white/[0.08] bg-[#111114] p-3">
                <div className={`mb-3 flex items-center justify-between border-b pb-2 ${col.accent}`}>
                  <h2 className="text-sm font-extrabold uppercase tracking-wider">{col.title}</h2>
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums text-white">
                    {col.items.length}
                  </span>
                </div>
                <div className="flex flex-col gap-3">
                  {col.items.length === 0 ? (
                    <p className="py-8 text-center text-xs text-neutral-500">Sin tickets en esta columna</p>
                  ) : (
                    col.items.map((ticket) => (
                      <ComandaCard
                        key={ticket.id}
                        ticket={ticket}
                        isFresh={freshTickets.has(ticket.id)}
                        nowMs={nowMs}
                        density={density}
                        onSelect={setSelectedTicket}
                      />
                    ))
                  )}
                </div>
              </div>
            ))}
          </section>
        )}
      </main>

      {/* Modal rápido de detalle al hacer clic en una comanda */}
      {selectedTicket && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => setSelectedTicket(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#16161a] p-6 text-neutral-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold text-[#FEC926]">{selectedTicket.folio}</span>
                  <span className={`rounded px-2 py-0.5 text-xs font-extrabold uppercase ${getSemaphoreTheme(selectedTicket, nowMs).badge}`}>
                    {getSemaphoreTheme(selectedTicket, nowMs).label}
                  </span>
                </div>
                <h2 className="mt-1 text-lg font-bold text-white">{motiveLabel(selectedTicket)}</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTicket(null)}
                className="cursor-pointer rounded-lg p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white"
                aria-label="Cerrar detalle"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm">
              {selectedTicket.descripcion_problema && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">Descripción</p>
                  <p className="mt-1 whitespace-pre-wrap text-neutral-200">{selectedTicket.descripcion_problema}</p>
                </div>
              )}
              {selectedTicket.observaciones_solicitante && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">Observaciones</p>
                  <p className="mt-1 whitespace-pre-wrap text-neutral-300">{selectedTicket.observaciones_solicitante}</p>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-[#111114] p-3 text-xs">
                <div>
                  <span className="text-neutral-400">Solicitante</span>
                  <p className="mt-0.5 font-semibold text-white">{selectedTicket.solicitante_nombre || 'N/D'}</p>
                </div>
                <div>
                  <span className="text-neutral-400">Técnico asignado</span>
                  <p className="mt-0.5 font-semibold text-white">{selectedTicket.tecnico_nombre || 'Sin asignar'}</p>
                </div>
                <div>
                  <span className="text-neutral-400">Área / Base</span>
                  <p className="mt-0.5 font-semibold text-white">
                    {[selectedTicket.area_afectada, selectedTicket.base_clave].filter(Boolean).join(' · ') || 'N/D'}
                  </p>
                </div>
                <div>
                  <span className="text-neutral-400">Creado</span>
                  <p className="mt-0.5 font-semibold text-white">{formatElapsed(selectedTicket.created_at, nowMs)}</p>
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-white/10 pt-4">
              {canManageTickets && selectedTicket.estado !== 'en_proceso' && (
                <button
                  type="button"
                  disabled={startingId === selectedTicket.id}
                  onClick={() => handleStartAttention(selectedTicket)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#FEC926] px-4 py-2 text-xs font-extrabold text-neutral-950 transition-colors hover:bg-[#eab515] disabled:opacity-50"
                >
                  <Monitor className="h-4 w-4" />
                  <span>{startingId === selectedTicket.id ? 'Iniciando…' : 'Iniciar atención'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedTicket(null)}
                className="cursor-pointer rounded-lg border border-white/15 px-4 py-2 text-xs font-semibold text-neutral-200 hover:bg-white/10"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
