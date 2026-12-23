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
  Moon,
  Play,
  RefreshCw,
  Sun,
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
import { useTheme } from '../hooks/useTheme.jsx';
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

const DENSITY_CONFIG = {
  compacto: { minWidth: '280px', padding: 'p-3.5', titleSize: 'text-sm', descClamp: 'line-clamp-2' },
  normal: { minWidth: '330px', padding: 'p-4', titleSize: 'text-[15px]', descClamp: 'line-clamp-3' },
  grande: { minWidth: '400px', padding: 'p-5', titleSize: 'text-base', descClamp: 'line-clamp-4' },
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

function priorityTone(prioridad) {
  const norm = String(prioridad || 'baja').toLowerCase();
  if (norm === 'urgente' || norm === 'critica') {
    return { label: 'Urgente', cls: 'text-red-700 dark:text-red-400 font-semibold' };
  }
  if (norm === 'alta') {
    return { label: 'Alta', cls: 'text-orange-700 dark:text-orange-400 font-semibold' };
  }
  if (norm === 'media') {
    return { label: 'Media', cls: 'text-[#855C00] dark:text-[#FEC926] font-medium' };
  }
  return { label: 'Baja', cls: 'text-stone-500 dark:text-neutral-400' };
}

function getSemaphoreTheme(ticket, nowMs) {
  const estado = String(ticket?.estado || '').toLowerCase();

  if (estado === 'en_proceso') {
    return {
      key: 'proceso',
      label: 'En proceso',
      rowBorder: 'border-l-[#FEC926]',
      rowBg: 'bg-[#FAF8F0] dark:bg-[#FEC926]/[0.08]',
      cardSurface: 'border-stone-200 dark:border-neutral-800 border-t-[3px] border-t-[#FEC926] bg-[#FAF8F0]/70 dark:bg-[#141416]',
      dot: 'bg-[#FEC926]',
      text: 'text-[#855C00] dark:text-[#FEC926]',
      solidBadge: 'bg-[#FEC926] text-neutral-950',
      blinkClass: '',
    };
  }

  if (estado === 'asignado') {
    return {
      key: 'asignado',
      label: 'Asignado',
      rowBorder: 'border-l-blue-600 dark:border-l-blue-500',
      rowBg: 'bg-blue-50/75 dark:bg-blue-500/[0.10]',
      cardSurface: 'border-stone-200 dark:border-neutral-800 border-t-[3px] border-t-blue-600 dark:border-t-blue-500 bg-blue-50/50 dark:bg-[#141416]',
      dot: 'bg-blue-600 dark:bg-blue-400',
      text: 'text-blue-700 dark:text-blue-300',
      solidBadge: 'bg-blue-600 text-white',
      blinkClass: '',
    };
  }

  const createdMs = ticket?.created_at ? new Date(ticket.created_at).getTime() : nowMs;
  const ageMs = Number.isNaN(createdMs) ? 0 : Math.max(0, nowMs - createdMs);
  if (ageMs < NEW_GREEN_WINDOW_MS) {
    return {
      key: 'nuevo_verde',
      label: 'Nuevo',
      rowBorder: 'border-l-emerald-600 dark:border-l-emerald-500',
      rowBg: 'bg-emerald-50/70 dark:bg-emerald-500/[0.08]',
      cardSurface: 'border-stone-200 dark:border-neutral-800 border-t-[3px] border-t-emerald-600 dark:border-t-emerald-500 bg-emerald-50/50 dark:bg-[#141416]',
      dot: 'bg-emerald-600 dark:bg-emerald-400',
      text: 'text-emerald-700 dark:text-emerald-400',
      solidBadge: 'bg-emerald-600 text-white',
      blinkClass: 'comanda-blink-green',
    };
  }

  return {
    key: 'sin_atender',
    label: 'Sin atender',
    rowBorder: 'border-l-red-600 dark:border-l-red-500',
    rowBg: 'bg-red-50/75 dark:bg-red-500/[0.10]',
    cardSurface: 'border-stone-200 dark:border-neutral-800 border-t-[3px] border-t-red-600 dark:border-t-red-500 bg-red-50/50 dark:bg-[#141416]',
    dot: 'bg-red-600 dark:bg-red-500 motion-safe:animate-pulse',
    text: 'text-red-700 dark:text-red-400',
    solidBadge: 'bg-red-600 text-white',
    blinkClass: 'comanda-blink-red',
  };
}

function ComandaRow({
  ticket,
  isFresh,
  nowMs,
  density,
  onSelect,
}) {
  const prio = priorityTone(ticket.prioridad);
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
      className={`group flex cursor-pointer items-center justify-between gap-3 border-l-[4px] ${
        isCompact ? 'px-3 py-2' : 'px-3.5 py-2.5'
      } text-left transition-colors hover:bg-stone-100/80 dark:hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-[#FEC926] ${sem.rowBorder} ${sem.rowBg} ${sem.blinkClass} ${
        isFresh ? 'ring-1 ring-inset ring-[#FEC926]' : ''
      }`}
    >
      {/* Bloque izquierdo: semáforo, folio, base, prioridad y motivo */}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px]">
          <span className={`inline-flex items-center gap-1.5 font-semibold ${sem.text}`}>
            <span className={`h-2 w-2 rounded-full ${sem.dot}`} aria-hidden="true" />
            <span>{sem.label}</span>
          </span>
          <span className="font-mono font-semibold text-stone-700 dark:text-neutral-200">
            {ticket.folio}
          </span>
          {ticket.base_clave && (
            <span className="rounded bg-stone-200/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-stone-700 dark:bg-white/[0.08] dark:text-neutral-300">
              {ticket.base_clave}
            </span>
          )}
          <span className={`inline-flex items-center gap-1 ${prio.cls}`}>
            <Flag className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{prio.label}</span>
          </span>
        </div>

        <div className="mt-0.5 flex min-w-0 items-baseline gap-2">
          <h3 className={`truncate font-semibold text-stone-950 dark:text-white ${density === 'grande' ? 'text-[15px]' : 'text-sm'}`}>
            {motiveLabel(ticket)}
          </h3>
          {ticket.descripcion_problema && (
            <p className="hidden min-w-0 flex-1 truncate text-xs text-stone-600 dark:text-neutral-400 sm:block">
              — {ticket.descripcion_problema}
            </p>
          )}
        </div>
      </div>

      {/* Bloque derecho: tiempo, solicitante y técnico */}
      <div className="flex shrink-0 flex-col items-end gap-0.5 text-right text-[11px]">
        <span className={`inline-flex items-center gap-1 font-mono tabular-nums font-medium ${sem.text}`}>
          <Clock className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          {elapsed}
        </span>
        <span className="max-w-[160px] truncate font-medium text-stone-800 dark:text-neutral-200">
          {ticket.solicitante_nombre || 'Sin solicitante'}
        </span>
        <span className={`max-w-[160px] truncate ${isUnassigned ? 'font-semibold text-red-700 dark:text-red-400' : 'text-stone-500 dark:text-neutral-400'}`}>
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
  const prio = priorityTone(ticket.prioridad);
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
      className={`group flex cursor-pointer flex-col justify-between gap-2.5 rounded-md border ${cfg.padding} text-left transition-colors hover:border-stone-400 dark:hover:border-neutral-600 focus-visible:outline-2 focus-visible:outline-[#FEC926] ${sem.cardSurface} ${sem.blinkClass} ${
        isFresh ? 'ring-1 ring-[#FEC926]' : ''
      }`}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="font-mono font-semibold text-stone-600 dark:text-neutral-300">
            {ticket.folio}
          </span>
          <span className={`inline-flex items-center gap-1.5 font-semibold ${sem.text}`}>
            <span className={`h-2 w-2 rounded-full ${sem.dot}`} aria-hidden="true" />
            {sem.label}
          </span>
        </div>

        <span className={`inline-flex items-center gap-1 text-[11px] ${prio.cls}`}>
          <Flag className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          {prio.label}
        </span>
      </header>

      <div className="min-w-0 space-y-1">
        <h3 className={`font-semibold leading-snug text-stone-950 dark:text-white ${cfg.titleSize}`}>
          {motiveLabel(ticket)}
        </h3>
        {ticket.descripcion_problema && (
          <p className={`text-xs leading-relaxed text-stone-600 dark:text-neutral-400 ${cfg.descClamp}`}>
            {ticket.descripcion_problema}
          </p>
        )}
      </div>

      <footer className="mt-auto space-y-1.5 border-t border-stone-200/80 pt-2 text-xs dark:border-neutral-800">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex min-w-0 items-center gap-1.5 text-stone-800 dark:text-neutral-200">
            <User className="h-3.5 w-3.5 shrink-0 text-[#855C00] dark:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate font-medium">{ticket.solicitante_nombre || 'Sin solicitante'}</span>
          </span>
          {ticket.base_clave && (
            <span className="shrink-0 rounded bg-stone-200/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-stone-700 dark:bg-white/[0.08] dark:text-neutral-300">
              {ticket.base_clave}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className={`inline-flex min-w-0 items-center gap-1.5 ${isUnassigned ? 'font-semibold text-red-700 dark:text-red-400' : 'text-stone-600 dark:text-neutral-400'}`}>
            <Users className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate">
              {ticket.tecnico_nombre || 'Sin asignar'}
            </span>
          </span>
          <span className={`inline-flex shrink-0 items-center gap-1 font-mono text-[11px] tabular-nums font-medium ${sem.text}`}>
            <Clock className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            {elapsed}
          </span>
        </div>
      </footer>
    </article>
  );
}

export default function ComandaCanvasView({ token, currentUser, onLogout }) {
  const { isDark, toggleTheme } = useTheme();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastSync, setLastSync] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [soundEnabled, setSoundEnabled] = useState(() => readBoolPref('comanda_sound_enabled', true));
  const [voiceEnabled, setVoiceEnabled] = useState(() => readBoolPref('comanda_voice_enabled', true));
  const [windowsNotifEnabled, setWindowsNotifEnabled] = useState(() => readBoolPref('comanda_win_notif_enabled', true));
  const [layoutMode, setLayoutMode] = useState(() => readStrPref('comanda_layout_mode_v2', 'rows'));
  const [density, setDensity] = useState(() => readStrPref('comanda_density', 'compacto'));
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
    void showWindowsNotification(newTickets);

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
      <div className="min-h-dvh flex items-center justify-center bg-[#F6F6F4] p-4 text-stone-950 dark:bg-[#0b0b0c] dark:text-neutral-100">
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
          className="relative w-full max-w-sm space-y-4 overflow-hidden rounded-lg border border-stone-200 bg-white p-6 dark:border-neutral-800 dark:bg-[#141416]"
        >
          <span className="absolute inset-x-0 top-0 h-[2px] bg-[#FEC926]" aria-hidden="true" />
          <div className="flex items-center gap-3">
            <ItzLogo variant={isDark ? 'blanco' : 'principal'} className="h-7 w-auto" alt="ITZ Oil & Gas" />
            <div className="h-5 w-px bg-stone-200 dark:bg-neutral-800" aria-hidden="true" />
            <h1 className="text-base font-semibold tracking-tight text-stone-950 dark:text-white">Comanda Monitor</h1>
          </div>
          <p className="text-xs text-stone-600 dark:text-neutral-400">
            Ingresa la clave de acceso del monitor para visualizar los tickets en vivo.
          </p>
          <input
            type="password"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder="Clave de acceso"
            autoFocus
            className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-950 placeholder:text-stone-400 focus:border-stone-950 focus:outline-none dark:border-neutral-700 dark:bg-[#1b1b1e] dark:text-white dark:focus:border-[#FEC926]"
          />
          <button
            type="submit"
            className="w-full cursor-pointer rounded-md bg-[#FEC926] px-4 py-2 text-sm font-semibold text-neutral-950 hover:bg-[#eab515]"
          >
            Entrar al monitor
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex flex-col bg-[#F6F6F4] text-stone-950 dark:bg-[#0b0b0c] dark:text-neutral-100 select-none">
      {/* Barra superior homogénea con el panel principal */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white px-3 py-2 dark:border-neutral-800 dark:bg-[#141416]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Marca + Título */}
          <div className="flex items-center gap-2.5">
            <ItzLogo variant={isDark ? 'blanco' : 'principal'} className="h-6 w-auto" alt="ITZ Oil & Gas" />
            <div className="h-5 w-px bg-stone-200 dark:bg-neutral-800" aria-hidden="true" />
            <div className="flex items-center gap-2">
              <h1 className="text-[15px] font-semibold tracking-tight text-stone-950 dark:text-white">
                Comanda
              </h1>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400 motion-safe:animate-ping" />
                En vivo
              </span>
              <span className="hidden sm:inline font-mono text-[11px] tabular-nums text-stone-500 dark:text-neutral-400">
                {lastSync
                  ? lastSync.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
                  : '…'}
              </span>
            </div>
          </div>

          {/* Contadores rápidos */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <div className="flex items-center gap-1.5 rounded-md border border-stone-200 bg-stone-50 px-2 py-0.5 dark:border-neutral-800 dark:bg-[#1b1b1e]">
              <span className="text-stone-500 dark:text-neutral-400">Activos</span>
              <span className="font-mono font-semibold tabular-nums text-stone-950 dark:text-white">{stats.total}</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-md border border-stone-200 bg-[#FAF8F0] px-2 py-0.5 dark:border-neutral-800 dark:bg-[#FEC926]/10">
              <span className="text-[#855C00] dark:text-[#FEC926]">Pend.</span>
              <span className="font-mono font-semibold tabular-nums text-[#855C00] dark:text-[#FEC926]">{stats.nuevos}</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-md border border-stone-200 bg-blue-50/70 px-2 py-0.5 dark:border-neutral-800 dark:bg-blue-500/10">
              <span className="text-blue-700 dark:text-blue-300">Asig.</span>
              <span className="font-mono font-semibold tabular-nums text-blue-700 dark:text-blue-300">{stats.asignados}</span>
            </div>
            {stats.urgentes > 0 && (
              <div className="flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 dark:border-red-900/50 dark:bg-red-500/10">
                <AlertTriangle className="h-3 w-3 text-red-700 dark:text-red-400" strokeWidth={1.75} aria-hidden="true" />
                <span className="font-mono font-semibold tabular-nums text-red-700 dark:text-red-300">{stats.urgentes}</span>
              </div>
            )}
          </div>

          {/* Controles compactos */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="hidden xl:inline font-mono text-xs font-semibold tabular-nums text-stone-700 dark:text-neutral-200 pr-1" title={dateStr}>
              {clockStr}
            </span>

            <button
              type="button"
              onClick={handleTestAlert}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#FEC926] px-2.5 py-1 text-[11px] font-semibold text-neutral-950 transition-colors hover:bg-[#eab515]"
              title="Probar sonido, voz y notificación de Windows"
            >
              <Play className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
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
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                soundEnabled
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : 'border-stone-200 bg-white text-stone-500 hover:text-stone-900 dark:border-neutral-800 dark:bg-[#1b1b1e] dark:text-neutral-400 dark:hover:text-white'
              }`}
              title={soundEnabled ? 'Silenciar alertas de sonido' : 'Activar alertas de sonido'}
            >
              {soundEnabled ? <Volume2 className="h-3 w-3" strokeWidth={1.75} /> : <VolumeX className="h-3 w-3" strokeWidth={1.75} />}
              <span className="hidden sm:inline">{soundEnabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => setVoiceEnabled((prev) => !prev)}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                voiceEnabled && soundEnabled
                  ? 'border-[#FEC926]/60 bg-[#FAF8F0] text-[#855C00] dark:border-[#FEC926]/40 dark:bg-[#FEC926]/10 dark:text-[#FEC926]'
                  : 'border-stone-200 bg-white text-stone-500 hover:text-stone-900 dark:border-neutral-800 dark:bg-[#1b1b1e] dark:text-neutral-400 dark:hover:text-white'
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
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                windowsNotifEnabled && notifPermission === 'granted'
                  ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800/60 dark:bg-blue-500/15 dark:text-blue-300'
                  : 'border-stone-200 bg-white text-stone-500 hover:text-stone-900 dark:border-neutral-800 dark:bg-[#1b1b1e] dark:text-neutral-400 dark:hover:text-white'
              }`}
              title="Notificaciones de escritorio en Windows"
            >
              {windowsNotifEnabled ? <Bell className="h-3 w-3" strokeWidth={1.75} /> : <BellOff className="h-3 w-3" strokeWidth={1.75} />}
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex cursor-pointer items-center justify-center rounded-md border border-stone-200 bg-white p-1 text-stone-600 transition-colors hover:border-stone-300 hover:text-stone-950 dark:border-neutral-800 dark:bg-[#1b1b1e] dark:text-neutral-400 dark:hover:border-neutral-700 dark:hover:text-white"
              title={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
            >
              {isDark ? <Sun className="h-3.5 w-3.5 text-[#FEC926]" strokeWidth={1.75} /> : <Moon className="h-3.5 w-3.5" strokeWidth={1.75} />}
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex cursor-pointer items-center justify-center rounded-md border border-stone-200 bg-white p-1 text-stone-600 transition-colors hover:border-stone-300 hover:text-stone-950 dark:border-neutral-800 dark:bg-[#1b1b1e] dark:text-neutral-400 dark:hover:border-neutral-700 dark:hover:text-white"
              title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
              aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" strokeWidth={1.75} /> : <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.75} />}
            </button>

            {canManageTickets && (
              <a
                href="/"
                className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-stone-700 transition-colors hover:border-stone-300 hover:text-stone-950 dark:border-neutral-800 dark:bg-[#1b1b1e] dark:text-neutral-300 dark:hover:border-neutral-700 dark:hover:text-white"
                title="Ir al panel administrativo"
              >
                <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
              </a>
            )}

            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex cursor-pointer items-center justify-center rounded-md border border-stone-200 bg-white p-1 text-stone-500 transition-colors hover:border-red-300 hover:text-red-700 dark:border-neutral-800 dark:bg-[#1b1b1e] dark:text-neutral-400 dark:hover:border-red-900/50 dark:hover:text-red-400"
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            )}
          </div>
        </div>

        {/* Barra secundaria: vista segmentada, filtros y leyenda semáforo */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2 text-[11px] dark:border-neutral-800/80">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center rounded-md border border-stone-200 bg-white p-0.5 dark:border-neutral-800 dark:bg-[#1b1b1e]">
              {[
                { id: 'rows', label: 'Filas', icon: List },
                { id: 'canvas', label: 'Tarjetas', icon: LayoutGrid },
                { id: 'columns', label: 'Columnas', icon: Columns3 },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = layoutMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLayoutMode(opt.id)}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-[4px] px-2 py-0.5 font-medium transition-colors ${
                      active
                        ? 'bg-[#111112] text-[#FEC926] dark:bg-[#FEC926] dark:text-neutral-950 font-semibold'
                        : 'text-stone-600 hover:bg-stone-100 hover:text-stone-950 dark:text-neutral-400 dark:hover:bg-neutral-800/70 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-3 w-3" strokeWidth={1.75} />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {availableBases.length > 0 && (
              <select
                value={baseFilter}
                onChange={(e) => setBaseFilter(e.target.value)}
                aria-label="Filtrar por base"
                className="rounded-md border border-stone-200 bg-stone-50/70 px-2 py-1 text-[11px] text-stone-900 focus:border-stone-400 focus:outline-none dark:border-neutral-800 dark:bg-[#1b1b1e] dark:text-neutral-200 dark:focus:border-[#FEC926]"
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
              className="rounded-md border border-stone-200 bg-stone-50/70 px-2 py-1 text-[11px] text-stone-900 focus:border-stone-400 focus:outline-none dark:border-neutral-800 dark:bg-[#1b1b1e] dark:text-neutral-200 dark:focus:border-[#FEC926]"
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
              className="inline-flex cursor-pointer items-center rounded-md border border-stone-200 bg-white p-1 text-stone-600 transition-colors hover:border-stone-300 hover:text-stone-950 dark:border-neutral-800 dark:bg-[#1b1b1e] dark:text-neutral-400 dark:hover:text-white"
              title="Actualizar ahora"
            >
              <RefreshCw className="h-3 w-3" strokeWidth={1.75} />
            </button>
          </div>

          {/* Leyenda de semáforo */}
          <div className="flex flex-wrap items-center gap-2.5 text-[10px] font-semibold text-stone-600 dark:text-neutral-300">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
              Nuevo (&lt;5m)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-red-600 dark:bg-red-500" />
              Sin atender (&ge;5m)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-blue-600 dark:bg-blue-400" />
              Asignado
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#FEC926]" />
              En proceso
            </span>
          </div>
        </div>
      </header>

      {/* Banner de desbloqueo de audio / notificaciones */}
      {soundEnabled && !audioUnlocked && (
        <div className="border-b border-[#FEC926]/40 bg-[#FAF8F0] px-3 py-2 dark:border-[#FEC926]/30 dark:bg-[#FEC926]/10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-[#855C00] dark:text-[#FEC926]">
              Activa el audio para escuchar el timbre y los avisos de tickets nuevos en este monitor.
            </p>
            <button
              type="button"
              onClick={handleUnlockAudioAndNotifications}
              className="cursor-pointer rounded-md bg-[#FEC926] px-3 py-1 text-xs font-semibold text-neutral-950 transition-colors hover:bg-[#eab515]"
            >
              Activar sonido y avisos
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="mx-3 mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Área principal */}
      <main className="flex-1 p-2.5 sm:p-3">
        {loading ? (
          <div className="grid place-items-center py-20 text-stone-500 dark:text-neutral-400">
            <div className="flex flex-col items-center gap-3">
              <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#FEC926] border-t-transparent" />
              <p className="text-xs font-medium">Cargando comanda de tickets…</p>
            </div>
          </div>
        ) : filteredTickets.length === 0 ? (
          <div className="grid place-items-center rounded-lg border border-stone-200 bg-white py-20 text-center dark:border-neutral-800 dark:bg-[#141416]">
            <div className="space-y-1.5 px-4">
              <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
              <h2 className="text-sm font-semibold text-stone-950 dark:text-white">Sin tickets pendientes</h2>
              <p className="text-xs text-stone-500 dark:text-neutral-400">
                En cuanto llegue un nuevo ticket aparecerá aquí automáticamente.
              </p>
            </div>
          </div>
        ) : layoutMode === 'rows' ? (
          <section
            aria-label="Lista de comanda en filas"
            className="overflow-hidden rounded-lg border border-stone-200 bg-white divide-y divide-stone-100 dark:border-neutral-800 dark:bg-[#141416] dark:divide-neutral-800/80"
          >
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
            className="grid gap-3"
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
          <section aria-label="Comanda por columnas" className="grid gap-3 lg:grid-cols-3">
            {[
              { key: 'nuevos', title: 'Por atender', accent: 'border-stone-200 dark:border-neutral-800 text-stone-950 dark:text-white', bar: 'bg-red-600 dark:bg-red-500', items: columns.nuevos },
              { key: 'asignados', title: 'Asignados', accent: 'border-stone-200 dark:border-neutral-800 text-blue-700 dark:text-blue-300', bar: 'bg-blue-600 dark:bg-blue-500', items: columns.asignados },
              { key: 'enProceso', title: 'En proceso', accent: 'border-stone-200 dark:border-neutral-800 text-[#855C00] dark:text-[#FEC926]', bar: 'bg-[#FEC926]', items: columns.enProceso },
            ].map((col) => (
              <div key={col.key} className="relative flex flex-col overflow-hidden rounded-lg border border-stone-200 bg-white p-3 dark:border-neutral-800 dark:bg-[#141416]">
                <span className={`absolute inset-x-0 top-0 h-[2px] ${col.bar}`} aria-hidden="true" />
                <div className={`mb-2.5 flex items-center justify-between border-b pb-2 ${col.accent}`}>
                  <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em]">{col.title}</h2>
                  <span className="rounded bg-stone-100 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-stone-800 dark:bg-white/[0.08] dark:text-neutral-200">
                    {col.items.length}
                  </span>
                </div>
                <div className="flex flex-col gap-2.5">
                  {col.items.length === 0 ? (
                    <p className="py-8 text-center text-xs text-stone-400 dark:text-neutral-500">Sin tickets en esta columna</p>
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

      {/* Modal de detalle homogéneo */}
      {selectedTicket && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
          onClick={() => setSelectedTicket(null)}
        >
          <div
            className="relative w-full max-w-lg overflow-hidden rounded-lg border border-stone-200 bg-white p-5 text-stone-950 shadow-xl dark:border-neutral-800 dark:bg-[#141416] dark:text-neutral-100"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="absolute inset-x-0 top-0 h-[2px] bg-[#FEC926]" aria-hidden="true" />
            <div className="flex items-start justify-between gap-3 border-b border-stone-200 pb-3 dark:border-neutral-800">
              <div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono font-semibold text-stone-600 dark:text-neutral-300">{selectedTicket.folio}</span>
                  <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${getSemaphoreTheme(selectedTicket, nowMs).solidBadge}`}>
                    {getSemaphoreTheme(selectedTicket, nowMs).label}
                  </span>
                </div>
                <h2 className="mt-1 text-lg font-semibold tracking-tight text-stone-950 dark:text-white">{motiveLabel(selectedTicket)}</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTicket(null)}
                className="cursor-pointer rounded-md p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-white/[0.06] dark:hover:text-white"
                aria-label="Cerrar detalle"
              >
                <X className="h-5 w-5" strokeWidth={1.75} />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm">
              {selectedTicket.descripcion_problema && (
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-stone-500 dark:text-neutral-400">Descripción</p>
                  <p className="mt-1 whitespace-pre-wrap text-stone-700 dark:text-neutral-200">{selectedTicket.descripcion_problema}</p>
                </div>
              )}
              {selectedTicket.observaciones_solicitante && (
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-stone-500 dark:text-neutral-400">Observaciones</p>
                  <p className="mt-1 whitespace-pre-wrap text-stone-600 dark:text-neutral-300">{selectedTicket.observaciones_solicitante}</p>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3 rounded-md border border-stone-200 bg-stone-50/70 p-3 text-xs dark:border-neutral-800 dark:bg-[#1b1b1e]">
                <div>
                  <span className="text-stone-500 dark:text-neutral-400">Solicitante</span>
                  <p className="mt-0.5 font-semibold text-stone-950 dark:text-white">{selectedTicket.solicitante_nombre || 'N/D'}</p>
                </div>
                <div>
                  <span className="text-stone-500 dark:text-neutral-400">Técnico asignado</span>
                  <p className="mt-0.5 font-semibold text-stone-950 dark:text-white">{selectedTicket.tecnico_nombre || 'Sin asignar'}</p>
                </div>
                <div>
                  <span className="text-stone-500 dark:text-neutral-400">Área / Base</span>
                  <p className="mt-0.5 font-semibold text-stone-950 dark:text-white">
                    {[selectedTicket.area_afectada, selectedTicket.base_clave].filter(Boolean).join(' · ') || 'N/D'}
                  </p>
                </div>
                <div>
                  <span className="text-stone-500 dark:text-neutral-400">Creado</span>
                  <p className="mt-0.5 font-semibold tabular-nums text-stone-950 dark:text-white">{formatElapsed(selectedTicket.created_at, nowMs)}</p>
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-stone-200 pt-4 dark:border-neutral-800">
              {canManageTickets && selectedTicket.estado !== 'en_proceso' && (
                <button
                  type="button"
                  disabled={startingId === selectedTicket.id}
                  onClick={() => handleStartAttention(selectedTicket)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-[#FEC926] px-4 py-2 text-xs font-semibold text-neutral-950 transition-colors hover:bg-[#eab515] disabled:opacity-50"
                >
                  <Monitor className="h-4 w-4" strokeWidth={1.75} />
                  <span>{startingId === selectedTicket.id ? 'Iniciando…' : 'Iniciar atención'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedTicket(null)}
                className="cursor-pointer rounded-md border border-stone-300 px-4 py-2 text-xs font-medium text-stone-800 hover:bg-stone-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-white/[0.06]"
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
