import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  FileCheck2,
  FolderTree,
  MapPin,
  Monitor,
  RefreshCw,
  Star,
  Ticket,
  Users,
  Wrench,
} from 'lucide-react';
import {
  DonutChart,
  HorizontalBarChart,
  RadialGauge,
  TimeSeriesDotChart,
} from './ui/AdminCharts';
import {
  aggregateClosedByCategory,
  aggregateClosedByTechnician,
  aggregateMesaFlowStates,
  formatDurationMinutes,
} from '../utils/ticketStats';

const BASE_OPTIONS = [
  { id: 'ALL', label: 'Todas' },
  { id: 'PERU', label: 'Base Perú' },
  { id: 'YL', label: 'Base YL' },
];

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

    const duration = 380;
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

function MiniRing({ value = 0, size = 40, strokeWidth = 4, color = '#FEC926' }) {
  const pct = Math.min(100, Math.max(0, Number(value) || 0));
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - pct / 100);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90 shrink-0" aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="transparent" className="stroke-stone-200/80 dark:stroke-neutral-800" strokeWidth={strokeWidth} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="transparent"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeDasharray={c}
        strokeDashoffset={offset}
        strokeLinecap="round"
        style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.16, 1, 0.3, 1)' }}
      />
    </svg>
  );
}

export default function DashboardView({ token, onNavigateTab }) {
  const [selectedBase, setSelectedBase] = useState('ALL');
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

  const handleRefresh = () => {
    fetchDashboardStats(selectedBase, true);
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
        key: est.estado_id,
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

  const categoriasActivas = useMemo(
    () =>
      porCategoria
        .filter((cat) => (Number(cat.cantidad) || 0) > 0)
        .map((cat) => ({
          key: cat.tipo_id,
          label: cat.tipo_nombre,
          value: Number(cat.cantidad) || 0,
        })),
    [porCategoria]
  );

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

  const mesaFlowStatesData = useMemo(() => aggregateMesaFlowStates(mesaResumen), [mesaResumen]);
  const closedByMotive = useMemo(() => aggregateClosedByCategory(closedTickets), [closedTickets]);
  const closedByTech = useMemo(() => aggregateClosedByTechnician(closedTickets), [closedTickets]);

  const totalEquipos = Number(resumen.totalEquipos) || 0;
  const totalEmpleados = Number(resumen.totalEmpleados) || 0;
  const asignadosPct = totalEquipos > 0 ? Math.round((equipmentCounts.asignados / totalEquipos) * 100) : 0;
  const resguardoPct = totalEquipos > 0 ? Math.max(0, 100 - asignadosPct) : 0;
  const equiposPorEmpleado = totalEmpleados > 0 ? (totalEquipos / totalEmpleados).toFixed(1) : '0.0';

  const totalTickets = Number(mesaResumen.total) || 0;
  const recibidosTotal = (Number(mesaResumen.recibidos) || 0) + (Number(mesaResumen.asignados) || 0);
  const enProcesoTotal = Number(mesaResumen.en_proceso) || 0;
  const finalizadosTotal = Number(mesaResumen.finalizados) || 0;
  const tasaCierre = totalTickets > 0 ? Math.round((finalizadosTotal / totalTickets) * 100) : 0;
  const satisfaccion = mesaResumen.promedio_satisfaccion != null ? Number(mesaResumen.promedio_satisfaccion) : null;

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-[1440px] space-y-5 p-4 sm:p-6 lg:p-8 animate-pulse">
        <div className="flex items-center justify-between">
          <div className="h-8 w-44 rounded-lg bg-stone-200 dark:bg-neutral-800" />
          <div className="h-10 w-64 rounded-lg bg-stone-200 dark:bg-neutral-800" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 rounded-xl bg-stone-200 dark:bg-neutral-800" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="h-72 rounded-xl bg-stone-200 dark:bg-neutral-800 lg:col-span-8" />
          <div className="h-72 rounded-xl bg-stone-200 dark:bg-neutral-800 lg:col-span-4" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="mx-auto max-w-lg p-6 sm:p-10">
        <div className="dash-card space-y-4 rounded-xl border border-red-200 bg-white p-6 text-center dark:border-red-900/50 dark:bg-[#141416]">
          <AlertTriangle className="mx-auto h-8 w-8 text-red-600 dark:text-red-400" strokeWidth={1.75} />
          <p className="text-sm font-medium text-stone-900 dark:text-white">{error}</p>
          <button
            type="button"
            onClick={handleRefresh}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-stone-950 px-4 py-2 text-xs font-semibold text-[#FEC926] transition-colors hover:bg-neutral-800 dark:bg-[#FEC926] dark:text-neutral-950"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  const flowSteps = [
    { label: '1. Recibidos', count: recibidosTotal, sub: `${mesaResumen.sin_asignar || 0} sin asignar`, color: '#FEC926' },
    { label: '2. En proceso', count: enProcesoTotal, sub: `${mesaResumen.prioritarios_activos || 0} alta / urgente`, color: '#3B82F6' },
    { label: '3. Finalizados', count: finalizadosTotal, sub: `${mesaResumen.finalizados_mes || 0} este mes`, color: '#10B981' },
  ];

  return (
    <div className={`mx-auto max-w-[1440px] space-y-6 p-4 sm:p-6 lg:p-8 transition-opacity duration-200 ${isRefreshing ? 'opacity-75' : 'opacity-100'}`}>
      {/* Encabezado limpio con filtro Perú / YL */}
      <header className="dash-enter flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-stone-950 dark:text-white">
            Inicio
          </h1>
          <div className="mt-1 flex items-center gap-2 text-xs text-stone-500 dark:text-neutral-400">
            <span className="relative flex h-2 w-2" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            <MapPin className="h-3.5 w-3.5 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
            <span>{selectedBase === 'ALL' ? 'Todas las bases (Perú y YL)' : activeBaseLabel}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filtrar indicadores por base"
            className="dash-card inline-flex items-center rounded-lg border border-stone-200/90 bg-white p-1 dark:border-neutral-800 dark:bg-[#141416]"
          >
            {BASE_OPTIONS.map((opt) => {
              const isSelected = selectedBase === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSelectedBase(opt.id)}
                  aria-pressed={isSelected}
                  className={`min-h-[34px] cursor-pointer rounded-md px-3.5 text-xs font-semibold transition-all duration-200 ${
                    isSelected
                      ? 'bg-[#111112] text-[#FEC926] shadow-xs dark:bg-[#FEC926] dark:text-neutral-950'
                      : 'text-stone-600 hover:bg-stone-100/80 hover:text-stone-950 dark:text-neutral-400 dark:hover:bg-neutral-800/60 dark:hover:text-white'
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
            className="dash-card inline-flex h-[42px] w-[42px] cursor-pointer items-center justify-center rounded-lg border border-stone-200/90 bg-white text-stone-600 transition-all hover:border-stone-300 hover:text-stone-950 disabled:opacity-50 dark:border-neutral-800 dark:bg-[#141416] dark:text-neutral-400 dark:hover:border-neutral-700 dark:hover:text-white"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin text-[#FEC926]' : ''}`} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* FILA 1: 4 Tarjetas KPI Ejecutivas con micro-visualizaciones y números animados */}
      <section
        aria-label="Indicadores principales"
        className="dash-enter dash-delay-1 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* KPI 1: Mesa de Ayuda */}
        <button
          type="button"
          onClick={() => onNavigateTab?.('tickets')}
          className="dash-card dash-card-interactive group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-xl border border-stone-200/90 bg-white p-5 text-left dark:border-neutral-800 dark:bg-[#141416]"
        >
          <span className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-[#111112] via-[#FEC926] to-[#FEC926]" aria-hidden="true" />
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-stone-500 dark:text-neutral-400">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#111112] text-[#FEC926] dark:bg-[#FEC926]/15">
                <Ticket className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              </span>
              Mesa de Ayuda
            </span>
            <ArrowRight className="h-4 w-4 text-stone-300 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-stone-800 dark:text-neutral-600 dark:group-hover:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
          </div>

          <div className="mt-4 flex items-end justify-between gap-3">
            <div>
              <div className="font-mono text-3xl font-bold leading-none tabular-nums text-stone-950 dark:text-white">
                <AnimatedNumber value={mesaResumen.activos || 0} />
              </div>
              <div className="mt-1.5 text-xs text-stone-500 dark:text-neutral-400">
                Activos · <strong className="font-semibold text-stone-700 dark:text-neutral-200">{finalizadosTotal}</strong> finalizados
              </div>
            </div>
            <MiniRing value={tasaCierre} color="#059669" />
          </div>

          <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-stone-100 pt-2.5 text-[11px] text-stone-500 dark:border-neutral-800/80 dark:text-neutral-400">
            <span className="truncate">{mesaResumen.sin_asignar || 0} sin asignar · {enProcesoTotal} en proceso</span>
            <span className="shrink-0 whitespace-nowrap font-mono font-semibold text-emerald-700 dark:text-emerald-400">{tasaCierre}% cierre</span>
          </div>
        </button>

        {/* KPI 2: Equipos activos con barra de distribución */}
        <button
          type="button"
          onClick={() => onNavigateTab?.('inventory')}
          className="dash-card dash-card-interactive group flex cursor-pointer flex-col justify-between rounded-xl border border-stone-200/90 bg-white p-5 text-left dark:border-neutral-800 dark:bg-[#141416]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-stone-500 dark:text-neutral-400">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-stone-100 text-stone-800 dark:bg-neutral-800 dark:text-neutral-200">
                <Monitor className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              </span>
              Equipos activos
            </span>
            <ArrowRight className="h-4 w-4 text-stone-300 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-stone-800 dark:text-neutral-600 dark:group-hover:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
          </div>

          <div className="mt-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-3xl font-bold leading-none tabular-nums text-stone-950 dark:text-white">
                <AnimatedNumber value={totalEquipos} />
              </span>
              <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {asignadosPct}% asignados
              </span>
            </div>

            {/* Barra apilada de utilización */}
            <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-neutral-800">
              <div
                className="h-full bg-emerald-500 transition-all duration-500"
                style={{ width: `${asignadosPct}%` }}
              />
              <div
                className="h-full bg-[#FEC926] transition-all duration-500"
                style={{ width: `${resguardoPct}%` }}
              />
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-stone-100 pt-2.5 text-[11px] text-stone-500 dark:border-neutral-800/80 dark:text-neutral-400">
            <span>{equipmentCounts.asignados} asignados</span>
            <span>{equipmentCounts.resguardo} resguardo</span>
          </div>
        </button>

        {/* KPI 3: Mantenimientos del mes con anillo preventivo */}
        <button
          type="button"
          onClick={() => onNavigateTab?.('agenda')}
          className="dash-card dash-card-interactive group flex cursor-pointer flex-col justify-between rounded-xl border border-stone-200/90 bg-white p-5 text-left dark:border-neutral-800 dark:bg-[#141416]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-stone-500 dark:text-neutral-400">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#FEC926]/20 text-amber-800 dark:bg-[#FEC926]/15 dark:text-[#FEC926]">
                <Wrench className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              </span>
              Mantenimientos mes
            </span>
            <ArrowRight className="h-4 w-4 text-stone-300 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-stone-800 dark:text-neutral-600 dark:group-hover:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
          </div>

          <div className="mt-4 flex items-end justify-between gap-3">
            <div>
              <div className="font-mono text-3xl font-bold leading-none tabular-nums text-stone-950 dark:text-white">
                <AnimatedNumber value={resumen.mantenimientosMes || 0} />
              </div>
              <div className="mt-1.5 text-xs text-stone-500 dark:text-neutral-400">
                {kpisMantenimiento.programados || 0} agendados · {resumen.totalMantenimientos || 0} total
              </div>
            </div>
            <MiniRing value={kpisMantenimiento.cumplimientoPreventivo ?? 0} color="#FEC926" />
          </div>

          <div className="mt-3.5 flex items-center justify-between border-t border-stone-100 pt-2.5 text-[11px] text-stone-500 dark:border-neutral-800/80 dark:text-neutral-400">
            <span>Eficiencia preventiva</span>
            <span className="font-mono font-semibold text-stone-900 dark:text-[#FEC926]">
              {kpisMantenimiento.cumplimientoPreventivo == null ? '—' : `${kpisMantenimiento.cumplimientoPreventivo}%`}
            </span>
          </div>
        </button>

        {/* KPI 4: Personal activo */}
        <button
          type="button"
          onClick={() => onNavigateTab?.('empleados')}
          className="dash-card dash-card-interactive group flex cursor-pointer flex-col justify-between rounded-xl border border-stone-200/90 bg-white p-5 text-left dark:border-neutral-800 dark:bg-[#141416]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-stone-500 dark:text-neutral-400">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-stone-100 text-stone-800 dark:bg-neutral-800 dark:text-neutral-200">
                <Users className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              </span>
              Personal activo
            </span>
            <ArrowRight className="h-4 w-4 text-stone-300 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-stone-800 dark:text-neutral-600 dark:group-hover:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
          </div>

          <div className="mt-4">
            <div className="font-mono text-3xl font-bold leading-none tabular-nums text-stone-950 dark:text-white">
              <AnimatedNumber value={totalEmpleados} />
            </div>
            <div className="mt-1.5 text-xs text-stone-500 dark:text-neutral-400">
              {selectedBase === 'ALL' ? 'Perú y YL' : activeBaseLabel}
            </div>
          </div>

          <div className="mt-3.5 flex items-center justify-between border-t border-stone-100 pt-2.5 text-[11px] text-stone-500 dark:border-neutral-800/80 dark:text-neutral-400">
            <span>Promedio de activos</span>
            <span className="font-mono font-semibold text-stone-900 dark:text-white">
              {equiposPorEmpleado} eq / pers.
            </span>
          </div>
        </button>
      </section>

      {/* FILA 2: Tiempos de atención (Área+Líneas) + Pulso Ejecutivo ITZ de Mesa de Ayuda */}
      <section aria-label="Desempeño de Mesa de Ayuda" className="dash-enter dash-delay-2 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <TimeSeriesDotChart
            title="Tiempos de atención"
            subtitle="Promedio laboral por etapa de tickets"
            tickets={mesaTickets}
          />
        </div>

        {/* Panel oscuro corporativo ITZ con embudo 3 pasos y satisfacción por estrellas */}
        <div className="dash-card flex flex-col justify-between overflow-hidden rounded-xl border border-neutral-800 bg-[#111112] p-5 text-white lg:col-span-4">
          <div>
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3.5">
              <div className="flex items-center gap-2">
                <Ticket className="h-4 w-4 text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
                <h2 className="text-sm font-semibold text-white">Flujo de Mesa de Ayuda</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab?.('tickets')}
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-[#FEC926] transition-colors hover:text-[#ffe066]"
              >
                <span>Abrir</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            {/* Embudo de 3 pasos */}
            <div className="mt-4 space-y-3.5">
              {flowSteps.map((step, idx) => {
                const pct = totalTickets > 0 ? Math.round((step.count / totalTickets) * 100) : 0;
                return (
                  <div key={step.label} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-medium text-neutral-200">{step.label}</span>
                      <span className="font-mono font-bold tabular-nums text-white">
                        {step.count}{' '}
                        <span className="font-normal text-neutral-400">({pct}%)</span>
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="dash-bar-fill h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${step.count > 0 ? Math.max(pct, 6) : 0}%`,
                          backgroundColor: step.color,
                          animationDelay: `${idx * 70}ms`,
                        }}
                      />
                    </div>
                    <div className="text-[11px] text-neutral-400">{step.sub}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Satisfacción visual + R4PTI1 */}
          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/10 pt-4">
            <div className="rounded-lg bg-white/[0.04] p-3 ring-1 ring-white/[0.06]">
              <span className="text-[11px] font-medium text-neutral-400">Satisfacción</span>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="font-mono text-xl font-bold tabular-nums text-white">
                  {satisfaccion != null ? <AnimatedNumber value={satisfaccion} decimals={1} /> : '—'}
                </span>
                <span className="text-xs text-neutral-500">/ 5</span>
              </div>
              <div className="mt-1.5 flex items-center gap-0.5" aria-hidden="true">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    className={`h-3 w-3 ${
                      satisfaccion != null && n <= Math.round(satisfaccion)
                        ? 'fill-[#FEC926] text-[#FEC926]'
                        : 'text-neutral-700'
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="rounded-lg bg-white/[0.04] p-3 ring-1 ring-white/[0.06]">
              <span className="text-[11px] font-medium text-neutral-400">Reportes R4PTI1</span>
              <div className="mt-1 flex items-center gap-1.5">
                <FileCheck2 className="h-4 w-4 text-emerald-400" strokeWidth={1.75} aria-hidden="true" />
                <span className="font-mono text-xl font-bold tabular-nums text-white">
                  <AnimatedNumber value={mesaResumen.con_reporte_pdf || 0} />
                </span>
              </div>
              <div className="mt-1.5 text-[11px] text-neutral-400">
                {mesaResumen.total_calificados || 0} calificados
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Cola activa de tickets (solo aparece cuando existen tickets pendientes para evitar bloques vacíos) */}
      {activeTicketsQueue.length > 0 && (
        <section aria-label="Tickets activos en cola" className="dash-enter dash-delay-2 dash-card rounded-xl border border-stone-200/90 bg-white dark:border-neutral-800 dark:bg-[#141416]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/80 px-5 py-3.5 dark:border-neutral-800">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#FEC926]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-stone-950 dark:text-white">
                Tickets activos en cola ({activeTicketsQueue.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab?.('tickets')}
              className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-stone-700 hover:text-stone-950 dark:text-[#FEC926] dark:hover:text-[#ffd95c]"
            >
              <span>Atender en Mesa de Ayuda</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-stone-200/80 text-[11px] font-medium text-stone-500 dark:border-neutral-800 dark:text-neutral-400">
                  <th className="px-5 py-2.5">Folio</th>
                  <th className="px-4 py-2.5">Motivo</th>
                  <th className="px-4 py-2.5">Solicitante</th>
                  <th className="px-4 py-2.5">Prioridad</th>
                  <th className="px-4 py-2.5">Técnico</th>
                  <th className="px-5 py-2.5 text-right">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-neutral-800/80">
                {activeTicketsQueue.map((ticket) => {
                  const prio = PRIORITY_DOT[String(ticket.prioridad || '').toLowerCase()] || PRIORITY_DOT.media;
                  const stateMeta = TICKET_STATE_LABEL[ticket.estado] || { label: ticket.estado, dot: 'bg-stone-400' };
                  const motive = [ticket.motivo_grupo, ticket.motivo_opcion].filter(Boolean).join(' · ') || ticket.categoria_falla || ticket.titulo || 'Soporte técnico';
                  return (
                    <tr key={ticket.id} className="transition-colors hover:bg-stone-50/80 dark:hover:bg-neutral-800/35">
                      <td className="whitespace-nowrap px-5 py-3 font-mono font-semibold text-stone-950 dark:text-white">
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
                      <td className="whitespace-nowrap px-5 py-3 text-right">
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
        </section>
      )}

      {/* FILA 3: Gráficas de Tickets (Estado + Motivos + Técnicos) */}
      <section aria-label="Analítica de tickets" className="dash-enter dash-delay-3 grid grid-cols-1 gap-5 lg:grid-cols-3">
        <DonutChart
          title="Estado de tickets"
          subtitle="Distribución por etapa"
          data={mesaFlowStatesData}
          centerLabel="Tickets"
          centerValue={totalTickets}
          emptyMessage="Sin tickets registrados"
        />

        <HorizontalBarChart
          title="Cerrados por motivo"
          subtitle="Incidencias resueltas"
          data={closedByMotive}
          barColor="#EAB308"
          barColorEnd="#FEC926"
          maxItems={6}
          emptyMessage="Aún no hay tickets cerrados"
        />

        <HorizontalBarChart
          title="Desempeño por técnico"
          subtitle="Cierres, tiempo promedio y calificación"
          data={closedByTech}
          barColor="#059669"
          barColorEnd="#34D399"
          maxItems={6}
          emptyMessage="Aún no hay tickets cerrados"
          renderSubtext={(item) => (
            <span>
              Promedio: <strong className="font-mono text-stone-800 dark:text-neutral-200">{formatDurationMinutes(item.avgMinutes)}</strong>
              {item.avgRating ? ` · ★ ${item.avgRating}` : ''}
            </span>
          )}
        />
      </section>

      {/* FILA 4: Inventario (Categorías + Estado del inventario) */}
      <section aria-label="Parque informático e inventario" className="dash-enter dash-delay-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <HorizontalBarChart
            title="Categorías de equipos"
            subtitle="Activos por tipo de equipo"
            data={categoriasActivas}
            barColor="#D97706"
            barColorEnd="#FEC926"
            maxItems={8}
            emptyMessage="Sin equipos registrados en esta base"
            headerAction={
              <div className="flex items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => onNavigateTab?.('inventory')}
                  className="inline-flex cursor-pointer items-center gap-1 font-medium text-stone-700 hover:text-stone-950 dark:text-[#FEC926]"
                >
                  Inventario <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab?.('catalogos')}
                  className="inline-flex cursor-pointer items-center gap-1 font-medium text-stone-500 hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white"
                >
                  Catálogos <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
            }
          />
        </div>

        <div className="dash-card flex flex-col gap-5 rounded-xl border border-stone-200/90 bg-white p-5 dark:border-neutral-800 dark:bg-[#141416] lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-stone-950 dark:text-white">Estado del inventario</h2>
              <p className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">Condición operativa total</p>
            </div>
            <FolderTree className="h-4 w-4 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
          </div>

          <div className="my-auto">
            <DonutChart
              embedded
              data={equipoEstadoChartData}
              centerLabel="Total"
              centerValue={totalEquiposPorEstado}
              emptyMessage="Sin estados registrados"
              ariaLabel="Distribución de equipos por estado"
            />
          </div>
        </div>
      </section>

      {/* FILA 5: Mantenimiento Preventivo (Medidor radial) + Próximos Mantenimientos */}
      <section aria-label="Mantenimiento y agenda" className="dash-enter dash-delay-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="dash-card flex flex-col justify-between gap-5 rounded-xl border border-stone-200/90 bg-white p-5 dark:border-neutral-800 dark:bg-[#141416] lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-stone-950 dark:text-white">Mantenimiento</h2>
              <p className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">Cumplimiento del programa SGI</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab?.('bitacora')}
              className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-stone-700 hover:text-stone-950 dark:text-[#FEC926]"
            >
              Bitácora <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>

          <div className="flex justify-center py-1">
            <RadialGauge
              value={kpisMantenimiento.cumplimientoPreventivo}
              size={134}
              strokeWidth={11}
              color="#FEC926"
              label="Cumplimiento preventivo"
              sublabel="Preventivo"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 border-t border-stone-100 pt-4 dark:border-neutral-800/80">
            <div className="rounded-lg bg-stone-50 px-3 py-2 dark:bg-neutral-900/70">
              <span className="text-[11px] text-stone-500 dark:text-neutral-400">Preventivos</span>
              <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-stone-950 dark:text-white">
                {kpisMantenimiento.preventivos || 0}
              </p>
            </div>
            <div className="rounded-lg bg-stone-50 px-3 py-2 dark:bg-neutral-900/70">
              <span className="text-[11px] text-stone-500 dark:text-neutral-400">Correctivos</span>
              <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-stone-950 dark:text-white">
                {kpisMantenimiento.correctivos || 0}
              </p>
            </div>
            <div className="rounded-lg bg-stone-50 px-3 py-2 dark:bg-neutral-900/70">
              <span className="text-[11px] text-stone-500 dark:text-neutral-400">Completados</span>
              <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {kpisMantenimiento.realizados || 0}
              </p>
            </div>
            <div className="rounded-lg bg-stone-50 px-3 py-2 dark:bg-neutral-900/70">
              <span className="text-[11px] text-stone-500 dark:text-neutral-400">Programados</span>
              <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-amber-700 dark:text-[#FEC926]">
                {kpisMantenimiento.programados || 0}
              </p>
            </div>
          </div>
        </div>

        <div className="dash-card flex flex-col rounded-xl border border-stone-200/90 bg-white dark:border-neutral-800 dark:bg-[#141416] lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/80 px-5 py-4 dark:border-neutral-800">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-stone-500 dark:text-neutral-400" strokeWidth={1.75} aria-hidden="true" />
              <h2 className="text-sm font-semibold text-stone-950 dark:text-white">Próximos mantenimientos</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab?.('agenda')}
              className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-stone-700 hover:text-stone-950 dark:text-[#FEC926]"
            >
              Ver agenda <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>

          {proximosMantenimientos.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-stone-200/80 text-[11px] font-medium text-stone-500 dark:border-neutral-800 dark:text-neutral-400">
                    <th className="px-4 py-2.5">Fecha</th>
                    <th className="px-3 py-2.5">Equipo</th>
                    <th className="px-3 py-2.5">Responsable</th>
                    <th className="px-3 py-2.5">Tipo</th>
                    <th className="px-3 py-2.5">Técnico</th>
                    <th className="px-4 py-2.5 text-right">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-neutral-800/80">
                  {proximosMantenimientos.map((item) => {
                    const fecha = item.fecha_programada
                      ? new Date(item.fecha_programada).toLocaleDateString('es-MX', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })
                      : 'Sin fecha';
                    return (
                      <tr key={item.id} className="transition-colors hover:bg-stone-50/80 dark:hover:bg-neutral-800/35">
                        <td className="whitespace-nowrap px-4 py-3">
                          <span className="font-medium text-stone-950 dark:text-white">{fecha}</span>
                          {(item.hora_programada || item.turno) && (
                            <span className="block text-[11px] text-stone-400 dark:text-neutral-500">
                              {item.hora_programada || item.turno}
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3">
                          <span className="font-mono font-semibold text-stone-950 dark:text-white">
                            {item.hostname || 'Sin hostname'}
                          </span>
                          <span className="block font-mono text-[11px] text-stone-400 dark:text-neutral-500">
                            {item.serial || '—'}
                          </span>
                        </td>
                        <td className="max-w-[155px] px-3 py-3">
                          <span className="block truncate font-medium text-stone-800 dark:text-neutral-200" title={item.equipo_personal_asignado || 'Resguardo'}>
                            {item.equipo_personal_asignado || 'Resguardo'}
                          </span>
                          <span className="block truncate text-[11px] text-stone-400 dark:text-neutral-500">
                            {item.equipo_area || '—'}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 capitalize text-stone-700 dark:text-neutral-300">
                          {item.tipo_mantenimiento || 'Preventivo'}
                        </td>
                        <td className="max-w-[140px] truncate px-3 py-3 text-stone-600 dark:text-neutral-400" title={item.tecnico_nombre || 'Por asignar'}>
                          {item.tecnico_nombre || 'Por asignar'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <span className="inline-flex items-center gap-1.5 font-medium capitalize text-stone-800 dark:text-neutral-200">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#FEC926]" aria-hidden="true" />
                            {item.estado}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="my-auto flex flex-col items-center justify-center gap-2 py-12 text-center text-xs text-stone-500 dark:text-neutral-400">
              <CheckCircle2 className="h-6 w-6 text-emerald-600" strokeWidth={1.75} aria-hidden="true" />
              <span>No hay mantenimientos pendientes agendados.</span>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
