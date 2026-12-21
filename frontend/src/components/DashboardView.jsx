import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Clock,
  FileCheck2,
  HardDrive,
  Laptop,
  Mail,
  MapPin,
  Monitor,
  RefreshCw,
  Ticket,
  User,
  Wrench,
  X,
} from 'lucide-react';
import {
  DonutChart,
  HorizontalBarChart,
  RadialGauge,
  TimeSeriesDotChart,
  VerticalBarChart,
} from './ui/AdminCharts';
import {
  aggregateClosedByCategory,
  aggregateClosedByRating,
  aggregateClosedBySubmotive,
  aggregateClosedByTechnician,
  formatDurationMinutes,
} from '../utils/ticketStats';
import { ticketMotives } from '../utils/ticketMotives';

const BASE_OPTIONS = [
  { id: 'ALL', label: 'Todas' },
  { id: 'PERU', label: 'Base Perú' },
  { id: 'YL', label: 'Base YL' },
];

const MONTHS_UPPER_ES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

const RATING_FACES = {
  5: { face: '😀', label: 'Muy satisfecho' },
  4: { face: '🙂', label: 'Satisfecho' },
  3: { face: '😐', label: 'Neutral' },
  2: { face: '🙁', label: 'Insatisfecho' },
  1: { face: '☹️', label: 'Muy insatisfecho' },
};

const MOTIVE_LABEL_MAP = new Map(
  ticketMotives.flatMap((group) => [
    [group.id, group.label],
    ...(group.options || []).map((opt) => [`${group.id}:${opt.id}`, `${group.label} · ${opt.label}`]),
    ...(group.options || []).map((opt) => [opt.id, opt.label]),
  ])
);

function formatMotiveDisplay(raw = '') {
  const clean = String(raw || '').trim();
  if (!clean) return 'General';
  if (MOTIVE_LABEL_MAP.has(clean)) return MOTIVE_LABEL_MAP.get(clean);
  if (clean.includes(' · ')) {
    const [g, o] = clean.split(' · ').map((s) => s.trim());
    const gLabel = MOTIVE_LABEL_MAP.get(g) || g;
    const oLabel = MOTIVE_LABEL_MAP.get(`${g}:${o}`)?.split(' · ')[1] || MOTIVE_LABEL_MAP.get(o) || o;
    return oLabel && oLabel.toLowerCase() !== gLabel.toLowerCase() ? `${gLabel} · ${oLabel}` : gLabel;
  }
  return clean;
}

function getMotiveIcon(label = '') {
  const norm = String(label).toLowerCase();
  if (norm.includes('correo') || norm.includes('outlook')) return Mail;
  if (norm.includes('equipo') || norm.includes('laptop') || norm.includes('programa') || norm.includes('instalar')) return Laptop;
  if (norm.includes('copia') || norm.includes('respaldo') || norm.includes('archivo')) return HardDrive;
  if (norm.includes('mantenimiento') || norm.includes('revisión') || norm.includes('revision')) return Wrench;
  if (norm.includes('soporte') || norm.includes('red') || norm.includes('internet')) return Monitor;
  return Ticket;
}

function getRatingFaceMeta(score) {
  if (score == null || Number.isNaN(Number(score))) {
    return { face: '😐', label: 'Sin evaluaciones' };
  }
  const clamped = Math.min(5, Math.max(1, Math.round(Number(score))));
  return RATING_FACES[clamped] || RATING_FACES[3];
}

const PRIORITY_DOT = {
  urgente: { label: 'Urgente', dot: 'bg-red-600', text: 'text-red-700 dark:text-red-400' },
  critica: { label: 'Urgente', dot: 'bg-red-600', text: 'text-red-700 dark:text-red-400' },
  alta: { label: 'Alta', dot: 'bg-amber-600', text: 'text-amber-700 dark:text-amber-400' },
  media: { label: 'Media', dot: 'bg-[#FEC926]', text: 'text-stone-700 dark:text-neutral-300' },
  baja: { label: 'Baja', dot: 'bg-stone-400', text: 'text-stone-500 dark:text-neutral-400' },
};

const TICKET_STATE_LABEL = {
  nuevo: { label: 'Recibido', dot: 'bg-[#FEC926]' },
  abierto: { label: 'Recibido', dot: 'bg-[#FEC926]' },
  pendiente_aprobacion: { label: 'Recibido', dot: 'bg-[#FEC926]' },
  asignado: { label: 'Asignado', dot: 'bg-stone-500' },
  en_proceso: { label: 'En proceso', dot: 'bg-blue-600' },
  cerrado: { label: 'Finalizado', dot: 'bg-emerald-600' },
  resuelto: { label: 'Finalizado', dot: 'bg-emerald-600' },
};

function getEquipmentStateColor(nombre = '') {
  const norm = nombre.toLowerCase();
  if (norm.includes('asignado')) return '#059669';
  if (norm.includes('resguardo')) return '#FEC926';
  if (norm.includes('mantenimiento')) return '#2563EB';
  if (norm.includes('baja')) return '#DC2626';
  return '#78716C';
}

function normalizeEquipmentStateKey(nombre = '') {
  const norm = String(nombre).toLowerCase();
  if (norm.includes('asignado')) return 'asignado';
  if (norm.includes('resguardo')) return 'resguardo';
  if (norm.includes('mantenimiento')) return 'mantenimiento';
  if (norm.includes('baja')) return 'baja';
  if (norm.includes('validar')) return 'por_validar';
  return norm.replace(/\s+/g, '_') || 'otro';
}

const FLEET_STATE_META = {
  resguardo: {
    key: 'resguardo',
    field: 'resguardo',
    label: 'Resguardo',
    metricLabel: 'En resguardo',
    plural: 'en resguardo',
    title: 'Composición del resguardo por categoría',
    computoSub: 'Disponibilidad real para asignación inmediata',
    accentText: 'text-amber-700 dark:text-[#FEC926]',
    dotClass: 'bg-[#FEC926]',
    barClass: 'bg-[#FEC926]',
    barHex: '#FEC926',
    secondaryField: 'asignados',
    secondaryShort: 'asig.',
    secondaryClass: 'text-emerald-700 dark:text-emerald-400',
  },
  asignado: {
    key: 'asignado',
    field: 'asignados',
    label: 'Asignado',
    metricLabel: 'Asignados',
    plural: 'asignados',
    title: 'Composición de asignados por categoría',
    computoSub: 'Equipos de cómputo actualmente en uso por personal',
    accentText: 'text-emerald-700 dark:text-emerald-400',
    dotClass: 'bg-emerald-600',
    barClass: 'bg-emerald-600',
    barHex: '#059669',
    secondaryField: 'resguardo',
    secondaryShort: 'resg.',
    secondaryClass: 'text-amber-700 dark:text-[#FEC926]',
  },
  mantenimiento: {
    key: 'mantenimiento',
    field: 'mantenimiento',
    label: 'Mantenimiento',
    metricLabel: 'En mantenimiento',
    plural: 'en mantenimiento',
    title: 'Composición en mantenimiento por categoría',
    computoSub: 'Equipos de cómputo en servicio técnico o revisión',
    accentText: 'text-blue-700 dark:text-blue-400',
    dotClass: 'bg-blue-600',
    barClass: 'bg-blue-600',
    barHex: '#2563EB',
    secondaryField: 'asignados',
    secondaryShort: 'asig.',
    secondaryClass: 'text-emerald-700 dark:text-emerald-400',
  },
  baja: {
    key: 'baja',
    field: 'bajas',
    label: 'Baja',
    metricLabel: 'En baja',
    plural: 'en baja',
    title: 'Composición de bajas por categoría',
    computoSub: 'Equipos de cómputo retirados de operación',
    accentText: 'text-red-700 dark:text-red-400',
    dotClass: 'bg-red-600',
    barClass: 'bg-red-600',
    barHex: '#DC2626',
    secondaryField: 'value',
    secondaryShort: 'act.',
    secondaryClass: 'text-stone-500 dark:text-neutral-400',
  },
  por_validar: {
    key: 'por_validar',
    field: 'por_validar',
    label: 'Por validar',
    metricLabel: 'Por validar',
    plural: 'por validar',
    title: 'Composición por validar por categoría',
    computoSub: 'Equipos de cómputo pendientes de verificación',
    accentText: 'text-stone-700 dark:text-neutral-300',
    dotClass: 'bg-stone-500',
    barClass: 'bg-stone-500',
    barHex: '#78716C',
    secondaryField: 'value',
    secondaryShort: 'act.',
    secondaryClass: 'text-stone-500 dark:text-neutral-400',
  },
};

function parseCalendarTile(dateStr) {
  if (!dateStr) return { day: '--', month: 'S/F' };
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return { day: '--', month: 'S/F' };
  return {
    day: String(date.getDate()).padStart(2, '0'),
    month: MONTHS_UPPER_ES[date.getMonth()] || 'MES',
  };
}

function AnimatedNumber({ value, decimals = 0 }) {
  const target = Number(value) || 0;
  const [display, setDisplay] = useState(target);
  const prevRef = useRef(target);

  useEffect(() => {
    const startVal = prevRef.current;
    prevRef.current = target;
    if (startVal === target) {
      setDisplay(target);
      return undefined;
    }
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reduced) {
      setDisplay(target);
      return undefined;
    }

    const duration = 360;
    const startTime = performance.now();
    let frameId = null;

    const step = (now) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(startVal + (target - startVal) * eased);
      if (t < 1) frameId = requestAnimationFrame(step);
      else setDisplay(target);
    };

    frameId = requestAnimationFrame(step);
    return () => {
      if (frameId) cancelAnimationFrame(frameId);
    };
  }, [target]);

  if (decimals > 0) return display.toFixed(decimals);
  return Math.round(display).toLocaleString('es-MX');
}

function MiniProgressRing({ value = 0, size = 46, strokeWidth = 4, color = '#FEC926' }) {
  const safeVal = value == null || Number.isNaN(Number(value)) ? 0 : Math.min(100, Math.max(0, Number(value)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (safeVal / 100) * circumference;

  return (
    <div className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full -rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          className="stroke-stone-200 dark:stroke-neutral-800"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
      </svg>
      <span className="pointer-events-none absolute font-mono text-[10px] font-bold tabular-nums text-stone-900 dark:text-white">
        {value == null ? '—' : `${Math.round(safeVal)}%`}
      </span>
    </div>
  );
}

function ChapterHeading({ id, icon: Icon, title, meta = '', actions = null }) {
  return (
    <div id={id} className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200/90 pb-3 pt-1 dark:border-neutral-800">
      <div className="flex items-center gap-2">
        <Icon className="h-4 w-4 text-stone-700 dark:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
        <h2 className="text-[15px] font-semibold tracking-tight text-stone-950 dark:text-white">
          {title}
        </h2>
        {meta && (
          <span className="hidden text-xs text-stone-400 dark:text-neutral-500 sm:inline">
            · {meta}
          </span>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-4 text-xs">{actions}</div>}
    </div>
  );
}

export default function DashboardView({ token, onNavigateTab }) {
  const [selectedBase, setSelectedBase] = useState('ALL');
  const [selectedCategoryId, setSelectedCategoryId] = useState(null);
  const [selectedFleetState, setSelectedFleetState] = useState(null);
  const [motiveScope, setMotiveScope] = useState('area');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const fetchDashboardStats = useCallback(async (baseId, silent = false) => {
    try {
      if (silent) setIsRefreshing(true);
      else setLoading(true);
      setError(null);

      const query = baseId && baseId !== 'ALL' ? `?base=${encodeURIComponent(baseId)}` : '';
      const res = await fetch(`/api/dashboard/stats${query}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Error ${res.status} al cargar estadísticas`);
      }

      const json = await res.json();
      setData(json);
    } catch (err) {
      console.error('Error fetching dashboard stats:', err);
      setError(err.message || 'No fue posible cargar el panel de inicio.');
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, [token]);

  useEffect(() => {
    fetchDashboardStats(selectedBase, data !== null);
  }, [selectedBase, fetchDashboardStats]);

  useEffect(() => {
    if (!selectedFleetState) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSelectedFleetState(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedFleetState]);

  const handleRefresh = () => {
    fetchDashboardStats(selectedBase, true);
  };

  const scrollToBlock = (blockId) => {
    const el = document.getElementById(blockId);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const resumen = data?.resumen || {};
  const porCategoria = data?.porCategoria || [];
  const porEstado = data?.porEstado || [];
  const kpisMantenimiento = data?.kpisMantenimiento || {};
  const proximosMantenimientos = data?.proximosMantenimientos || [];
  const mesaResumen = data?.mesaTickets?.resumen || {};
  const mesaTickets = data?.mesaTickets?.tickets || [];

  const activeBaseLabel = BASE_OPTIONS.find((b) => b.id === selectedBase)?.label || 'Todas';

  const equipmentCounts = useMemo(() => {
    let asignados = 0;
    let resguardo = 0;
    let bajas = 0;
    let mantenimiento = 0;
    for (const est of porEstado) {
      const norm = String(est.estado_nombre || '').toLowerCase();
      const qty = Number(est.cantidad) || 0;
      if (norm.includes('asignado')) asignados += qty;
      else if (norm.includes('resguardo')) resguardo += qty;
      else if (norm.includes('baja')) bajas += qty;
      else if (norm.includes('mantenimiento')) mantenimiento += qty;
    }
    return { asignados, resguardo, bajas, mantenimiento };
  }, [porEstado]);

  const equipoEstadoChartData = useMemo(
    () =>
      porEstado.map((est) => ({
        key: normalizeEquipmentStateKey(est.estado_nombre),
        estadoId: est.estado_id,
        label: est.estado_nombre,
        value: Number(est.cantidad) || 0,
        color: getEquipmentStateColor(est.estado_nombre),
      })),
    [porEstado]
  );

  const totalEquiposPorEstado = useMemo(
    () => equipoEstadoChartData.reduce((sum, item) => sum + item.value, 0),
    [equipoEstadoChartData]
  );

  const hasGranularCategoryStates = useMemo(
    () => porCategoria.some((cat) => cat.asignados != null || cat.resguardo != null),
    [porCategoria]
  );

  const categoriasConEstado = useMemo(
    () =>
      porCategoria.map((cat) => ({
        key: cat.tipo_id,
        label: cat.tipo_nombre,
        value: Number(cat.cantidad) || 0,
        asignados: cat.asignados != null ? Number(cat.asignados) || 0 : null,
        resguardo: cat.resguardo != null ? Number(cat.resguardo) || 0 : null,
        mantenimiento: cat.mantenimiento != null ? Number(cat.mantenimiento) || 0 : null,
        bajas: cat.bajas != null ? Number(cat.bajas) || 0 : null,
        por_validar: cat.por_validar != null ? Number(cat.por_validar) || 0 : null,
      })),
    [porCategoria]
  );

  const categoriasActivas = useMemo(
    () => categoriasConEstado.filter((cat) => cat.value > 0),
    [categoriasConEstado]
  );

  const computoCategory = useMemo(
    () =>
      categoriasActivas.find((cat) => /c[oó]mputo|laptop|pc|escritorio/i.test(cat.label)) ||
      categoriasConEstado.find((cat) => /c[oó]mputo|laptop|pc|escritorio/i.test(cat.label)) ||
      categoriasActivas[0] ||
      null,
    [categoriasActivas, categoriasConEstado]
  );

  const selectedCategory = useMemo(
    () =>
      selectedCategoryId != null
        ? categoriasConEstado.find((cat) => String(cat.key) === String(selectedCategoryId)) || null
        : null,
    [categoriasConEstado, selectedCategoryId]
  );

  const scopedEstadoChartData = useMemo(() => {
    if (selectedCategory && hasGranularCategoryStates) {
      return [
        { key: 'resguardo', label: 'Resguardo', value: selectedCategory.resguardo || 0, color: '#FEC926' },
        { key: 'asignado', label: 'Asignado', value: selectedCategory.asignados || 0, color: '#059669' },
        { key: 'mantenimiento', label: 'Mantenimiento', value: selectedCategory.mantenimiento || 0, color: '#2563EB' },
        { key: 'baja', label: 'Baja', value: selectedCategory.bajas || 0, color: '#DC2626' },
        ...(selectedCategory.por_validar > 0
          ? [{ key: 'por_validar', label: 'Por validar', value: selectedCategory.por_validar, color: '#78716C' }]
          : []),
      ];
    }
    return equipoEstadoChartData;
  }, [selectedCategory, hasGranularCategoryStates, equipoEstadoChartData]);

  const scopedEstadoTotal = useMemo(
    () => scopedEstadoChartData.reduce((sum, item) => sum + item.value, 0),
    [scopedEstadoChartData]
  );

  const activeFleetMeta = useMemo(
    () => (selectedFleetState ? FLEET_STATE_META[selectedFleetState] || null : null),
    [selectedFleetState]
  );

  const estadoPorCategoria = useMemo(() => {
    if (!hasGranularCategoryStates || !activeFleetMeta) return [];
    const field = activeFleetMeta.field;
    return categoriasConEstado
      .filter((cat) => (cat[field] || 0) > 0)
      .sort((a, b) => (b[field] || 0) - (a[field] || 0) || a.label.localeCompare(b.label));
  }, [categoriasConEstado, hasGranularCategoryStates, activeFleetMeta]);

  const totalEstadoDesglosado = useMemo(() => {
    if (!activeFleetMeta) return 0;
    const field = activeFleetMeta.field;
    return estadoPorCategoria.reduce((sum, cat) => sum + (cat[field] || 0), 0);
  }, [estadoPorCategoria, activeFleetMeta]);

  const computoResguardo = computoCategory?.resguardo || 0;
  const computoAsignados = computoCategory?.asignados || 0;
  const computoMantenimiento = computoCategory?.mantenimiento || 0;
  const computoBajas = computoCategory?.bajas || 0;
  const computoTotal = computoCategory?.value || 0;
  const computoAsignadosPct = computoTotal > 0 ? Math.round((computoAsignados / computoTotal) * 100) : 0;
  const computoResguardoPct = computoTotal > 0 ? Math.round((computoResguardo / computoTotal) * 100) : 0;
  const computoEnEstado = activeFleetMeta && computoCategory ? (computoCategory[activeFleetMeta.field] || 0) : 0;
  const computoShareOfEstado =
    totalEstadoDesglosado > 0 ? Math.round((computoEnEstado / totalEstadoDesglosado) * 100) : 0;
  const otrosEnEstado = Math.max(0, totalEstadoDesglosado - computoEnEstado);

  const activeTicketsQueue = useMemo(
    () =>
      mesaTickets
        .filter((t) => !['cerrado', 'rechazado', 'cancelado'].includes(t.estado))
        .slice(0, 6),
    [mesaTickets]
  );

  const closedTickets = useMemo(
    () => mesaTickets.filter((t) => t.estado === 'cerrado' || t.estado === 'resuelto'),
    [mesaTickets]
  );

  const closedByMotive = useMemo(
    () =>
      aggregateClosedByCategory(closedTickets).map((item) => ({
        ...item,
        label: formatMotiveDisplay(item.label),
        topOption: item.topOption ? formatMotiveDisplay(item.topOption) : null,
      })),
    [closedTickets]
  );

  const closedBySubmotive = useMemo(
    () =>
      aggregateClosedBySubmotive(closedTickets).map((item) => ({
        ...item,
        label: formatMotiveDisplay(item.label),
      })),
    [closedTickets]
  );

  const hasSubmotiveBreakdown = closedBySubmotive.length > closedByMotive.length;
  const activeMotiveData =
    hasSubmotiveBreakdown && motiveScope === 'detail' ? closedBySubmotive : closedByMotive;
  const closedByTech = useMemo(() => aggregateClosedByTechnician(closedTickets), [closedTickets]);
  const ratingBuckets = useMemo(
    () => aggregateClosedByRating(closedTickets).filter((b) => b.key >= 1 && b.key <= 5),
    [closedTickets]
  );
  const ratedTotal = useMemo(
    () => ratingBuckets.reduce((sum, b) => sum + (Number(b.value) || 0), 0),
    [ratingBuckets]
  );

  const totalEquipos = Number(resumen.totalEquipos) || 0;
  const totalEmpleados = Number(resumen.totalEmpleados) || 0;
  const asignadosPct = totalEquipos > 0 ? Math.round((equipmentCounts.asignados / totalEquipos) * 100) : 0;
  const resguardoPct = totalEquipos > 0 ? Math.max(0, 100 - asignadosPct) : 0;
  const equiposPorEmpleado = totalEmpleados > 0 ? (totalEquipos / totalEmpleados).toFixed(1) : '0.0';

  const totalTickets = Number(mesaResumen.total) || 0;
  const activosTickets = Number(mesaResumen.activos) || 0;
  const recibidosTotal = (Number(mesaResumen.recibidos) || 0) + (Number(mesaResumen.asignados) || 0);
  const enProcesoTotal = Number(mesaResumen.en_proceso) || 0;
  const finalizadosTotal = Number(mesaResumen.finalizados) || 0;
  const tasaCierre = totalTickets > 0 ? Math.round((finalizadosTotal / totalTickets) * 100) : 0;
  const satisfaccion = mesaResumen.promedio_satisfaccion != null ? Number(mesaResumen.promedio_satisfaccion) : null;
  const satisfaccionFace = getRatingFaceMeta(satisfaccion);

  const recibidosPct = totalTickets > 0 ? Math.round((recibidosTotal / totalTickets) * 100) : 0;
  const enProcesoPct = totalTickets > 0 ? Math.round((enProcesoTotal / totalTickets) * 100) : 0;
  const finalizadosPct = totalTickets > 0 ? Math.round((finalizadosTotal / totalTickets) * 100) : 0;

  const preventivosTotal = Number(kpisMantenimiento.preventivos) || 0;
  const correctivosTotal = Number(kpisMantenimiento.correctivos) || 0;
  const mantSum = preventivosTotal + correctivosTotal;
  const preventivosShare = mantSum > 0 ? Math.round((preventivosTotal / mantSum) * 100) : 0;
  const correctivosShare = mantSum > 0 ? Math.max(0, 100 - preventivosShare) : 0;

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-[1440px] space-y-8 p-4 sm:p-6 lg:p-8 animate-pulse">
        <div className="flex items-center justify-between">
          <div className="h-8 w-44 rounded bg-stone-200 dark:bg-neutral-800" />
          <div className="h-10 w-64 rounded bg-stone-200 dark:bg-neutral-800" />
        </div>
        <div className="h-40 rounded-md bg-stone-200 dark:bg-neutral-800" />
        <div className="h-80 rounded-md bg-stone-200 dark:bg-neutral-800" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="mx-auto max-w-lg p-6 sm:p-10">
        <div className="space-y-4 rounded-md border border-red-200 bg-white p-6 text-center dark:border-red-900/50 dark:bg-[#141416]">
          <AlertTriangle className="mx-auto h-8 w-8 text-red-600 dark:text-red-400" strokeWidth={1.75} />
          <p className="text-sm font-medium text-stone-900 dark:text-white">{error}</p>
          <button
            type="button"
            onClick={handleRefresh}
            className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-stone-950 px-4 py-2 text-xs font-semibold text-[#FEC926] transition-colors hover:bg-neutral-800 dark:bg-[#FEC926] dark:text-neutral-950"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  const flowSteps = [
    {
      label: 'Recibidos',
      count: recibidosTotal,
      pct: recibidosPct,
      sub: `${mesaResumen.sin_asignar || 0} sin asignar · ${mesaResumen.asignados || 0} asignados`,
      color: '#FEC926',
      dot: 'bg-[#FEC926]',
    },
    {
      label: 'En proceso',
      count: enProcesoTotal,
      pct: enProcesoPct,
      sub: `${mesaResumen.prioritarios_activos || 0} prioridad alta / urgente`,
      color: '#2563EB',
      dot: 'bg-blue-600',
    },
    {
      label: 'Finalizados',
      count: finalizadosTotal,
      pct: finalizadosPct,
      sub: `${mesaResumen.finalizados_mes || 0} cerrados este mes`,
      color: '#059669',
      dot: 'bg-emerald-600',
    },
  ];

  return (
    <div className={`mx-auto max-w-[1440px] space-y-10 p-4 sm:p-6 lg:p-8 transition-opacity duration-200 ${isRefreshing ? 'opacity-75' : 'opacity-100'}`}>
      {/* ================================================================= */}
      {/* ENCABEZADO EJECUTIVO + FILTRO DE BASE PERÚ / YL                   */}
      {/* ================================================================= */}
      <header className="dash-enter flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-stone-950 dark:text-white sm:text-[26px]">
            Inicio
          </h1>
          <div className="mt-1 flex items-center gap-2 text-xs text-stone-500 dark:text-neutral-400">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            <MapPin className="h-3.5 w-3.5 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
            <span className="font-medium text-stone-700 dark:text-neutral-300">
              {selectedBase === 'ALL' ? 'Todas las bases (Perú y YL)' : activeBaseLabel}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filtrar indicadores por base"
            className="inline-flex items-center rounded-md border border-stone-200 bg-white p-0.5 dark:border-neutral-800 dark:bg-[#141416]"
          >
            {BASE_OPTIONS.map((opt) => {
              const isSelected = selectedBase === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSelectedBase(opt.id)}
                  aria-pressed={isSelected}
                  className={`min-h-[34px] cursor-pointer rounded-[4px] px-3.5 text-xs font-semibold transition-colors ${
                    isSelected
                      ? 'bg-[#111112] text-[#FEC926] dark:bg-[#FEC926] dark:text-neutral-950'
                      : 'text-stone-600 hover:bg-stone-100 hover:text-stone-950 dark:text-neutral-400 dark:hover:bg-neutral-800/70 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            aria-label="Actualizar datos"
            title="Actualizar datos"
            className="inline-flex h-[38px] w-[38px] cursor-pointer items-center justify-center rounded-md border border-stone-200 bg-white text-stone-600 transition-colors hover:border-stone-300 hover:text-stone-950 disabled:opacity-50 dark:border-neutral-800 dark:bg-[#141416] dark:text-neutral-400 dark:hover:border-neutral-700 dark:hover:text-white"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin text-[#FEC926]' : ''}`} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* ================================================================= */}
      {/* BARRA EJECUTIVA UNIFICADA DE 3 PILARES (DIVISORES DE 1PX)         */}
      {/* ================================================================= */}
      <section
        aria-label="Resumen por área"
        className="dash-enter dash-delay-1 grid grid-cols-1 divide-y divide-stone-200/90 overflow-hidden rounded-md border border-stone-200/90 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-[#141416] md:grid-cols-3 md:divide-x md:divide-y-0"
      >
        {/* Pilar: Inventario y Personal */}
        <button
          type="button"
          onClick={() => scrollToBlock('bloque-inventario')}
          className="dash-card-interactive group relative flex cursor-pointer flex-col justify-between p-5 text-left"
        >
          <span className="absolute inset-x-0 top-0 h-[2px] bg-[#FEC926]" aria-hidden="true" />
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-stone-500 dark:text-neutral-400">
              <Monitor className="h-3.5 w-3.5 text-amber-700 dark:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
              <span>Inventario y Personal</span>
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              {asignadosPct}% asignados
              <ArrowUpRight className="h-3.5 w-3.5 text-stone-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-stone-900 dark:text-neutral-500 dark:group-hover:text-[#FEC926]" aria-hidden="true" />
            </span>
          </div>

          <div className="mt-4 flex items-end justify-between gap-4">
            <div>
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-3xl font-bold leading-none tracking-tight tabular-nums text-stone-950 dark:text-white">
                  <AnimatedNumber value={totalEquipos} />
                </span>
                <span className="text-xs font-medium text-stone-500 dark:text-neutral-400">equipos</span>
              </div>
              <p className="mt-1.5 text-xs text-stone-500 dark:text-neutral-400">
                <strong className="font-mono text-stone-800 dark:text-neutral-200">{totalEmpleados}</strong> colaboradores activos
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-stone-600 dark:text-neutral-300">
              {equiposPorEmpleado} eq/p
            </span>
          </div>

          <div className="mt-4 space-y-2.5">
            <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-neutral-800">
              <div className="h-full bg-emerald-600 transition-all duration-500" style={{ width: `${asignadosPct}%` }} />
              <div className="h-full bg-[#FEC926] transition-all duration-500" style={{ width: `${resguardoPct}%` }} />
            </div>

            <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-neutral-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" aria-hidden="true" />
                {equipmentCounts.asignados} en uso
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[#FEC926]" aria-hidden="true" />
                {equipmentCounts.resguardo} en resguardo
              </span>
            </div>
          </div>
        </button>

        {/* Pilar: Mesa de Ayuda */}
        <button
          type="button"
          onClick={() => scrollToBlock('bloque-mesa')}
          className="dash-card-interactive group flex cursor-pointer flex-col justify-between p-5 text-left"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-stone-500 dark:text-neutral-400">
              <Ticket className="h-3.5 w-3.5 text-stone-500 dark:text-neutral-400" strokeWidth={1.75} aria-hidden="true" />
              <span>Mesa de Ayuda</span>
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              {tasaCierre}% cierre
              <ArrowUpRight className="h-3.5 w-3.5 text-stone-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-stone-900 dark:text-neutral-500 dark:group-hover:text-[#FEC926]" aria-hidden="true" />
            </span>
          </div>

          <div className="mt-4 flex items-end justify-between gap-4">
            <div>
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-3xl font-bold leading-none tracking-tight tabular-nums text-stone-950 dark:text-white">
                  <AnimatedNumber value={activosTickets} />
                </span>
                <span className="text-xs font-medium text-stone-500 dark:text-neutral-400">
                  {activosTickets === 1 ? 'activo' : 'activos'}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-stone-500 dark:text-neutral-400">
                <strong className="font-mono text-stone-800 dark:text-neutral-200">{finalizadosTotal}</strong> finalizados de{' '}
                <strong className="font-mono text-stone-800 dark:text-neutral-200">{totalTickets}</strong> totales
              </p>
            </div>

            {activosTickets === 0 ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                Al día
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-[#FEC926]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#FEC926]" aria-hidden="true" />
                En cola
              </span>
            )}
          </div>

          <div className="mt-4 space-y-2.5">
            <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-neutral-800">
              <div className="h-full bg-[#FEC926] transition-all duration-500" style={{ width: `${recibidosPct}%` }} />
              <div className="h-full bg-blue-600 transition-all duration-500" style={{ width: `${enProcesoPct}%` }} />
              <div className="h-full bg-emerald-600 transition-all duration-500" style={{ width: `${finalizadosPct}%` }} />
            </div>

            <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-neutral-400">
              <span className="inline-flex items-center gap-1.5" title={satisfaccionFace.label}>
                <span className="text-sm leading-none" aria-hidden="true">{satisfaccionFace.face}</span>
                <strong className="font-mono text-stone-800 dark:text-neutral-200">
                  {satisfaccion != null ? satisfaccion.toFixed(1) : '—'}
                </strong>
                <span>/ 5 satisfacción</span>
              </span>
              <span className="font-mono text-stone-600 dark:text-neutral-300">
                {mesaResumen.con_reporte_pdf || 0} PDF R4PTI1
              </span>
            </div>
          </div>
        </button>

        {/* Pilar: Mantenimiento y Agenda */}
        <button
          type="button"
          onClick={() => scrollToBlock('bloque-mantenimiento')}
          className="dash-card-interactive group flex cursor-pointer flex-col justify-between p-5 text-left"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-stone-500 dark:text-neutral-400">
              <Wrench className="h-3.5 w-3.5 text-stone-500 dark:text-neutral-400" strokeWidth={1.75} aria-hidden="true" />
              <span>Mantenimiento</span>
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-amber-700 dark:text-[#FEC926]">
              {kpisMantenimiento.programados || 0} agendados
              <ArrowUpRight className="h-3.5 w-3.5 text-stone-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-stone-900 dark:text-neutral-500 dark:group-hover:text-[#FEC926]" aria-hidden="true" />
            </span>
          </div>

          <div className="mt-4 flex items-center justify-between gap-4">
            <div>
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-3xl font-bold leading-none tracking-tight tabular-nums text-stone-950 dark:text-white">
                  <AnimatedNumber value={resumen.mantenimientosMes || 0} />
                </span>
                <span className="text-xs font-medium text-stone-500 dark:text-neutral-400">este mes</span>
              </div>
              <p className="mt-1.5 text-xs text-stone-500 dark:text-neutral-400">
                <strong className="font-mono text-stone-800 dark:text-neutral-200">{resumen.totalMantenimientos || 0}</strong> servicios acumulados
              </p>
            </div>

            <MiniProgressRing
              value={kpisMantenimiento.cumplimientoPreventivo}
              size={48}
              strokeWidth={4}
              color="#FEC926"
            />
          </div>

          <div className="mt-4 space-y-2.5">
            <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-neutral-800">
              <div className="h-full bg-[#FEC926] transition-all duration-500" style={{ width: `${preventivosShare}%` }} />
              <div className="h-full bg-blue-600 transition-all duration-500" style={{ width: `${correctivosShare}%` }} />
            </div>

            <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-neutral-400">
              <span>{preventivosTotal} preventivos · {correctivosTotal} correctivos</span>
              <span className="font-mono font-medium text-emerald-700 dark:text-emerald-400">
                {kpisMantenimiento.realizados || 0} hechos
              </span>
            </div>
          </div>
        </button>
      </section>

      {/* ================================================================= */}
      {/* SECCIÓN: INVENTARIO Y PERSONAL                                    */}
      {/* ================================================================= */}
      <section aria-labelledby="bloque-inventario" className="dash-enter dash-delay-2 space-y-4">
        <ChapterHeading
          id="bloque-inventario"
          icon={Monitor}
          title="Inventario y Personal"
          meta={`${totalEquipos} equipos activos · ${totalEmpleados} colaboradores`}
          actions={
            <>
              <button
                type="button"
                onClick={() => onNavigateTab?.('inventory')}
                className="inline-flex cursor-pointer items-center gap-1 font-medium text-stone-700 hover:text-stone-950 dark:text-[#FEC926]"
              >
                <span>Inventario</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab?.('empleados')}
                className="inline-flex cursor-pointer items-center gap-1 font-medium text-stone-500 hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white"
              >
                <span>Personal</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab?.('catalogos')}
                className="inline-flex cursor-pointer items-center gap-1 font-medium text-stone-500 hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white"
              >
                <span>Catálogos</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </>
          }
        />

        {/* Panel unificado de Inventario: Columnas apiladas (7 cols) | Estado del parque filtrable (5 cols) + Banda granular de Cómputo y Resguardo */}
        <div className="overflow-hidden rounded-md border border-stone-200/90 bg-white dark:border-neutral-800 dark:bg-[#141416]">
          <div className="grid grid-cols-1 divide-y divide-stone-200/90 dark:divide-neutral-800 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
            <div className="p-6 lg:col-span-7">
              <VerticalBarChart
                embedded
                title="Categorías de equipos"
                subtitle="Asignados vs resguardo por clasificación"
                data={categoriasActivas}
                maxItems={7}
                selectedKey={selectedCategoryId}
                onSelect={hasGranularCategoryStates ? setSelectedCategoryId : null}
                emptyMessage="Sin equipos registrados en esta base"
              />
            </div>

            <div className="flex flex-col justify-between gap-5 p-6 lg:col-span-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold tracking-tight text-stone-950 dark:text-white">
                    {selectedCategory ? selectedCategory.label : 'Estado del parque'}
                  </h3>
                  <p className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">
                    {selectedCategory
                      ? 'Haz clic en un estado para abrir su detalle'
                      : 'Haz clic en un estado para ver su desglose'}
                  </p>
                </div>

                {hasGranularCategoryStates && computoCategory && (
                  <div
                    role="group"
                    aria-label="Alcance de la gráfica de estado"
                    className="inline-flex items-center rounded-md border border-stone-200 bg-stone-50 p-0.5 dark:border-neutral-800 dark:bg-neutral-900"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedCategoryId(null)}
                      aria-pressed={selectedCategoryId == null}
                      className={`cursor-pointer rounded-[4px] px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        selectedCategoryId == null
                          ? 'bg-[#111112] text-[#FEC926] dark:bg-[#FEC926] dark:text-neutral-950'
                          : 'text-stone-600 hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white'
                      }`}
                    >
                      Todo
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedCategoryId(computoCategory.key)}
                      aria-pressed={String(selectedCategoryId) === String(computoCategory.key)}
                      className={`cursor-pointer rounded-[4px] px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        String(selectedCategoryId) === String(computoCategory.key)
                          ? 'bg-[#111112] text-[#FEC926] dark:bg-[#FEC926] dark:text-neutral-950'
                          : 'text-stone-600 hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white'
                      }`}
                    >
                      Cómputo
                    </button>
                  </div>
                )}
              </div>

              <div className="my-auto">
                <DonutChart
                  embedded
                  data={scopedEstadoChartData}
                  centerLabel={selectedCategory ? 'En cat.' : 'Total'}
                  centerValue={scopedEstadoTotal}
                  selectedKey={selectedFleetState}
                  onSelect={hasGranularCategoryStates ? setSelectedFleetState : null}
                  emptyMessage="Sin estados registrados"
                  ariaLabel={
                    selectedCategory
                      ? `Distribución de ${selectedCategory.label} por estado`
                      : 'Distribución de equipos por estado'
                  }
                />
              </div>

              <div className="grid grid-cols-3 divide-x divide-stone-200/80 border-t border-stone-200/80 pt-4 dark:divide-neutral-800 dark:border-neutral-800">
                <div className="pr-3">
                  <span className="text-[11px] text-stone-500 dark:text-neutral-400">
                    {selectedCategory ? 'Resguardo' : 'Resguardo total'}
                  </span>
                  <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-amber-700 dark:text-[#FEC926]">
                    <AnimatedNumber
                      value={selectedCategory ? selectedCategory.resguardo || 0 : equipmentCounts.resguardo}
                    />
                  </p>
                </div>
                <div className="px-3">
                  <span className="text-[11px] text-stone-500 dark:text-neutral-400">
                    {selectedCategory ? 'Asignados' : 'Personal'}
                  </span>
                  <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-stone-950 dark:text-white">
                    <AnimatedNumber
                      value={selectedCategory ? selectedCategory.asignados || 0 : totalEmpleados}
                    />
                  </p>
                </div>
                <div className="pl-3">
                  <span className="text-[11px] text-stone-500 dark:text-neutral-400">
                    {selectedCategory ? 'En uso' : 'Ratio'}
                  </span>
                  <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-stone-950 dark:text-white">
                    {selectedCategory
                      ? `${selectedCategory.value > 0 ? Math.round(((selectedCategory.asignados || 0) / selectedCategory.value) * 100) : 0}%`
                      : equiposPorEmpleado}
                  </p>
                </div>
              </div>
            </div>
          </div>

        </div>
      </section>

      {/* ================================================================= */}
      {/* SECCIÓN: MESA DE AYUDA (100% TICKETS)                             */}
      {/* ================================================================= */}
      <section aria-labelledby="bloque-mesa" className="dash-enter dash-delay-3 space-y-4">
        <ChapterHeading
          id="bloque-mesa"
          icon={Ticket}
          title="Mesa de Ayuda"
          meta={`${activosTickets} activos · ${finalizadosTotal} finalizados`}
          actions={
            <button
              type="button"
              onClick={() => onNavigateTab?.('tickets')}
              className="inline-flex cursor-pointer items-center gap-1 font-medium text-stone-700 transition-colors hover:text-stone-950 dark:text-[#FEC926] dark:hover:text-[#ffd95c]"
            >
              <span>Abrir Mesa de Ayuda</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          }
        />

        {/* Panel unificado de Mesa de Ayuda: Tiempos + Flujo / Satisfacción + Analítica 3 columnas */}
        <div className="overflow-hidden rounded-md border border-stone-200/90 bg-white dark:border-neutral-800 dark:bg-[#141416]">
          {/* Mitad superior: Curva suave de tiempos (8 cols) | Flujo y satisfacción con caritas (4 cols) */}
          <div className="grid grid-cols-1 divide-y divide-stone-200/90 dark:divide-neutral-800 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
            <div className="p-6 lg:col-span-8">
              <TimeSeriesDotChart
                embedded
                title="Tiempos de atención"
                subtitle="Evolución promedio laboral por etapa del ticket"
                tickets={mesaTickets}
              />
            </div>

            <div className="flex flex-col justify-between gap-6 p-6 lg:col-span-4">
              {/* Flujo 3 pasos */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold tracking-tight text-stone-950 dark:text-white">
                      Flujo de tickets
                    </h3>
                    <p className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">
                      Proceso operativo en 3 etapas
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {tasaCierre}% cierre
                  </span>
                </div>

                <div className="mt-4 space-y-3">
                  {flowSteps.map((step, idx) => (
                    <div key={step.label} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-2 font-medium text-stone-700 dark:text-neutral-200">
                          <span className={`h-2 w-2 rounded-full ${step.dot}`} aria-hidden="true" />
                          {step.label}
                        </span>
                        <span className="font-mono font-bold tabular-nums text-stone-950 dark:text-white">
                          {step.count}{' '}
                          <span className="font-normal text-stone-400 dark:text-neutral-500">({step.pct}%)</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-neutral-800">
                        <div
                          className="dash-bar-fill h-full rounded-full"
                          style={{
                            width: `${step.count > 0 ? Math.max(step.pct, 6) : 0}%`,
                            backgroundColor: step.color,
                            animationDelay: `${idx * 60}ms`,
                          }}
                        />
                      </div>
                      <div className="text-[11px] text-stone-400 dark:text-neutral-500">{step.sub}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Satisfacción con caritas + Reportes R4PTI1 */}
              <div className="border-t border-stone-200/80 pt-5 dark:border-neutral-800">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="text-2xl leading-none" aria-hidden="true" title={satisfaccionFace.label}>
                      {satisfaccionFace.face}
                    </span>
                    <div>
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-mono text-xl font-bold leading-none tabular-nums text-stone-950 dark:text-white">
                          {satisfaccion != null ? <AnimatedNumber value={satisfaccion} decimals={1} /> : '—'}
                        </span>
                        <span className="text-xs text-stone-400 dark:text-neutral-500">/ 5</span>
                        {satisfaccion != null && (
                          <span className="text-xs font-medium text-stone-700 dark:text-neutral-300">
                            · {satisfaccionFace.label}
                          </span>
                        )}
                      </div>
                      <span className="mt-0.5 block text-[11px] text-stone-400 dark:text-neutral-500">
                        {mesaResumen.total_calificados || 0} evaluaciones
                      </span>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="inline-flex items-center gap-1 font-mono text-sm font-bold text-stone-900 dark:text-white">
                      <FileCheck2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} aria-hidden="true" />
                      {mesaResumen.con_reporte_pdf || 0}
                    </span>
                    <span className="block text-[10px] font-medium uppercase tracking-wider text-stone-400 dark:text-neutral-500">
                      PDF R4PTI1
                    </span>
                  </div>
                </div>

                {/* Desglose compacto por caritas (Muy satisfecho -> Muy insatisfecho) */}
                <div className="mt-3.5 space-y-2">
                  {ratingBuckets.map((bucket) => {
                    const pct = ratedTotal > 0 ? Math.round((bucket.value / ratedTotal) * 100) : 0;
                    const faceMeta = RATING_FACES[bucket.key] || RATING_FACES[3];
                    return (
                      <div key={bucket.key} className="flex items-center gap-2.5 text-[11px]" title={`${faceMeta.label}: ${bucket.value}`}>
                        <span className="w-5 shrink-0 text-center text-sm leading-none" aria-hidden="true">
                          {faceMeta.face}
                        </span>
                        <span className="inline w-24 shrink-0 truncate font-medium text-stone-600 dark:text-neutral-400 lg:hidden xl:inline">
                          {faceMeta.label}
                        </span>
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-stone-100 dark:bg-neutral-800">
                          <div
                            className="dash-bar-fill h-full rounded-full"
                            style={{
                              width: `${bucket.value > 0 ? Math.max(pct, 6) : 0}%`,
                              backgroundColor: bucket.color,
                            }}
                          />
                        </div>
                        <span className="w-5 shrink-0 text-right font-mono tabular-nums text-stone-600 dark:text-neutral-400">
                          {bucket.value}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Desglose analítico simétrico en 2 columnas (mismo ritmo visual, badges y altura) */}
          <div className="grid grid-cols-1 divide-y divide-stone-200/90 border-t border-stone-200/90 dark:divide-neutral-800 dark:border-neutral-800 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
            <div className="p-6">
              <HorizontalBarChart
                embedded
                title="Cerrados por motivo"
                subtitle="Incidencias resueltas, tiempo promedio y calificación"
                data={activeMotiveData}
                barColor="#EAB308"
                barColorEnd="#FEC926"
                maxItems={5}
                emptyMessage="Aún no hay tickets cerrados"
                headerAction={
                  hasSubmotiveBreakdown ? (
                    <div
                      role="group"
                      aria-label="Nivel de detalle de motivos"
                      className="inline-flex shrink-0 items-center rounded-md border border-stone-200 bg-stone-50 p-0.5 dark:border-neutral-800 dark:bg-neutral-900"
                    >
                      <button
                        type="button"
                        onClick={() => setMotiveScope('area')}
                        aria-pressed={motiveScope === 'area'}
                        className={`cursor-pointer rounded-[4px] px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                          motiveScope === 'area'
                            ? 'bg-[#111112] text-[#FEC926] dark:bg-[#FEC926] dark:text-neutral-950'
                            : 'text-stone-500 hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white'
                        }`}
                      >
                        Área
                      </button>
                      <button
                        type="button"
                        onClick={() => setMotiveScope('detail')}
                        aria-pressed={motiveScope === 'detail'}
                        className={`cursor-pointer rounded-[4px] px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                          motiveScope === 'detail'
                            ? 'bg-[#111112] text-[#FEC926] dark:bg-[#FEC926] dark:text-neutral-950'
                            : 'text-stone-500 hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white'
                        }`}
                      >
                        Detalle
                      </button>
                    </div>
                  ) : null
                }
                renderLeading={(item, idx) => {
                  const MotiveIcon = getMotiveIcon(item.label);
                  return (
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                        idx === 0
                          ? 'bg-[#111112] text-[#FEC926] dark:bg-[#FEC926] dark:text-neutral-950'
                          : 'bg-stone-100 text-stone-600 dark:bg-neutral-800 dark:text-neutral-300'
                      }`}
                      aria-hidden="true"
                    >
                      <MotiveIcon className="h-3.5 w-3.5" strokeWidth={1.85} />
                    </span>
                  );
                }}
                renderSubtext={(item) => (
                  <span>
                    Prom. <strong className="font-mono text-stone-700 dark:text-neutral-300">{formatDurationMinutes(item.avgMinutes)}</strong>
                    {item.avgRating ? ` · ${getRatingFaceMeta(item.avgRating).face} ${item.avgRating}` : ''}
                    {motiveScope === 'area' && item.topOption ? ` · Más frecuente: ${item.topOption}` : ''}
                  </span>
                )}
                footer={
                  activeMotiveData[0] ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate">
                        Principal:{' '}
                        <strong className="font-medium text-stone-800 dark:text-neutral-200">
                          {activeMotiveData[0].label}
                        </strong>
                      </span>
                      <span className="shrink-0 font-mono tabular-nums text-stone-700 dark:text-neutral-300">
                        {closedTickets.length} {closedTickets.length === 1 ? 'cerrado' : 'cerrados'}
                      </span>
                    </div>
                  ) : null
                }
              />
            </div>

            <div className="p-6">
              <HorizontalBarChart
                embedded
                title="Desempeño por técnico"
                subtitle="Cierres, tiempo promedio y calificación"
                data={closedByTech}
                barColor="#059669"
                barColorEnd="#10B981"
                showInitials
                maxItems={5}
                emptyMessage="Aún no hay tickets cerrados"
                renderSubtext={(item) => (
                  <span>
                    Prom. <strong className="font-mono text-stone-700 dark:text-neutral-300">{formatDurationMinutes(item.avgMinutes)}</strong>
                    {item.avgRating ? ` · ${getRatingFaceMeta(item.avgRating).face} ${item.avgRating}` : ''}
                  </span>
                )}
                footer={
                  closedByTech[0] ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate">
                        Mayor volumen:{' '}
                        <strong className="font-medium text-stone-800 dark:text-neutral-200">
                          {closedByTech[0].label}
                        </strong>
                      </span>
                      <span className="shrink-0 font-mono tabular-nums text-stone-700 dark:text-neutral-300">
                        {closedByTech.length} {closedByTech.length === 1 ? 'técnico' : 'técnicos'}
                      </span>
                    </div>
                  ) : null
                }
              />
            </div>
          </div>

          {/* Cola activa de tickets (integrada al fondo del módulo solo cuando hay pendientes) */}
          {activeTicketsQueue.length > 0 && (
            <div className="border-t border-stone-200/90 dark:border-neutral-800">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-stone-50/70 px-6 py-3 dark:bg-neutral-900/40">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[#FEC926]" aria-hidden="true" />
                  <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-stone-700 dark:text-neutral-300">
                    Cola activa ({activeTicketsQueue.length})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab?.('tickets')}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-stone-700 hover:text-stone-950 dark:text-[#FEC926] dark:hover:text-[#ffd95c]"
                >
                  <span>Atender</span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
              <div className="overflow-x-auto border-t border-stone-200/80 dark:border-neutral-800">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-stone-100 text-[11px] font-medium text-stone-500 dark:border-neutral-800/80 dark:text-neutral-400">
                      <th className="px-6 py-2.5">Folio</th>
                      <th className="px-4 py-2.5">Motivo</th>
                      <th className="px-4 py-2.5">Solicitante</th>
                      <th className="px-4 py-2.5">Prioridad</th>
                      <th className="px-4 py-2.5">Técnico</th>
                      <th className="px-6 py-2.5 text-right">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-neutral-800/80">
                    {activeTicketsQueue.map((ticket) => {
                      const prio = PRIORITY_DOT[String(ticket.prioridad || '').toLowerCase()] || PRIORITY_DOT.media;
                      const stateMeta = TICKET_STATE_LABEL[ticket.estado] || { label: ticket.estado, dot: 'bg-stone-400' };
                      const motive = [ticket.motivo_grupo, ticket.motivo_opcion].filter(Boolean).join(' · ') || ticket.categoria_falla || ticket.titulo || 'Soporte técnico';
                      return (
                        <tr key={ticket.id} className="transition-colors hover:bg-stone-50/80 dark:hover:bg-neutral-800/35">
                          <td className="whitespace-nowrap px-6 py-3 font-mono font-semibold text-stone-950 dark:text-white">
                            {ticket.folio || `#${ticket.id}`}
                          </td>
                          <td className="max-w-[260px] truncate px-4 py-3 font-medium text-stone-800 dark:text-neutral-200">
                            {motive}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-stone-600 dark:text-neutral-400">
                            {ticket.solicitante_nombre || '—'}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <span className={`inline-flex items-center gap-1.5 font-medium ${prio.text}`}>
                              <span className={`h-1.5 w-1.5 rounded-full ${prio.dot}`} aria-hidden="true" />
                              {prio.label}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-stone-600 dark:text-neutral-400">
                            {ticket.tecnico_nombre || 'Sin asignar'}
                          </td>
                          <td className="whitespace-nowrap px-6 py-3 text-right">
                            <span className="inline-flex items-center gap-1.5 font-medium text-stone-800 dark:text-neutral-200">
                              <span className={`h-1.5 w-1.5 rounded-full ${stateMeta.dot}`} aria-hidden="true" />
                              {stateMeta.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ================================================================= */}
      {/* CAPÍTULO 03: MANTENIMIENTO Y AGENDA                               */}
      {/* ================================================================= */}
      <section aria-labelledby="bloque-mantenimiento" className="dash-enter dash-delay-4 space-y-4">
        <ChapterHeading
          id="bloque-mantenimiento"
          icon={Wrench}
          title="Mantenimiento y Agenda"
          meta={`${resumen.mantenimientosMes || 0} este mes · ${kpisMantenimiento.programados || 0} agendados`}
          actions={
            <>
              <button
                type="button"
                onClick={() => onNavigateTab?.('agenda')}
                className="inline-flex cursor-pointer items-center gap-1 font-medium text-stone-700 hover:text-stone-950 dark:text-[#FEC926]"
              >
                <span>Agenda</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab?.('bitacora')}
                className="inline-flex cursor-pointer items-center gap-1 font-medium text-stone-500 hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white"
              >
                <span>Bitácora mensual</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </>
          }
        />

        {/* Panel unificado de Mantenimiento: Programa Preventivo (4 cols) | Próximos mantenimientos (8 cols) */}
        <div className="grid grid-cols-1 divide-y divide-stone-200/90 overflow-hidden rounded-md border border-stone-200/90 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-[#141416] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* Arco ejecutivo 240° de cumplimiento preventivo */}
          <div className="flex flex-col justify-between gap-5 p-6 lg:col-span-4">
            <div>
              <h3 className="text-sm font-semibold tracking-tight text-stone-950 dark:text-white">
                Programa preventivo SGI
              </h3>
              <p className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">
                {resumen.mantenimientosMes || 0} ejecutados este mes · {resumen.totalMantenimientos || 0} total
              </p>
            </div>

            <div className="flex justify-center py-1">
              <RadialGauge
                value={kpisMantenimiento.cumplimientoPreventivo}
                size={168}
                strokeWidth={11}
                color="#FEC926"
                label="Cumplimiento preventivo"
                sublabel="Preventivo"
              />
            </div>

            <div className="space-y-4 border-t border-stone-200/80 pt-4 dark:border-neutral-800">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-stone-500 dark:text-neutral-400">
                  <span>Preventivo ({preventivosShare}%)</span>
                  <span>Correctivo ({correctivosShare}%)</span>
                </div>
                <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-neutral-800">
                  <div className="h-full bg-[#FEC926] transition-all duration-500" style={{ width: `${preventivosShare}%` }} />
                  <div className="h-full bg-blue-600 transition-all duration-500" style={{ width: `${correctivosShare}%` }} />
                </div>
              </div>

              <div className="grid grid-cols-2 divide-x divide-stone-200/80 border-t border-stone-200/80 pt-3.5 dark:divide-neutral-800 dark:border-neutral-800">
                <div className="pr-3">
                  <span className="text-[11px] text-stone-500 dark:text-neutral-400">Completados</span>
                  <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    <AnimatedNumber value={kpisMantenimiento.realizados || 0} />
                  </p>
                </div>
                <div className="pl-4">
                  <span className="text-[11px] text-stone-500 dark:text-neutral-400">Programados</span>
                  <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-amber-700 dark:text-[#FEC926]">
                    <AnimatedNumber value={kpisMantenimiento.programados || 0} />
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Próximos mantenimientos con fichas de calendario sobrias */}
          <div className="flex flex-col lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/80 px-6 py-4 dark:border-neutral-800">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                <h3 className="text-sm font-semibold tracking-tight text-stone-950 dark:text-white">
                  Próximos mantenimientos
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab?.('agenda')}
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-stone-700 hover:text-stone-950 dark:text-[#FEC926]"
              >
                <span>Ver agenda completa</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            {proximosMantenimientos.length > 0 ? (
              <ul className="divide-y divide-stone-100 dark:divide-neutral-800/80">
                {proximosMantenimientos.map((item, idx) => {
                  const tile = parseCalendarTile(item.fecha_programada);
                  const isNext = idx === 0;
                  const stateNorm = String(item.estado || '').toLowerCase();
                  const isInProgress = stateNorm.includes('proceso');
                  return (
                    <li
                      key={item.id}
                      className="flex flex-col justify-between gap-3 px-6 py-4 transition-colors hover:bg-stone-50/80 dark:hover:bg-neutral-800/35 sm:flex-row sm:items-center"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        {/* Ficha de calendario arquitectónica */}
                        <div
                          className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded border text-center ${
                            isNext
                              ? 'border-neutral-800 bg-[#111112] text-white dark:border-neutral-700'
                              : 'border-stone-200 bg-stone-50 text-stone-900 dark:border-neutral-800 dark:bg-neutral-900 dark:text-white'
                          }`}
                        >
                          <span className="font-mono text-sm font-bold leading-none tabular-nums">
                            {tile.day}
                          </span>
                          <span className={`mt-1 text-[9px] font-semibold tracking-[0.12em] ${isNext ? 'text-[#FEC926]' : 'text-stone-400 dark:text-neutral-500'}`}>
                            {tile.month}
                          </span>
                        </div>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-mono text-xs font-bold text-stone-950 dark:text-white">
                              {item.hostname || 'Sin hostname'}
                            </span>
                            {item.serial && (
                              <span className="font-mono text-[11px] text-stone-400 dark:text-neutral-500">
                                {item.serial}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-stone-600 dark:text-neutral-400">
                            <span className="inline-flex items-center gap-1 truncate">
                              <User className="h-3 w-3 shrink-0 text-stone-400 dark:text-neutral-500" aria-hidden="true" />
                              <span className="truncate">{item.equipo_personal_asignado || 'Resguardo'}</span>
                            </span>
                            {item.equipo_area && (
                              <span className="text-stone-400 dark:text-neutral-500">
                                · {item.equipo_area}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pl-[58px] text-xs sm:justify-end sm:pl-0">
                        <div className="sm:text-right">
                          <span className="block font-medium capitalize text-stone-800 dark:text-neutral-200">
                            {item.tipo_mantenimiento || 'Preventivo'}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] text-stone-400 dark:text-neutral-500">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {item.hora_programada || item.turno || 'Por definir'} · {item.tecnico_nombre || 'Por asignar'}
                          </span>
                        </div>

                        <span className="inline-flex shrink-0 items-center gap-1.5 font-medium capitalize text-stone-800 dark:text-neutral-200">
                          <span
                            className={`h-2 w-2 rounded-full ${isInProgress ? 'bg-blue-600' : 'bg-[#FEC926]'}`}
                            aria-hidden="true"
                          />
                          {item.estado}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="my-auto flex flex-col items-center justify-center gap-2 py-12 text-center text-xs text-stone-500 dark:text-neutral-400">
                <CheckCircle2 className="h-6 w-6 text-emerald-600" strokeWidth={1.75} aria-hidden="true" />
                <span>No hay mantenimientos pendientes agendados.</span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* MODAL DE DESGLOSE POR ESTADO DEL PARQUE (AL CLIC EN LA GRÁFICA)   */}
      {/* ================================================================= */}
      {hasGranularCategoryStates && activeFleetMeta && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="fleet-state-modal-title"
          onClick={() => setSelectedFleetState(null)}
          className="fixed inset-0 z-[999] flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px] sm:p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-md border border-stone-200 bg-white shadow-2xl dark:border-neutral-800 dark:bg-[#141416]"
          >
            {/* Línea superior de color del estado */}
            <span
              className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[3px]"
              style={{ backgroundColor: activeFleetMeta.barHex }}
              aria-hidden="true"
            />

            {/* Encabezado oscuro corporativo ITZ */}
            <div className="flex items-start justify-between gap-4 bg-[#111112] px-5 py-4 text-white">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${activeFleetMeta.dotClass}`}
                    aria-hidden="true"
                  />
                  <h2
                    id="fleet-state-modal-title"
                    className="truncate text-sm font-semibold tracking-tight text-white"
                  >
                    Estado del parque · {activeFleetMeta.label}
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-neutral-400">
                  {selectedBase === 'ALL' ? 'Todas las bases (Perú y YL)' : activeBaseLabel} ·{' '}
                  <strong className="font-mono text-neutral-200">{totalEstadoDesglosado}</strong> equipos{' '}
                  {activeFleetMeta.plural}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedFleetState(null)}
                aria-label="Cerrar desglose"
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>

            {/* Pestañas rápidas para cambiar de estado sin cerrar el modal */}
            <div
              role="tablist"
              aria-label="Cambiar estado de equipos"
              className="flex items-center gap-1 overflow-x-auto border-b border-stone-200 bg-stone-50/80 px-4 dark:border-neutral-800 dark:bg-neutral-900/60"
            >
              {equipoEstadoChartData.map((st) => {
                const isTabActive = st.key === activeFleetMeta.key;
                return (
                  <button
                    key={st.key}
                    type="button"
                    role="tab"
                    aria-selected={isTabActive}
                    onClick={() => setSelectedFleetState(st.key)}
                    className={`relative inline-flex shrink-0 cursor-pointer items-center gap-1.5 px-3 py-2.5 text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FEC926]/70 ${
                      isTabActive
                        ? 'font-semibold text-stone-950 dark:text-white'
                        : 'font-medium text-stone-500 hover:text-stone-900 dark:text-neutral-400 dark:hover:text-neutral-200'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: st.color }}
                      aria-hidden="true"
                    />
                    <span>{st.label}</span>
                    <span className="font-mono text-[11px] tabular-nums text-stone-400 dark:text-neutral-500">
                      {st.value}
                    </span>
                    {isTabActive && (
                      <span
                        className="absolute inset-x-0 bottom-0 h-[2px]"
                        style={{ backgroundColor: st.color }}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Contenido desplazable */}
            <div className="flex-1 divide-y divide-stone-200/80 overflow-y-auto dark:divide-neutral-800">
              {/* Foco compacto en Equipo de Cómputo */}
              {computoCategory && (
                <div className="space-y-4 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <Laptop className="h-4 w-4 text-amber-700 dark:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
                        <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-stone-900 dark:text-white">
                          {computoCategory.label}
                        </h3>
                      </div>
                      <p className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">
                        {activeFleetMeta.computoSub}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategoryId(
                          String(selectedCategoryId) === String(computoCategory.key) ? null : computoCategory.key
                        );
                        setSelectedFleetState(null);
                      }}
                      className="shrink-0 cursor-pointer text-xs font-medium text-stone-600 transition-colors hover:text-stone-950 dark:text-[#FEC926]"
                    >
                      {String(selectedCategoryId) === String(computoCategory.key) ? 'Ver todo' : 'Enfocar gráfica'}
                    </button>
                  </div>

                  <div className="grid grid-cols-3 divide-x divide-stone-200/80 rounded-md border border-stone-200/80 bg-stone-50/50 py-3 dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900/40">
                    <div className="px-3.5">
                      <span className="text-[11px] font-medium text-stone-500 dark:text-neutral-400">
                        {activeFleetMeta.metricLabel}
                      </span>
                      <p className={`mt-1 font-mono text-xl font-bold leading-none tabular-nums ${activeFleetMeta.accentText}`}>
                        {computoEnEstado}
                      </p>
                      <span className="mt-1 block text-[11px] text-stone-400 dark:text-neutral-500">
                        {computoShareOfEstado}% de {activeFleetMeta.plural}
                      </span>
                    </div>
                    <div className="px-3.5">
                      <span className="text-[11px] font-medium text-stone-500 dark:text-neutral-400">
                        {activeFleetMeta.key === 'asignado' ? 'En resguardo' : 'Asignados'}
                      </span>
                      <p
                        className={`mt-1 font-mono text-xl font-bold leading-none tabular-nums ${
                          activeFleetMeta.key === 'asignado'
                            ? 'text-amber-700 dark:text-[#FEC926]'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {activeFleetMeta.key === 'asignado' ? computoResguardo : computoAsignados}
                      </p>
                      <span className="mt-1 block text-[11px] text-stone-400 dark:text-neutral-500">
                        {activeFleetMeta.key === 'asignado'
                          ? `${computoResguardoPct}% disponible`
                          : `${computoAsignadosPct}% en uso`}
                      </span>
                    </div>
                    <div className="px-3.5">
                      <span className="text-[11px] font-medium text-stone-500 dark:text-neutral-400">
                        Total cómputo
                      </span>
                      <p className="mt-1 font-mono text-xl font-bold leading-none tabular-nums text-stone-950 dark:text-white">
                        {computoTotal}
                      </p>
                      <span className="mt-1 block text-[11px] text-stone-400 dark:text-neutral-500">
                        {computoBajas} bajas{computoMantenimiento > 0 ? ` · ${computoMantenimiento} mant.` : ''}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-stone-200/80 dark:bg-neutral-800">
                      <div
                        className={`h-full transition-all duration-500 ${activeFleetMeta.barClass}`}
                        style={{ width: `${computoShareOfEstado}%` }}
                      />
                    </div>
                    <p className="text-[11px] leading-relaxed text-stone-500 dark:text-neutral-400">
                      {totalEstadoDesglosado > 0 ? (
                        <>
                          De los <strong className="font-mono text-stone-800 dark:text-neutral-200">{totalEstadoDesglosado}</strong> activos{' '}
                          {activeFleetMeta.plural},{' '}
                          <strong className={`font-mono ${activeFleetMeta.accentText}`}>{computoEnEstado}</strong> son{' '}
                          {computoCategory.label.toLowerCase()} y{' '}
                          <strong className="font-mono text-stone-800 dark:text-neutral-200">{otrosEnEstado}</strong> pertenecen a otras categorías.
                        </>
                      ) : (
                        <>No hay activos {activeFleetMeta.plural} registrados en esta vista.</>
                      )}
                    </p>
                  </div>
                </div>
              )}

              {/* Composición por categoría */}
              <div className="space-y-3.5 p-5">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-stone-900 dark:text-white">
                    {activeFleetMeta.title}
                  </h3>
                  <p className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">
                    Haz clic en una categoría para enfocarla en el tablero
                  </p>
                </div>

                {estadoPorCategoria.length > 0 ? (
                  <div className="space-y-2" role="list" aria-label={activeFleetMeta.title}>
                    {estadoPorCategoria.map((cat, idx) => {
                      const countInState = cat[activeFleetMeta.field] || 0;
                      const maxInState = estadoPorCategoria[0]?.[activeFleetMeta.field] || 1;
                      const widthPct = Math.max(6, Math.round((countInState / maxInState) * 100));
                      const sharePct = totalEstadoDesglosado > 0 ? Math.round((countInState / totalEstadoDesglosado) * 100) : 0;
                      const isComputo = computoCategory && String(cat.key) === String(computoCategory.key);
                      const isSelected = selectedCategoryId != null && String(cat.key) === String(selectedCategoryId);
                      const secondaryVal = cat[activeFleetMeta.secondaryField] || 0;

                      return (
                        <button
                          key={cat.key}
                          type="button"
                          role="listitem"
                          onClick={() => {
                            setSelectedCategoryId(isSelected ? null : cat.key);
                            setSelectedFleetState(null);
                          }}
                          className={`group flex w-full cursor-pointer flex-col gap-1.5 rounded-md px-2.5 -mx-2.5 py-1.5 text-left transition-colors ${
                            isSelected
                              ? 'bg-stone-100 dark:bg-neutral-800/80'
                              : 'hover:bg-stone-50 dark:hover:bg-neutral-800/40'
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-2 text-xs">
                            <span className="flex min-w-0 items-center gap-2">
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${
                                  isComputo ? activeFleetMeta.dotClass : 'bg-stone-400 dark:bg-neutral-500'
                                }`}
                                aria-hidden="true"
                              />
                              <span className={`truncate ${isComputo ? 'font-semibold text-stone-950 dark:text-white' : 'font-medium text-stone-700 dark:text-neutral-300'}`}>
                                {cat.label}
                              </span>
                            </span>
                            <span className="flex shrink-0 items-baseline gap-2 font-mono tabular-nums">
                              <span className="font-bold text-stone-950 dark:text-white">
                                {countInState}{' '}
                                <span className="font-normal text-stone-400 dark:text-neutral-500">({sharePct}%)</span>
                              </span>
                              <span className={`hidden text-[11px] font-normal sm:inline ${activeFleetMeta.secondaryClass}`}>
                                · {secondaryVal} {activeFleetMeta.secondaryShort}
                              </span>
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-neutral-800">
                            <div
                              className={`dash-bar-fill h-full rounded-full ${
                                isComputo ? activeFleetMeta.barClass : 'bg-stone-600 dark:bg-neutral-400'
                              }`}
                              style={{
                                width: `${widthPct}%`,
                                animationDelay: `${idx * 35}ms`,
                              }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-md border border-dashed border-stone-200 bg-stone-50/70 py-8 text-center text-xs text-stone-500 dark:border-neutral-800 dark:bg-neutral-900/50 dark:text-neutral-400">
                    No hay equipos {activeFleetMeta.plural} en esta base.
                  </div>
                )}
              </div>
            </div>

            {/* Pie del modal */}
            <div className="flex items-center justify-between gap-3 border-t border-stone-200 bg-stone-50/70 px-5 py-3 dark:border-neutral-800 dark:bg-neutral-900/50">
              <button
                type="button"
                onClick={() => {
                  setSelectedFleetState(null);
                  onNavigateTab?.('inventory');
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-stone-700 transition-colors hover:text-stone-950 dark:text-[#FEC926] dark:hover:text-[#ffd95c]"
              >
                <span>Ver en Inventario Equipos</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedFleetState(null)}
                className="cursor-pointer rounded-md bg-[#111112] px-4 py-1.5 text-xs font-semibold text-[#FEC926] transition-colors hover:bg-neutral-800 dark:bg-[#FEC926] dark:text-neutral-950 dark:hover:bg-[#eab515]"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
