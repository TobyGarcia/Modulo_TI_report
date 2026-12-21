import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ClipboardList,
  FolderTree,
  MapPin,
  Monitor,
  Package,
  RefreshCw,
  Star,
  Ticket,
  Users,
  Wrench,
} from 'lucide-react';
import { DonutChart, HorizontalBarChart, TimeSeriesDotChart } from './ui/AdminCharts';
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

export default function DashboardView({ token, onNavigateTab }) {
  const [selectedBase, setSelectedBase] = useState('ALL');
  const [activeSection, setActiveSection] = useState('mesa');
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
  const consumoMateriales = data?.consumoMateriales || [];
  const mesaResumen = data?.mesaTickets?.resumen || {};
  const mesaTickets = data?.mesaTickets?.tickets || [];
  const insumosResumen = data?.insumosResumen || { total_activos: 0, sin_stock: 0, stock_bajo: 0, alertas: [] };

  const activeBaseLabel = BASE_OPTIONS.find((b) => b.id === selectedBase)?.label || 'Todas';

  const equipmentCounts = useMemo(() => {
    let asignados = 0;
    let resguardo = 0;
    for (const est of porEstado) {
      const norm = String(est.estado_nombre || '').toLowerCase();
      if (norm.includes('asignado')) asignados += Number(est.cantidad) || 0;
      else if (norm.includes('resguardo')) resguardo += Number(est.cantidad) || 0;
    }
    return { asignados, resguardo };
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

  const totalTickets = Number(mesaResumen.total) || 0;
  const finalizadosTickets = Number(mesaResumen.finalizados) || 0;
  const tasaCierre = totalTickets > 0 ? Math.round((finalizadosTickets / totalTickets) * 100) : 0;
  const insumosEnAlerta = (Number(insumosResumen.sin_stock) || 0) + (Number(insumosResumen.stock_bajo) || 0);

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-[1440px] space-y-6 p-4 sm:p-6 lg:p-8 animate-pulse">
        <div className="flex items-center justify-between">
          <div className="h-7 w-40 rounded bg-stone-200 dark:bg-neutral-800" />
          <div className="h-9 w-64 rounded bg-stone-200 dark:bg-neutral-800" />
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-24 rounded-lg bg-stone-200 dark:bg-neutral-800" />
          ))}
        </div>
        <div className="h-80 rounded-lg bg-stone-200 dark:bg-neutral-800" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="mx-auto max-w-lg p-6 sm:p-10">
        <div className="space-y-4 rounded-lg border border-red-200 bg-white p-6 text-center dark:border-red-900/50 dark:bg-[#141416]">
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

  const sections = [
    { id: 'mesa', label: 'Mesa de Ayuda', count: mesaResumen.activos || 0, icon: Ticket },
    { id: 'inventario', label: 'Inventario', count: resumen.totalEquipos || 0, icon: Monitor },
    { id: 'mantenimiento', label: 'Mantenimiento y Agenda', count: kpisMantenimiento.programados || 0, icon: Wrench },
    { id: 'insumos', label: 'Insumos y Consumos', count: insumosEnAlerta, icon: Package },
  ];

  return (
    <div className={`mx-auto max-w-[1440px] space-y-6 p-4 sm:p-6 lg:p-8 transition-opacity duration-150 ${isRefreshing ? 'opacity-75' : 'opacity-100'}`}>
      {/* Encabezado limpio con filtro de base Perú / YL */}
      <header className="flex flex-col justify-between gap-4 border-b border-stone-200 pb-5 dark:border-neutral-800 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-stone-950 dark:text-white">
            Inicio
          </h1>
          <div className="mt-1 flex items-center gap-1.5 text-xs text-stone-500 dark:text-neutral-400">
            <MapPin className="h-3.5 w-3.5 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
            <span>{selectedBase === 'ALL' ? 'Todas las bases (Perú y YL)' : activeBaseLabel}</span>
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
                  className={`min-h-[34px] cursor-pointer rounded px-3 text-xs font-medium transition-colors ${
                    isSelected
                      ? 'bg-stone-950 text-[#FEC926] dark:bg-[#FEC926] dark:text-neutral-950'
                      : 'text-stone-600 hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white'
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
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-stone-200 bg-white text-stone-600 transition-colors hover:border-stone-300 hover:text-stone-950 disabled:opacity-50 dark:border-neutral-800 dark:bg-[#141416] dark:text-neutral-400 dark:hover:border-neutral-700 dark:hover:text-white"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin text-[#FEC926]' : ''}`} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Franja superior de KPIs operativos (1 enlace directo por módulo) */}
      <section
        aria-label="Resumen operativo por módulo"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-stone-200 bg-stone-200 dark:border-neutral-800 dark:bg-neutral-800 sm:grid-cols-3 lg:grid-cols-5"
      >
        <button
          type="button"
          onClick={() => onNavigateTab?.('tickets')}
          className="group relative flex cursor-pointer flex-col justify-between bg-white p-4 text-left transition-colors hover:bg-stone-50 dark:bg-[#141416] dark:hover:bg-[#19191d]"
        >
          <span className="absolute inset-x-0 top-0 h-[2px] bg-[#FEC926]" aria-hidden="true" />
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-neutral-400">
              <Ticket className="h-3.5 w-3.5 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
              Tickets activos
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-stone-300 transition-transform group-hover:translate-x-0.5 group-hover:text-stone-700 dark:text-neutral-600 dark:group-hover:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="mt-3 font-mono text-2xl font-bold tabular-nums text-stone-950 dark:text-white">
            {mesaResumen.activos || 0}
          </div>
          <div className="mt-1 text-xs text-stone-500 dark:text-neutral-400">
            {mesaResumen.sin_asignar || 0} sin asignar · {mesaResumen.en_proceso || 0} en proceso
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab?.('inventory')}
          className="group flex cursor-pointer flex-col justify-between bg-white p-4 text-left transition-colors hover:bg-stone-50 dark:bg-[#141416] dark:hover:bg-[#19191d]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-neutral-400">
              <Monitor className="h-3.5 w-3.5 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
              Equipos activos
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-stone-300 transition-transform group-hover:translate-x-0.5 group-hover:text-stone-700 dark:text-neutral-600 dark:group-hover:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="mt-3 font-mono text-2xl font-bold tabular-nums text-stone-950 dark:text-white">
            {resumen.totalEquipos || 0}
          </div>
          <div className="mt-1 text-xs text-stone-500 dark:text-neutral-400">
            {equipmentCounts.asignados} asignados · {equipmentCounts.resguardo} resguardo
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab?.('insumos')}
          className="group flex cursor-pointer flex-col justify-between bg-white p-4 text-left transition-colors hover:bg-stone-50 dark:bg-[#141416] dark:hover:bg-[#19191d]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-neutral-400">
              <Package className="h-3.5 w-3.5 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
              Insumos en alerta
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-stone-300 transition-transform group-hover:translate-x-0.5 group-hover:text-stone-700 dark:text-neutral-600 dark:group-hover:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className={`mt-3 font-mono text-2xl font-bold tabular-nums ${insumosEnAlerta > 0 ? 'text-amber-700 dark:text-[#FEC926]' : 'text-stone-950 dark:text-white'}`}>
            {insumosEnAlerta}
          </div>
          <div className="mt-1 text-xs text-stone-500 dark:text-neutral-400">
            {insumosEnAlerta > 0
              ? `${insumosResumen.sin_stock || 0} sin stock · ${insumosResumen.stock_bajo || 0} bajo mín.`
              : `${insumosResumen.total_activos || 0} artículos con stock`}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab?.('agenda')}
          className="group flex cursor-pointer flex-col justify-between bg-white p-4 text-left transition-colors hover:bg-stone-50 dark:bg-[#141416] dark:hover:bg-[#19191d]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-neutral-400">
              <Wrench className="h-3.5 w-3.5 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
              Mantenimientos mes
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-stone-300 transition-transform group-hover:translate-x-0.5 group-hover:text-stone-700 dark:text-neutral-600 dark:group-hover:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="mt-3 font-mono text-2xl font-bold tabular-nums text-stone-950 dark:text-white">
            {resumen.mantenimientosMes || 0}
          </div>
          <div className="mt-1 text-xs text-stone-500 dark:text-neutral-400">
            Preventivo: {kpisMantenimiento.cumplimientoPreventivo == null ? '—' : `${kpisMantenimiento.cumplimientoPreventivo}%`} · {kpisMantenimiento.programados || 0} agendados
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab?.('empleados')}
          className="group col-span-2 flex cursor-pointer flex-col justify-between bg-white p-4 text-left transition-colors hover:bg-stone-50 dark:bg-[#141416] dark:hover:bg-[#19191d] sm:col-span-1"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-neutral-400">
              <Users className="h-3.5 w-3.5 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
              Personal activo
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-stone-300 transition-transform group-hover:translate-x-0.5 group-hover:text-stone-700 dark:text-neutral-600 dark:group-hover:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="mt-3 font-mono text-2xl font-bold tabular-nums text-stone-950 dark:text-white">
            {resumen.totalEmpleados || 0}
          </div>
          <div className="mt-1 text-xs text-stone-500 dark:text-neutral-400">
            {selectedBase === 'ALL' ? 'Perú y YL' : activeBaseLabel}
          </div>
        </button>
      </section>

      {/* Navegación por pestañas planas (sin carrusel ni etiquetas) */}
      <nav aria-label="Secciones del panel de inicio" className="border-b border-stone-200 dark:border-neutral-800">
        <div className="no-scrollbar flex items-center gap-6 overflow-x-auto">
          {sections.map((section) => {
            const Icon = section.icon;
            const isActive = activeSection === section.id;
            return (
              <button
                key={section.id}
                type="button"
                onClick={() => setActiveSection(section.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`inline-flex shrink-0 cursor-pointer items-center gap-2 border-b-2 pb-3 pt-1 text-sm font-medium transition-colors ${
                  isActive
                    ? 'border-[#FEC926] text-stone-950 dark:text-white'
                    : 'border-transparent text-stone-500 hover:text-stone-800 dark:text-neutral-400 dark:hover:text-neutral-200'
                }`}
              >
                <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>{section.label}</span>
                <span className="font-mono text-xs text-stone-400 dark:text-neutral-500">
                  {section.count}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* SECCIÓN 1: MESA DE AYUDA (FLUJO V2) */}
      {activeSection === 'mesa' && (
        <div className="space-y-6">
          {/* Embudo 3 pasos del nuevo flujo + calidad de cierre */}
          <div className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-stone-200 bg-stone-200 dark:border-neutral-800 dark:bg-neutral-800 md:grid-cols-4">
            <div className="bg-white p-4 dark:bg-[#141416]">
              <div className="flex items-center gap-2 text-xs font-medium text-stone-500 dark:text-neutral-400">
                <span className="h-2 w-2 rounded-full bg-[#FEC926]" aria-hidden="true" />
                1. Recibidos
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-bold tabular-nums text-stone-950 dark:text-white">
                  {(mesaResumen.recibidos || 0) + (mesaResumen.asignados || 0)}
                </span>
                <span className="text-xs text-stone-500 dark:text-neutral-400">
                  {mesaResumen.sin_asignar || 0} sin asignar · {mesaResumen.asignados || 0} asignados
                </span>
              </div>
            </div>

            <div className="bg-white p-4 dark:bg-[#141416]">
              <div className="flex items-center gap-2 text-xs font-medium text-stone-500 dark:text-neutral-400">
                <span className="h-2 w-2 rounded-full bg-blue-600" aria-hidden="true" />
                2. En proceso
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-bold tabular-nums text-stone-950 dark:text-white">
                  {mesaResumen.en_proceso || 0}
                </span>
                <span className="text-xs text-stone-500 dark:text-neutral-400">
                  {mesaResumen.prioritarios_activos || 0} alta / urgente activos
                </span>
              </div>
            </div>

            <div className="bg-white p-4 dark:bg-[#141416]">
              <div className="flex items-center gap-2 text-xs font-medium text-stone-500 dark:text-neutral-400">
                <span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />
                3. Finalizados
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-bold tabular-nums text-stone-950 dark:text-white">
                  {finalizadosTickets}
                </span>
                <span className="text-xs text-stone-500 dark:text-neutral-400">
                  {tasaCierre}% de {totalTickets} · {mesaResumen.finalizados_mes || 0} este mes
                </span>
              </div>
            </div>

            <div className="bg-white p-4 dark:bg-[#141416]">
              <div className="flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-neutral-400">
                <Star className="h-3.5 w-3.5 text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
                Satisfacción y R4PTI1
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-bold tabular-nums text-stone-950 dark:text-white">
                  {mesaResumen.promedio_satisfaccion != null ? `${mesaResumen.promedio_satisfaccion} / 5` : '—'}
                </span>
                <span className="text-xs text-stone-500 dark:text-neutral-400">
                  {mesaResumen.con_reporte_pdf || 0} PDF generados
                </span>
              </div>
            </div>
          </div>

          {/* Cola activa de tickets */}
          <div className="rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-5 py-3.5 dark:border-neutral-800">
              <h2 className="text-sm font-semibold text-stone-950 dark:text-white">
                Tickets activos en cola
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab?.('tickets')}
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-stone-700 hover:text-stone-950 dark:text-[#FEC926] dark:hover:text-[#ffd95c]"
              >
                <span>Abrir Mesa de Ayuda</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            {activeTicketsQueue.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-[11px] font-medium text-stone-500 dark:border-neutral-800 dark:text-neutral-400">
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
                        <tr key={ticket.id} className="hover:bg-stone-50/70 dark:hover:bg-neutral-800/30">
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
            ) : (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-stone-500 dark:text-neutral-400">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" strokeWidth={1.75} aria-hidden="true" />
                <span>Sin tickets activos pendientes en {selectedBase === 'ALL' ? 'ninguna base' : activeBaseLabel}.</span>
              </div>
            )}
          </div>

          {/* Gráficas de Mesa de Ayuda v2 */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <DonutChart
              title="Estado de tickets"
              data={mesaFlowStatesData}
              centerLabel="Tickets"
              centerValue={totalTickets}
              emptyMessage="Sin tickets registrados"
            />

            <HorizontalBarChart
              title="Cerrados por motivo"
              data={closedByMotive}
              barColor="#FEC926"
              emptyMessage="Aún no hay tickets cerrados"
            />

            <HorizontalBarChart
              title="Cerrados por técnico"
              data={closedByTech}
              barColor="#059669"
              emptyMessage="Aún no hay tickets cerrados"
              renderSubtext={(item) => (
                <span>
                  Promedio: <strong className="font-mono text-stone-800 dark:text-neutral-200">{formatDurationMinutes(item.avgMinutes)}</strong>
                  {item.avgRating ? ` · ★ ${item.avgRating}` : ''}
                </span>
              )}
            />
          </div>

          <TimeSeriesDotChart
            title="Tiempos de atención"
            tickets={mesaTickets}
          />
        </div>
      )}

      {/* SECCIÓN 2: INVENTARIO Y EQUIPOS */}
      {activeSection === 'inventario' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-lg border border-stone-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#141416] lg:col-span-7">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3 dark:border-neutral-800">
              <div className="flex items-center gap-2">
                <FolderTree className="h-4 w-4 text-stone-500 dark:text-neutral-400" strokeWidth={1.75} aria-hidden="true" />
                <h2 className="text-sm font-semibold text-stone-950 dark:text-white">Categorías de equipos</h2>
              </div>
              <div className="flex items-center gap-4 text-xs">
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
            </div>

            {porCategoria.length > 0 ? (
              <div className="space-y-3.5">
                {porCategoria.map((cat) => {
                  const total = Number(resumen.totalEquipos) || 0;
                  const qty = Number(cat.cantidad) || 0;
                  const pct = total > 0 ? Math.round((qty / total) * 100) : 0;
                  return (
                    <div key={cat.tipo_id} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-medium text-stone-800 dark:text-neutral-200">{cat.tipo_nombre}</span>
                        <span className="shrink-0 font-mono font-semibold tabular-nums text-stone-950 dark:text-white">
                          {qty} <span className="font-normal text-stone-400 dark:text-neutral-500">({pct}%)</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-sm bg-stone-100 dark:bg-neutral-800">
                        <div
                          className="h-full rounded-sm bg-[#FEC926] transition-all duration-300"
                          style={{ width: `${qty > 0 ? Math.max(pct, 3) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="py-8 text-center text-xs text-stone-500 dark:text-neutral-400">
                Sin equipos registrados en esta base.
              </p>
            )}
          </div>

          <div className="space-y-5 rounded-lg border border-stone-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#141416] lg:col-span-5">
            <div className="border-b border-stone-100 pb-3 dark:border-neutral-800">
              <h2 className="text-sm font-semibold text-stone-950 dark:text-white">Estado del inventario</h2>
            </div>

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
      )}

      {/* SECCIÓN 3: MANTENIMIENTO Y AGENDA */}
      {activeSection === 'mantenimiento' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-stone-200 bg-stone-200 dark:border-neutral-800 dark:bg-neutral-800 lg:grid-cols-4">
            <div className="bg-white p-4 dark:bg-[#141416]">
              <span className="text-xs font-medium text-stone-500 dark:text-neutral-400">Preventivos</span>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-stone-950 dark:text-white">
                {kpisMantenimiento.preventivos || 0}
              </p>
            </div>
            <div className="bg-white p-4 dark:bg-[#141416]">
              <span className="text-xs font-medium text-stone-500 dark:text-neutral-400">Correctivos</span>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-stone-950 dark:text-white">
                {kpisMantenimiento.correctivos || 0}
              </p>
            </div>
            <div className="bg-white p-4 dark:bg-[#141416]">
              <span className="text-xs font-medium text-stone-500 dark:text-neutral-400">Completados</span>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {kpisMantenimiento.realizados || 0}
              </p>
            </div>
            <div className="bg-white p-4 dark:bg-[#141416]">
              <span className="text-xs font-medium text-stone-500 dark:text-neutral-400">Programados</span>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-amber-700 dark:text-[#FEC926]">
                {kpisMantenimiento.programados || 0}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-5 py-3.5 dark:border-neutral-800">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-stone-500 dark:text-neutral-400" strokeWidth={1.75} aria-hidden="true" />
                <h2 className="text-sm font-semibold text-stone-950 dark:text-white">Próximos mantenimientos</h2>
              </div>
              <div className="flex items-center gap-4 text-xs">
                <button
                  type="button"
                  onClick={() => onNavigateTab?.('agenda')}
                  className="inline-flex cursor-pointer items-center gap-1 font-medium text-stone-700 hover:text-stone-950 dark:text-[#FEC926]"
                >
                  Agenda <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab?.('bitacora')}
                  className="inline-flex cursor-pointer items-center gap-1 font-medium text-stone-500 hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white"
                >
                  Bitácora mensual <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
            </div>

            {proximosMantenimientos.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-[11px] font-medium text-stone-500 dark:border-neutral-800 dark:text-neutral-400">
                      <th className="px-5 py-2.5">Fecha</th>
                      <th className="px-4 py-2.5">Equipo</th>
                      <th className="px-4 py-2.5">Responsable / Área</th>
                      <th className="px-4 py-2.5">Tipo</th>
                      <th className="px-4 py-2.5">Técnico</th>
                      <th className="px-5 py-2.5 text-right">Estado</th>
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
                        <tr key={item.id} className="hover:bg-stone-50/70 dark:hover:bg-neutral-800/30">
                          <td className="whitespace-nowrap px-5 py-3">
                            <span className="font-medium text-stone-950 dark:text-white">{fecha}</span>
                            {(item.hora_programada || item.turno) && (
                              <span className="block text-[11px] text-stone-400 dark:text-neutral-500">
                                {item.hora_programada || item.turno}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <span className="font-mono font-semibold text-stone-950 dark:text-white">
                              {item.hostname || 'Sin hostname'}
                            </span>
                            <span className="block font-mono text-[11px] text-stone-400 dark:text-neutral-500">
                              {item.serial || '—'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-medium text-stone-800 dark:text-neutral-200">
                              {item.equipo_personal_asignado || 'Resguardo'}
                            </span>
                            <span className="block text-[11px] text-stone-400 dark:text-neutral-500">
                              {item.equipo_area || '—'}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 capitalize text-stone-700 dark:text-neutral-300">
                            {item.tipo_mantenimiento || 'Preventivo'}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-stone-600 dark:text-neutral-400">
                            {item.tecnico_nombre || 'Por asignar'}
                          </td>
                          <td className="whitespace-nowrap px-5 py-3 text-right">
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
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-stone-500 dark:text-neutral-400">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" strokeWidth={1.75} aria-hidden="true" />
                <span>No hay mantenimientos pendientes agendados.</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECCIÓN 4: INSUMOS Y CONSUMOS */}
      {activeSection === 'insumos' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Alertas de stock */}
            <div className="rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416] lg:col-span-6">
              <div className="flex items-center justify-between gap-2 border-b border-stone-200 px-5 py-3.5 dark:border-neutral-800">
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-stone-500 dark:text-neutral-400" strokeWidth={1.75} aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-stone-950 dark:text-white">Reposición de insumos</h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab?.('insumos')}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-stone-700 hover:text-stone-950 dark:text-[#FEC926]"
                >
                  Abrir Insumos <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>

              {insumosResumen.alertas && insumosResumen.alertas.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-stone-200 text-[11px] font-medium text-stone-500 dark:border-neutral-800 dark:text-neutral-400">
                        <th className="px-5 py-2.5">Insumo</th>
                        <th className="px-4 py-2.5">Base</th>
                        <th className="px-5 py-2.5 text-right">Stock / Mín.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-neutral-800/80">
                      {insumosResumen.alertas.map((item) => {
                        const actual = Number(item.stock_actual) || 0;
                        const min = Number(item.stock_minimo) || 0;
                        const isOut = actual <= 0;
                        return (
                          <tr key={`${item.id}-${item.centro}`} className="hover:bg-stone-50/70 dark:hover:bg-neutral-800/30">
                            <td className="px-5 py-3">
                              <span className="font-medium text-stone-900 dark:text-white">{item.nombre}</span>
                              {item.codigo && (
                                <span className="block font-mono text-[11px] text-stone-400 dark:text-neutral-500">
                                  {item.codigo}
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 font-mono text-stone-600 dark:text-neutral-400">
                              {item.centro}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3 text-right font-mono">
                              <span className={`font-semibold ${isOut ? 'text-red-600 dark:text-red-400' : 'text-amber-700 dark:text-[#FEC926]'}`}>
                                {actual}
                              </span>
                              <span className="text-stone-400 dark:text-neutral-500">
                                {' '}/ {min} {item.unidad_medida || ''}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-stone-500 dark:text-neutral-400">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" strokeWidth={1.75} aria-hidden="true" />
                  <span>Sin alertas de stock en {selectedBase === 'ALL' ? 'ninguna base' : activeBaseLabel}.</span>
                </div>
              )}
            </div>

            {/* Consumo de materiales en mantenimientos */}
            <div className="rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416] lg:col-span-6">
              <div className="flex items-center justify-between gap-2 border-b border-stone-200 px-5 py-3.5 dark:border-neutral-800">
                <div className="flex items-center gap-2">
                  <ClipboardList className="h-4 w-4 text-stone-500 dark:text-neutral-400" strokeWidth={1.75} aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-stone-950 dark:text-white">Consumo en mantenimientos</h2>
                </div>
              </div>

              {consumoMateriales.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-stone-200 text-[11px] font-medium text-stone-500 dark:border-neutral-800 dark:text-neutral-400">
                        <th className="px-5 py-2.5">Insumo</th>
                        <th className="px-4 py-2.5">Área / Base</th>
                        <th className="px-5 py-2.5 text-right">Cantidad</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-neutral-800/80">
                      {consumoMateriales.slice(0, 10).map((row, idx) => (
                        <tr key={`${row.insumo_id}-${row.centro}-${row.area}-${idx}`} className="hover:bg-stone-50/70 dark:hover:bg-neutral-800/30">
                          <td className="px-5 py-3">
                            <span className="font-medium text-stone-900 dark:text-white">{row.insumo}</span>
                            <span className="block text-[11px] text-stone-400 dark:text-neutral-500">
                              {row.responsable}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-stone-600 dark:text-neutral-400">
                            {row.area} · <span className="font-mono">{row.centro}</span>
                          </td>
                          <td className="whitespace-nowrap px-5 py-3 text-right font-mono font-semibold text-stone-950 dark:text-white">
                            {row.cantidad} {row.unidad_medida}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="py-8 text-center text-xs text-stone-500 dark:text-neutral-400">
                  Sin consumos registrados en mantenimientos completados.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
