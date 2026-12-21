import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FilterX,
  Flag,
  Inbox,
  MapPin,
  RefreshCw,
  Search,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { toApiUrl } from '../utils/apiBaseUrl';
import ClosedTicketStatsModal from './ClosedTicketStatsModal';
import {
  computeTicketIndividualStats,
  formatDurationMinutes,
} from '../utils/ticketStats';
import { ticketMotives } from '../utils/ticketMotives';

const BASE_OPTIONS = [
  { id: 'ALL', label: 'Todas' },
  { id: 'PERU', label: 'Base Perú' },
  { id: 'YL', label: 'Base YL' },
];

const PERIOD_PRESETS = [
  { id: 'all', label: 'Todo' },
  { id: 'today', label: 'Hoy' },
  { id: '7d', label: '7 días' },
  { id: 'month', label: 'Este mes' },
];

const STATE_OPTIONS = [
  { id: 'todos', label: 'Todos los estados' },
  { id: 'activos', label: 'Activos' },
  { id: 'recibidos', label: 'Recibidos' },
  { id: 'en_proceso', label: 'En proceso' },
  { id: 'finalizados', label: 'Finalizados' },
];

const PRIORITY_OPTIONS = [
  { id: 'todas', label: 'Todas las prioridades' },
  { id: 'urgente', label: 'Urgente' },
  { id: 'alta', label: 'Alta' },
  { id: 'media', label: 'Media' },
  { id: 'baja', label: 'Baja' },
];

const SORT_OPTIONS = [
  { id: 'newest', label: 'Más recientes' },
  { id: 'oldest', label: 'Más antiguos' },
  { id: 'slowest', label: 'Mayor tiempo' },
];

const RATING_FACES = {
  1: { face: '☹️', label: 'Muy insatisfecho' },
  2: { face: '🙁', label: 'Insatisfecho' },
  3: { face: '😐', label: 'Neutral' },
  4: { face: '🙂', label: 'Satisfecho' },
  5: { face: '😀', label: 'Muy satisfecho' },
};

const MONTHS_SHORT_ES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

const PAGE_SIZE = 15;

function getRatingFace(score) {
  if (score == null || Number.isNaN(Number(score)) || Number(score) <= 0) {
    return { face: '😐', label: 'Sin evaluar' };
  }
  const clamped = Math.min(5, Math.max(1, Math.round(Number(score))));
  return RATING_FACES[clamped] || RATING_FACES[3];
}

function toLocalIsoDate(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTicketDayKey(dateValue) {
  if (!dateValue) return null;
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return null;
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Mexico_City',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(parsed);
  } catch {
    return toLocalIsoDate(parsed);
  }
}

function formatDayShort(isoDate) {
  if (!isoDate) return '';
  const [, mm, dd] = isoDate.split('-');
  const mIdx = Math.max(0, Math.min(11, Number(mm) - 1));
  return `${dd} ${MONTHS_SHORT_ES[mIdx]}`;
}

function formatShortStamp(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-MX', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const MOTIVE_GROUP_MAP = new Map(
  ticketMotives.map((group) => [
    group.id,
    {
      label: group.label,
      options: new Map((group.options || []).map((opt) => [opt.id, opt.label])),
    },
  ]),
);

function motiveLabel(ticket) {
  const groupEntry = ticket?.motivo_grupo ? MOTIVE_GROUP_MAP.get(ticket.motivo_grupo) : null;
  const groupText = groupEntry?.label || ticket?.motivo_grupo || '';
  const optionText = groupEntry?.options?.get(ticket?.motivo_opcion) || ticket?.motivo_opcion || '';
  if (ticket?.motivo_otro) return `${optionText || 'Otros'}: ${ticket.motivo_otro}`;
  return [groupText, optionText].filter(Boolean).join(' · ')
    || ticket?.categoria_falla
    || ticket?.titulo
    || 'Solicitud de servicio';
}

function baseDisplay(ticket) {
  const raw = String(ticket?.base_clave || ticket?.proyecto_nombre || '').toUpperCase();
  if (raw.includes('PERU')) return { key: 'PERU', label: 'Base Perú', shortLabel: 'Perú' };
  if (raw.includes('YL')) return { key: 'YL', label: 'Base YL', shortLabel: 'YL' };
  return { key: 'NONE', label: '—', shortLabel: '—' };
}

function StatusCell({ estado }) {
  if (estado === 'cerrado' || estado === 'resuelto') {
    return (
      <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <span>Finalizado</span>
      </span>
    );
  }
  if (estado === 'en_proceso') {
    return (
      <span className="inline-flex items-center gap-1.5 font-medium text-blue-700 dark:text-blue-400">
        <CircleDot className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <span>En proceso</span>
      </span>
    );
  }
  if (estado === 'rechazado' || estado === 'cancelado') {
    return (
      <span className="inline-flex items-center gap-1.5 font-medium text-red-700 dark:text-red-400">
        <XCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <span>Rechazado</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 font-medium text-amber-700 dark:text-[#FEC926]">
      <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <span>{estado === 'asignado' ? 'Asignado' : 'Recibido'}</span>
    </span>
  );
}

function PriorityCell({ prioridad }) {
  const norm = String(prioridad || '').toLowerCase();
  const tone =
    norm === 'urgente' || norm === 'critica'
      ? 'text-red-700 dark:text-red-400'
      : norm === 'alta'
        ? 'text-orange-700 dark:text-orange-400'
        : norm === 'media'
          ? 'text-amber-700 dark:text-[#FEC926]'
          : 'text-stone-500 dark:text-neutral-400';

  return (
    <span className={`inline-flex items-center gap-1 capitalize ${tone}`}>
      <Flag className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <span>{prioridad || 'baja'}</span>
    </span>
  );
}

const selectClass =
  'w-full rounded-md border border-stone-200 bg-stone-50/70 px-3 py-2 text-xs font-medium text-stone-800 outline-none transition-colors focus:border-stone-500 focus:bg-white dark:border-neutral-800 dark:bg-[#1b1b1e] dark:text-neutral-100 dark:focus:border-[#FEC926]';

export default function TicketExplorerView({
  token,
  operators = [],
  onOpenTicket,
  onDownloadPdf,
}) {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [base, setBase] = useState('ALL');
  const [technician, setTechnician] = useState('todos');
  const [stateFilter, setStateFilter] = useState('todos');
  const [priority, setPriority] = useState('todas');
  const [periodPreset, setPeriodPreset] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [page, setPage] = useState(1);

  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [statsTicket, setStatsTicket] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
      setPage(1);
    }, 220);
    return () => clearTimeout(timer);
  }, [query]);

  const applyPeriodPreset = (presetId) => {
    setPeriodPreset(presetId);
    setPage(1);
    const now = new Date();
    const todayStr = toLocalIsoDate(now);
    if (presetId === 'all') {
      setDateFrom('');
      setDateTo('');
    } else if (presetId === 'today') {
      setDateFrom(todayStr);
      setDateTo(todayStr);
    } else if (presetId === '7d') {
      const start = new Date(now);
      start.setDate(start.getDate() - 6);
      setDateFrom(toLocalIsoDate(start));
      setDateTo(todayStr);
    } else if (presetId === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      setDateFrom(toLocalIsoDate(start));
      setDateTo(todayStr);
    }
  };

  const handleDateChange = (kind, value) => {
    setPeriodPreset('custom');
    setPage(1);
    if (kind === 'from') setDateFrom(value);
    else setDateTo(value);
  };

  const handleSelectSingleDay = (dayIso) => {
    setPage(1);
    if (dateFrom === dayIso && dateTo === dayIso) {
      setPeriodPreset('all');
      setDateFrom('');
      setDateTo('');
    } else {
      setPeriodPreset('custom');
      setDateFrom(dayIso);
      setDateTo(dayIso);
    }
  };

  const clearAllFilters = () => {
    setQuery('');
    setDebouncedQuery('');
    setBase('ALL');
    setTechnician('todos');
    setStateFilter('todos');
    setPriority('todas');
    setPeriodPreset('all');
    setDateFrom('');
    setDateTo('');
    setSortBy('newest');
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    debouncedQuery ||
    base !== 'ALL' ||
    technician !== 'todos' ||
    stateFilter !== 'todos' ||
    priority !== 'todas' ||
    dateFrom ||
    dateTo
  );

  const fetchFilteredTickets = useCallback(async (silent = false) => {
    try {
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError('');

      const params = new URLSearchParams({
        estado: stateFilter,
        limite: '300',
      });
      if (debouncedQuery) params.set('q', debouncedQuery);
      if (base !== 'ALL') params.set('base', base);
      if (technician !== 'todos') params.set('tecnico', technician);
      if (priority !== 'todas') params.set('prioridad', priority);
      if (dateFrom) params.set('desde', dateFrom);
      if (dateTo) params.set('hasta', dateTo);

      const response = await fetch(toApiUrl(`/api/mesa/tickets?${params.toString()}`), {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Error ${response.status} al consultar tickets.`);
      }

      const rows = await response.json();
      setTickets(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setError(err.message || 'No fue posible consultar los tickets.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token, debouncedQuery, base, technician, stateFilter, priority, dateFrom, dateTo]);

  useEffect(() => {
    fetchFilteredTickets(false);
  }, [fetchFilteredTickets]);

  // Enrich tickets with computed business durations once per fetch
  const enrichedTickets = useMemo(
    () =>
      tickets.map((t) => ({
        ...t,
        _stats: computeTicketIndividualStats(t),
        _dayKey: getTicketDayKey(t.created_at),
      })),
    [tickets]
  );

  const sortedTickets = useMemo(() => {
    const copy = [...enrichedTickets];
    if (sortBy === 'oldest') {
      copy.sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));
    } else if (sortBy === 'slowest') {
      copy.sort((a, b) => (b._stats?.totalBusinessMinutes || 0) - (a._stats?.totalBusinessMinutes || 0));
    } else {
      copy.sort((a, b) => Number(b.id) - Number(a.id));
    }
    return copy;
  }, [enrichedTickets, sortBy]);

  // Live summary metrics over the currently filtered slice
  const metrics = useMemo(() => {
    const total = enrichedTickets.length;
    let activos = 0;
    let finalizados = 0;
    let respSum = 0;
    let respCount = 0;
    let attnSum = 0;
    let attnCount = 0;
    let cycleSum = 0;
    let cycleCount = 0;
    let ratingSum = 0;
    let ratingCount = 0;

    for (const t of enrichedTickets) {
      const closed = t.estado === 'cerrado' || t.estado === 'resuelto';
      const cancelled = t.estado === 'rechazado' || t.estado === 'cancelado';
      if (closed) finalizados += 1;
      else if (!cancelled) activos += 1;

      if (t.fecha_asignado || t.fecha_abierto) {
        respSum += t._stats.responseMinutes;
        respCount += 1;
      }
      if (t.fecha_inicio_atencion && t.fecha_resolucion) {
        attnSum += t._stats.attentionMinutes;
        attnCount += 1;
      }
      if (closed || t.fecha_resolucion) {
        cycleSum += t._stats.totalBusinessMinutes;
        cycleCount += 1;
      }
      const r = Number(t.calificacion_servicio);
      if (r >= 1 && r <= 5) {
        ratingSum += r;
        ratingCount += 1;
      }
    }

    return {
      total,
      activos,
      finalizados,
      avgResponse: respCount > 0 ? Math.round(respSum / respCount) : null,
      avgAttention: attnCount > 0 ? Math.round(attnSum / attnCount) : null,
      avgCycle: cycleCount > 0 ? Math.round(cycleSum / cycleCount) : null,
      avgRating: ratingCount > 0 ? ratingSum / ratingCount : null,
      ratingCount,
    };
  }, [enrichedTickets]);

  // Daily counts (last 14 active days in the filtered dataset)
  const dailySeries = useMemo(() => {
    const map = new Map();
    for (const t of enrichedTickets) {
      if (!t._dayKey) continue;
      const entry = map.get(t._dayKey) || { day: t._dayKey, count: 0, closed: 0 };
      entry.count += 1;
      if (t.estado === 'cerrado' || t.estado === 'resuelto') entry.closed += 1;
      map.set(t._dayKey, entry);
    }
    return Array.from(map.values())
      .sort((a, b) => a.day.localeCompare(b.day))
      .slice(-14);
  }, [enrichedTickets]);

  const maxDailyCount = useMemo(
    () => Math.max(...dailySeries.map((d) => d.count), 1),
    [dailySeries]
  );

  // Combine active operators + any technician present in historical rows
  const technicianOptions = useMemo(() => {
    const map = new Map();
    for (const op of operators) {
      if (op?.id != null) map.set(String(op.id), op.nombre || `Técnico #${op.id}`);
    }
    for (const t of tickets) {
      if (t?.tecnico_id != null && !map.has(String(t.tecnico_id))) {
        map.set(String(t.tecnico_id), t.tecnico_nombre || `Técnico #${t.tecnico_id}`);
      }
    }
    return Array.from(map.entries())
      .map(([id, nombre]) => ({ id, nombre }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [operators, tickets]);

  const totalPages = Math.max(1, Math.ceil(sortedTickets.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = sortedTickets.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const exportCsv = () => {
    if (!sortedTickets.length) return;
    const escapeCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const headers = [
      'Folio',
      'Fecha creación',
      'Base',
      'Estado',
      'Prioridad',
      'Motivo',
      'Solicitante',
      'Área',
      'Técnico',
      'Asignación (min)',
      'Atención (min)',
      'Ciclo total (min)',
      'Calificación',
    ];
    const rows = sortedTickets.map((t) => [
      t.folio || `#${t.id}`,
      t.created_at ? new Date(t.created_at).toLocaleString('es-MX') : '',
      baseDisplay(t).label,
      t.estado || '',
      t.prioridad || '',
      motiveLabel(t),
      t.solicitante_nombre || '',
      t.area_afectada || '',
      t.tecnico_nombre || 'Sin asignar',
      t._stats.responseMinutes,
      t._stats.attentionMinutes,
      t._stats.totalBusinessMinutes,
      t.calificacion_servicio ? `${t.calificacion_servicio} (${getRatingFace(t.calificacion_servicio).label})` : '',
    ]);
    const csv = `\uFEFF${[headers, ...rows].map((row) => row.map(escapeCell).join(',')).join('\r\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tickets-mesa-${toLocalIsoDate()}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const avgFace = getRatingFace(metrics.avgRating);

  return (
    <div className="space-y-5">
      {/* =============================================================== */}
      {/* BARRA UNIFICADA DE BÚSQUEDA Y FILTROS                           */}
      {/* =============================================================== */}
      <section
        aria-label="Filtros de consulta de tickets"
        className="rounded-md border border-stone-200/90 bg-white dark:border-neutral-800 dark:bg-[#141416]"
      >
        {/* Fila 1: Buscador + Base (Todas | Perú | YL) + Presets de tiempo */}
        <div className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              type="text"
              aria-label="Buscar tickets por folio, persona, motivo o técnico"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              maxLength={100}
              placeholder="Buscar por folio, solicitante, motivo, área o técnico..."
              className={`w-full rounded-md border border-stone-200 bg-stone-50/70 py-2 pl-9 text-xs text-stone-950 outline-none transition-colors placeholder:text-stone-400 focus:border-stone-500 focus:bg-white dark:border-neutral-800 dark:bg-[#1b1b1e] dark:text-white dark:focus:border-[#FEC926] ${
                query ? 'pr-8' : 'pr-3'
              }`}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-stone-400 hover:text-stone-700 dark:hover:text-neutral-200"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filtro de Base */}
            <div
              role="group"
              aria-label="Filtrar por base"
              className="inline-flex items-center rounded-md border border-stone-200 bg-stone-50 p-0.5 dark:border-neutral-800 dark:bg-neutral-900"
            >
              {BASE_OPTIONS.map((opt) => {
                const active = base === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setBase(opt.id);
                      setPage(1);
                    }}
                    className={`min-h-[30px] cursor-pointer rounded-[4px] px-3 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[#111112] text-[#FEC926] dark:bg-[#FEC926] dark:text-neutral-950'
                        : 'text-stone-600 hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Presets de tiempo */}
            <div
              role="group"
              aria-label="Filtrar por periodo rápido"
              className="inline-flex items-center rounded-md border border-stone-200 bg-stone-50 p-0.5 dark:border-neutral-800 dark:bg-neutral-900"
            >
              {PERIOD_PRESETS.map((p) => {
                const active = periodPreset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => applyPeriodPreset(p.id)}
                    className={`min-h-[30px] cursor-pointer rounded-[4px] px-2.5 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-white font-semibold text-stone-950 shadow-xs dark:bg-neutral-800 dark:text-white'
                        : 'text-stone-500 hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => fetchFilteredTickets(true)}
              disabled={refreshing}
              title="Actualizar consulta"
              aria-label="Actualizar consulta"
              className="inline-flex h-[34px] w-[34px] cursor-pointer items-center justify-center rounded-md border border-stone-200 bg-white text-stone-600 transition-colors hover:border-stone-300 hover:text-stone-950 disabled:opacity-50 dark:border-neutral-800 dark:bg-[#1b1b1e] dark:text-neutral-400 dark:hover:text-white"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin text-[#FEC926]' : ''}`} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Fila 2: Técnico, Estado, Prioridad, Rango de fechas exacto, Orden y CSV */}
        <div className="grid grid-cols-1 gap-2.5 border-t border-stone-100 p-4 dark:border-neutral-800/80 sm:grid-cols-2 lg:grid-cols-6">
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-stone-500 dark:text-neutral-400">Técnico</span>
            <select
              aria-label="Filtrar por técnico"
              value={technician}
              onChange={(e) => {
                setTechnician(e.target.value);
                setPage(1);
              }}
              className={selectClass}
            >
              <option value="todos">Todos los técnicos</option>
              <option value="sin_asignar">Sin asignar</option>
              {technicianOptions.map((op) => (
                <option key={op.id} value={op.id}>
                  {op.nombre}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-stone-500 dark:text-neutral-400">Estado</span>
            <select
              aria-label="Filtrar por estado"
              value={stateFilter}
              onChange={(e) => {
                setStateFilter(e.target.value);
                setPage(1);
              }}
              className={selectClass}
            >
              {STATE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-stone-500 dark:text-neutral-400">Prioridad</span>
            <select
              aria-label="Filtrar por prioridad"
              value={priority}
              onChange={(e) => {
                setPriority(e.target.value);
                setPage(1);
              }}
              className={selectClass}
            >
              {PRIORITY_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-stone-500 dark:text-neutral-400">Desde (día)</span>
            <input
              type="date"
              aria-label="Fecha inicial"
              value={dateFrom}
              onChange={(e) => handleDateChange('from', e.target.value)}
              className={`${selectClass} font-mono`}
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-stone-500 dark:text-neutral-400">Hasta (día)</span>
            <input
              type="date"
              aria-label="Fecha final"
              value={dateTo}
              onChange={(e) => handleDateChange('to', e.target.value)}
              className={`${selectClass} font-mono`}
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-stone-500 dark:text-neutral-400">Ordenar</span>
            <select
              aria-label="Ordenar tickets"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className={selectClass}
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Franja inferior de acciones activas y exportación */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 bg-stone-50/60 px-4 py-2.5 text-xs dark:border-neutral-800/80 dark:bg-neutral-900/40">
          <div className="flex flex-wrap items-center gap-3 text-stone-500 dark:text-neutral-400">
            <span>
              <strong className="font-mono text-stone-950 dark:text-white">{metrics.total}</strong>{' '}
              {metrics.total === 1 ? 'ticket encontrado' : 'tickets encontrados'}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex cursor-pointer items-center gap-1 font-medium text-amber-800 hover:underline dark:text-[#FEC926]"
              >
                <FilterX className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Limpiar filtros</span>
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={!sortedTickets.length}
            onClick={exportCsv}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:border-stone-300 hover:text-stone-950 disabled:cursor-not-allowed disabled:opacity-45 dark:border-neutral-700 dark:bg-[#1b1b1e] dark:text-neutral-200 dark:hover:text-white"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" strokeWidth={1.75} aria-hidden="true" />
            <span>Exportar CSV</span>
          </button>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* =============================================================== */}
      {/* RESUMEN DE MÉTRICAS Y TIEMPOS DEL FILTRO ACTUAL                 */}
      {/* =============================================================== */}
      <section
        aria-label="Resumen de tickets filtrados"
        className="grid grid-cols-2 divide-y divide-stone-200/90 overflow-hidden rounded-md border border-stone-200/90 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-[#141416] md:grid-cols-5 md:divide-x md:divide-y-0"
      >
        <div className="p-4">
          <span className="text-[11px] font-medium text-stone-500 dark:text-neutral-400">Coincidencias</span>
          <p className="mt-1 font-mono text-2xl font-bold leading-none tabular-nums text-stone-950 dark:text-white">
            {metrics.total}
          </p>
          <span className="mt-1.5 block text-[11px] text-stone-400 dark:text-neutral-500">
            {metrics.activos} activos · {metrics.finalizados} cerrados
          </span>
        </div>

        <div className="p-4">
          <span className="text-[11px] font-medium text-stone-500 dark:text-neutral-400">Asignación prom.</span>
          <p className="mt-1 font-mono text-2xl font-bold leading-none tabular-nums text-stone-950 dark:text-white">
            {formatDurationMinutes(metrics.avgResponse)}
          </p>
          <span className="mt-1.5 block text-[11px] text-stone-400 dark:text-neutral-500">
            Tiempo laboral a asignación
          </span>
        </div>

        <div className="p-4">
          <span className="text-[11px] font-medium text-stone-500 dark:text-neutral-400">Atención prom.</span>
          <p className="mt-1 font-mono text-2xl font-bold leading-none tabular-nums text-blue-700 dark:text-blue-400">
            {formatDurationMinutes(metrics.avgAttention)}
          </p>
          <span className="mt-1.5 block text-[11px] text-stone-400 dark:text-neutral-500">
            Ejecución técnica
          </span>
        </div>

        <div className="p-4">
          <span className="text-[11px] font-medium text-stone-500 dark:text-neutral-400">Ciclo total prom.</span>
          <p className="mt-1 font-mono text-2xl font-bold leading-none tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatDurationMinutes(metrics.avgCycle)}
          </p>
          <span className="mt-1.5 block text-[11px] text-stone-400 dark:text-neutral-500">
            Creación a resolución
          </span>
        </div>

        <div className="col-span-2 p-4 md:col-span-1">
          <span className="text-[11px] font-medium text-stone-500 dark:text-neutral-400">Satisfacción</span>
          <div className="mt-1 flex items-center gap-2">
            <span className="text-xl leading-none" aria-hidden="true" title={avgFace.label}>
              {avgFace.face}
            </span>
            <span className="font-mono text-2xl font-bold leading-none tabular-nums text-stone-950 dark:text-white">
              {metrics.avgRating != null ? metrics.avgRating.toFixed(1) : '—'}
            </span>
            <span className="text-xs text-stone-400">/ 5</span>
          </div>
          <span className="mt-1.5 block text-[11px] text-stone-400 dark:text-neutral-500">
            {metrics.ratingCount} {metrics.ratingCount === 1 ? 'evaluado' : 'evaluados'}
          </span>
        </div>
      </section>

      {/* =============================================================== */}
      {/* ACTIVIDAD POR DÍA (CLIC EN CUALQUIER BARRA FILTRA ESE DÍA)      */}
      {/* =============================================================== */}
      {dailySeries.length > 0 && (
        <section
          aria-label="Tickets por día"
          className="rounded-md border border-stone-200/90 bg-white p-5 dark:border-neutral-800 dark:bg-[#141416]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-stone-500 dark:text-neutral-400" strokeWidth={1.75} aria-hidden="true" />
              <h3 className="text-sm font-semibold tracking-tight text-stone-950 dark:text-white">
                Tickets por día
              </h3>
              <span className="text-xs text-stone-400 dark:text-neutral-500">
                · Haz clic en una barra para filtrar ese día exacto
              </span>
            </div>
            {dateFrom && dateFrom === dateTo && (
              <button
                type="button"
                onClick={() => handleSelectSingleDay(dateFrom)}
                className="cursor-pointer text-xs font-medium text-amber-800 hover:underline dark:text-[#FEC926]"
              >
                Viendo {formatDayShort(dateFrom)} · Ver todos los días
              </button>
            )}
          </div>

          <div
            className="mt-4 grid items-end gap-2"
            style={{ gridTemplateColumns: `repeat(${dailySeries.length}, minmax(0, 1fr))` }}
          >
            {dailySeries.map((item) => {
              const heightPct = Math.max(14, Math.round((item.count / maxDailyCount) * 100));
              const isSelectedDay = dateFrom === item.day && dateTo === item.day;
              return (
                <button
                  key={item.day}
                  type="button"
                  onClick={() => handleSelectSingleDay(item.day)}
                  title={`${formatDayShort(item.day)}: ${item.count} tickets (${item.closed} cerrados)`}
                  aria-pressed={isSelectedDay}
                  className="group flex cursor-pointer flex-col items-center outline-none"
                >
                  <span className="mb-1 font-mono text-[11px] font-semibold tabular-nums text-stone-700 dark:text-neutral-300">
                    {item.count}
                  </span>
                  <div className="flex h-20 w-full max-w-[38px] items-end justify-center">
                    <div
                      className={`w-full rounded-t-[3px] transition-colors ${
                        isSelectedDay
                          ? 'bg-[#FEC926]'
                          : 'bg-stone-800 group-hover:bg-[#FEC926] dark:bg-neutral-500 dark:group-hover:bg-[#FEC926]'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span
                    className={`mt-1.5 w-full truncate text-center text-[10px] ${
                      isSelectedDay
                        ? 'font-semibold text-stone-950 dark:text-[#FEC926]'
                        : 'text-stone-500 dark:text-neutral-400'
                    }`}
                  >
                    {formatDayShort(item.day)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* =============================================================== */}
      {/* TABLA INTERACTIVA DE RESULTADOS                                 */}
      {/* =============================================================== */}
      <section
        aria-label="Listado de tickets filtrados"
        className="overflow-hidden rounded-md border border-stone-200/90 bg-white dark:border-neutral-800 dark:bg-[#141416]"
      >
        {loading && !tickets.length ? (
          <div className="space-y-3 p-5 animate-pulse">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-12 rounded bg-stone-100 dark:bg-neutral-900" />
            ))}
          </div>
        ) : pageItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <Inbox className="h-7 w-7 text-stone-400 dark:text-neutral-600" strokeWidth={1.5} aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-stone-800 dark:text-neutral-200">
              Sin coincidencias para estos filtros
            </p>
            <p className="mt-1 text-xs text-stone-500 dark:text-neutral-400">
              Prueba cambiando la base, el técnico o ampliando el rango de fechas.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="mt-4 cursor-pointer rounded-md border border-stone-300 px-3.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-white/[0.06]"
              >
                Restablecer filtros
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Tabla de escritorio */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50/70 whitespace-nowrap text-[11px] font-semibold text-stone-500 dark:border-neutral-800 dark:bg-neutral-900/50 dark:text-neutral-400">
                    <th className="px-3 py-2.5">Folio y fecha</th>
                    <th className="px-2 py-2.5">Base</th>
                    <th className="px-2.5 py-2.5">Motivo y solicitante</th>
                    <th className="px-2 py-2.5">Técnico</th>
                    <th className="px-2 py-2.5">Prioridad</th>
                    <th className="px-2 py-2.5" title="Tiempo laboral total">Tiempo</th>
                    <th className="px-2 py-2.5">Satisfacción</th>
                    <th className="px-2 py-2.5">Estado</th>
                    <th className="px-3 py-2.5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-neutral-800/80">
                  {pageItems.map((t) => {
                    const baseInfo = baseDisplay(t);
                    const hasRating = Number(t.calificacion_servicio) >= 1 && Number(t.calificacion_servicio) <= 5;
                    const face = hasRating ? getRatingFace(t.calificacion_servicio) : null;
                    const isClosed = t.estado === 'cerrado' || t.estado === 'resuelto';
                    return (
                      <tr
                        key={t.id}
                        className="transition-colors hover:bg-stone-50/90 dark:hover:bg-neutral-800/35"
                      >
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => onOpenTicket?.(t.id)}
                            className="cursor-pointer font-mono font-semibold text-stone-950 hover:text-amber-700 hover:underline dark:text-white dark:hover:text-[#FEC926]"
                          >
                            {t.folio || `#${t.id}`}
                          </button>
                          <span className="mt-0.5 block text-[11px] text-stone-400 dark:text-neutral-500">
                            {formatShortStamp(t.created_at)}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2 py-2.5" title={baseInfo.label}>
                          <span className="inline-flex items-center gap-1 text-stone-700 dark:text-neutral-300">
                            {baseInfo.key !== 'NONE' && (
                              <MapPin className="h-3 w-3 shrink-0 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                            )}
                            <span>{baseInfo.shortLabel}</span>
                          </span>
                        </td>
                        <td className="max-w-[205px] px-2.5 py-2.5">
                          <p className="truncate font-medium text-stone-900 dark:text-neutral-100" title={motiveLabel(t)}>
                            {motiveLabel(t)}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-stone-500 dark:text-neutral-400">
                            {t.solicitante_nombre || '—'}
                            {t.area_afectada ? ` · ${t.area_afectada}` : ''}
                          </p>
                        </td>
                        <td className="max-w-[125px] truncate px-2 py-2.5 text-stone-700 dark:text-neutral-300" title={t.tecnico_nombre || 'Sin asignar'}>
                          {t.tecnico_nombre || <span className="text-stone-400 dark:text-neutral-500">Sin asignar</span>}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2.5">
                          <PriorityCell prioridad={t.prioridad} />
                        </td>
                        <td className="whitespace-nowrap px-2 py-2.5 font-mono tabular-nums text-stone-800 dark:text-neutral-200">
                          {t._stats.totalBusinessMinutes > 0 || isClosed
                            ? formatDurationMinutes(t._stats.totalBusinessMinutes)
                            : '—'}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2.5">
                          {face ? (
                            <span className="inline-flex items-center gap-1" title={`${face.label} (${t.calificacion_servicio}/5)`}>
                              <span className="text-sm leading-none" aria-hidden="true">{face.face}</span>
                              <span className="font-mono font-medium text-stone-700 dark:text-neutral-300">
                                {t.calificacion_servicio}/5
                              </span>
                            </span>
                          ) : (
                            <span className="text-stone-400 dark:text-neutral-600">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2.5">
                          <StatusCell estado={t.estado} />
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => onOpenTicket?.(t.id)}
                              title="Abrir en Mesa de trabajo"
                              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded px-1.5 text-[11px] font-medium text-stone-700 transition-colors hover:bg-stone-100 hover:text-stone-950 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white"
                            >
                              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                              <span>Abrir</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setStatsTicket(t)}
                              title="Ver tiempos y estadísticas"
                              aria-label={`Ver estadísticas de ${t.folio}`}
                              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-950 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-[#FEC926]"
                            >
                              <BarChart3 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                            {isClosed && onDownloadPdf && (
                              <button
                                type="button"
                                onClick={() => onDownloadPdf(t)}
                                title="Descargar PDF R4PTI1"
                                aria-label={`Descargar PDF de ${t.folio}`}
                                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded text-stone-500 transition-colors hover:bg-stone-100 hover:text-emerald-700 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-emerald-400"
                              >
                                <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Tarjetas limpias para móvil */}
            <div className="divide-y divide-stone-100 dark:divide-neutral-800 md:hidden">
              {pageItems.map((t) => {
                const baseInfo = baseDisplay(t);
                const hasRating = Number(t.calificacion_servicio) >= 1 && Number(t.calificacion_servicio) <= 5;
                const face = hasRating ? getRatingFace(t.calificacion_servicio) : null;
                return (
                  <div key={t.id} className="space-y-2 p-4">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono font-semibold text-stone-950 dark:text-white">
                        {t.folio || `#${t.id}`}
                      </span>
                      <StatusCell estado={t.estado} />
                    </div>
                    <p className="text-xs font-semibold text-stone-900 dark:text-neutral-100">
                      {motiveLabel(t)}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-stone-500 dark:text-neutral-400">
                      <span className="inline-flex items-center gap-1">
                        <User className="h-3 w-3" aria-hidden="true" />
                        {t.solicitante_nombre || '—'}
                      </span>
                      {baseInfo.key !== 'NONE' && <span>· {baseInfo.label}</span>}
                      <span>· {formatShortStamp(t.created_at)}</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                      <div className="flex items-center gap-3 text-stone-600 dark:text-neutral-300">
                        <span>{t.tecnico_nombre || 'Sin asignar'}</span>
                        <PriorityCell prioridad={t.prioridad} />
                        {face && (
                          <span className="inline-flex items-center gap-1">
                            <span>{face.face}</span>
                            <span className="font-mono">{t.calificacion_servicio}/5</span>
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenTicket?.(t.id)}
                        className="cursor-pointer font-semibold text-stone-900 underline dark:text-[#FEC926]"
                      >
                        Abrir
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Paginación */}
            {totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200/80 px-4 py-3 text-xs text-stone-500 dark:border-neutral-800 dark:text-neutral-400">
                <span>
                  Mostrando <strong className="font-mono text-stone-800 dark:text-neutral-200">{(safePage - 1) * PAGE_SIZE + 1}</strong>–
                  <strong className="font-mono text-stone-800 dark:text-neutral-200">{Math.min(safePage * PAGE_SIZE, sortedTickets.length)}</strong> de{' '}
                  <strong className="font-mono text-stone-800 dark:text-neutral-200">{sortedTickets.length}</strong>
                </span>
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-stone-200 px-2.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Anterior</span>
                  </button>
                  <span className="px-2 font-mono text-xs tabular-nums text-stone-600 dark:text-neutral-300">
                    {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-stone-200 px-2.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                  >
                    <span>Siguiente</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {statsTicket && (
        <ClosedTicketStatsModal
          ticket={statsTicket}
          isPinned
          onClose={() => setStatsTicket(null)}
        />
      )}
    </div>
  );
}
