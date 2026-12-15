import React, { useState, useEffect } from 'react';
import {
  Monitor,
  Users,
  Wrench,
  CheckCircle2,
  Calendar,
  RefreshCw,
  ArrowRight,
  TrendingUp,
  Activity,
  Clock,
  AlertTriangle,
  FolderTree,
  Ticket,
  Star,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { DonutChart, HorizontalBarChart, TimeSeriesDotChart } from './ui/AdminCharts';
import ItzLogo from './ui/ItzLogo';
import {
  aggregateClosedByCategory,
  aggregateClosedByTechnician,
  aggregateTicketStates,
  formatDurationMinutes
} from '../utils/ticketStats';

export default function DashboardView({ token, onNavigateTab }) {
  const [data, setData] = useState(null);
  const [ticketResumen, setTicketResumen] = useState(null);
  const [allTickets, setAllTickets] = useState([]);
  const [closedTickets, setClosedTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeSlide, setActiveSlide] = useState(0);
  const [touchStartX, setTouchStartX] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const fetchDashboardStats = async () => {
    try {
      setError(null);
      const headers = { Authorization: `Bearer ${token}` };
      const [dashRes, resumenRes, ticketsRes] = await Promise.all([
        fetch('/api/dashboard/stats', { headers }),
        fetch('/api/tickets/stats/resumen', { headers }).catch(() => null),
        fetch('/api/tickets', { headers }).catch(() => null),
      ]);

      if (!dashRes.ok) {
        const errData = await dashRes.json().catch(() => ({}));
        throw new Error(errData.error || `Error ${dashRes.status}: Error al cargar métricas del dashboard`);
      }
      const json = await dashRes.json();
      setData(json);

      if (resumenRes && resumenRes.ok) {
        setTicketResumen(await resumenRes.json());
      } else {
        setTicketResumen(null);
      }

      if (ticketsRes && ticketsRes.ok) {
        const list = await ticketsRes.json();
        const safeList = Array.isArray(list) ? list : [];
        setAllTickets(safeList);
        setClosedTickets(safeList.filter((t) => t.estado === 'cerrado'));
      } else {
        setAllTickets([]);
        setClosedTickets([]);
      }
    } catch (err) {
      console.error('Error fetching dashboard stats:', err);
      setError(err.message);
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchDashboardStats();
  }, [token]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    fetchDashboardStats();
  };

  if (loading) {
    return (
      <div className="p-6 md:p-8 space-y-6 animate-pulse max-w-[1600px] mx-auto">
        <div className="h-32 bg-neutral-200 rounded-3xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 bg-neutral-200 rounded-2xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 bg-neutral-200 rounded-2xl" />
          <div className="h-72 bg-neutral-200 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 md:p-8">
        <div className="bg-red-50 border border-red-200 text-red-800 p-6 rounded-2xl text-center space-y-4 max-w-lg mx-auto">
          <AlertTriangle className="w-10 h-10 text-red-600 mx-auto" />
          <p className="font-semibold text-sm">{error}</p>
          <button
            onClick={handleRefresh}
            className="itz-btn-dark text-xs"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  const { resumen, porCategoria, porEstado, kpisMantenimiento, proximosMantenimientos, consumoMateriales } = data || {};
  const totalEquipos = resumen?.totalEquipos || 0;

  // Colores semánticos claros alineados a la jerarquía ITZ
  const equipoEstadoChartData = (porEstado || []).map((est) => {
    const norm = (est.estado_nombre || '').toLowerCase();
    let color = '#525252';
    if (norm.includes('asignado')) color = '#059669';
    else if (norm.includes('resguardo')) color = '#FEC926';
    else if (norm.includes('mantenimiento')) color = '#171717';
    else if (norm.includes('baja')) color = '#DC2626';
    return {
      key: est.estado_id,
      label: est.estado_nombre,
      value: Number(est.cantidad) || 0,
      color
    };
  });
  const totalEquiposPorEstado = equipoEstadoChartData.reduce((total, estado) => total + estado.value, 0);

  const ticketStatesData = ticketResumen ? aggregateTicketStates([], ticketResumen) : [];
  const closedByTech = aggregateClosedByTechnician(closedTickets);
  const closedByCategory = aggregateClosedByCategory(closedTickets);
  const totalTickets = Number(ticketResumen?.total) || 0;
  const totalCerrados = Number(ticketResumen?.cerrados) || 0;
  const cerradosPct = totalTickets > 0 ? Math.round((totalCerrados / totalTickets) * 100) : 0;
  const activosTickets =
    (Number(ticketResumen?.abiertos) || 0) +
    (Number(ticketResumen?.asignados) || 0) +
    (Number(ticketResumen?.en_proceso) || 0) +
    (Number(ticketResumen?.resueltos) || 0);

  const getEstadoBadge = (nombre) => {
    const norm = (nombre || '').toLowerCase();
    if (norm.includes('asignado')) return { bg: 'bg-emerald-50/70 text-emerald-950 border-emerald-200', dot: 'bg-emerald-600' };
    if (norm.includes('resguardo')) return { bg: 'bg-[#FFF9E6] text-neutral-950 border-[#FCE48D]', dot: 'bg-[#FEC926]' };
    if (norm.includes('mantenimiento')) return { bg: 'bg-neutral-100 text-neutral-950 border-neutral-300', dot: 'bg-black' };
    if (norm.includes('baja')) return { bg: 'bg-red-50/70 text-red-950 border-red-200', dot: 'bg-red-600' };
    return { bg: 'bg-neutral-50 text-neutral-800 border-neutral-200', dot: 'bg-neutral-500' };
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-7 max-w-[1600px] mx-auto">
      {/* Encabezado Ejecutivo ITZ Oil & Gas */}
      <header className="relative overflow-hidden bg-black text-white rounded-3xl border border-black shadow-itz-card">
        <div className="h-[3px] w-full bg-[#FEC926]" aria-hidden="true" />
        <div className="p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5 relative">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="bg-[#FEC926] text-black font-extrabold text-[10px] uppercase px-2.5 py-0.5 rounded-full tracking-wider">
                Control TI · ITZ
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs text-neutral-400 font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                Actualizado en tiempo real
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Panel Ejecutivo <span className="text-[#FEC926]">de Operación</span>
            </h1>
            <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
              Visión consolidada del parque informático, mesa de ayuda, insumos y cumplimiento del programa preventivo SGI.
            </p>
          </div>

          <div className="flex items-center gap-4 self-start sm:self-center">
            <ItzLogo variant="isologo-amarillo" className="hidden xl:block h-14 w-auto opacity-20" />
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="itz-btn-gold text-xs shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{isRefreshing ? 'Actualizando…' : 'Actualizar métricas'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Tarjetas de Métricas Clave (KPI Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {/* Total Equipos */}
        <div className="itz-card p-5 hover:border-black/30 transition-colors group">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-neutral-500 uppercase tracking-wider">Equipos activos</span>
            <div className="p-2.5 bg-black text-[#FEC926] rounded-xl">
              <Monitor className="w-5 h-5" aria-hidden="true" />
            </div>
          </div>
          <div className="mt-4 flex items-baseline justify-between gap-2">
            <span className="text-3xl font-extrabold text-black tabular-nums">{resumen?.totalEquipos || 0}</span>
            <button
              onClick={() => onNavigateTab && onNavigateTab('inventory')}
              className="text-xs font-bold text-black hover:text-[#8A6500] flex items-center gap-1 transition-colors"
            >
              Ver todos <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-[11px] text-neutral-500 mt-2">Activos registrados en inventario</p>
        </div>

        {/* Personal Activo */}
        <div className="itz-card p-5 hover:border-black/30 transition-colors group">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-neutral-500 uppercase tracking-wider">Personal activo</span>
            <div className="p-2.5 bg-[#FFF9E6] text-[#8A6500] border border-[#FCE48D] rounded-xl">
              <Users className="w-5 h-5" aria-hidden="true" />
            </div>
          </div>
          <div className="mt-4 flex items-baseline justify-between gap-2">
            <span className="text-3xl font-extrabold text-black tabular-nums">{resumen?.totalEmpleados || 0}</span>
            <button
              onClick={() => onNavigateTab && onNavigateTab('empleados')}
              className="text-xs font-bold text-black hover:text-[#8A6500] flex items-center gap-1 transition-colors"
            >
              Ver personal <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-[11px] text-neutral-500 mt-2">Colaboradores con registro vigente</p>
        </div>

        {/* Mantenimientos este Mes */}
        <div className="itz-card p-5 hover:border-black/30 transition-colors group">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-neutral-500 uppercase tracking-wider">Mantenimientos mes</span>
            <div className="p-2.5 bg-[#FFF9E6] text-[#8A6500] border border-[#FCE48D] rounded-xl">
              <Wrench className="w-5 h-5" aria-hidden="true" />
            </div>
          </div>
          <div className="mt-4 flex items-baseline justify-between gap-2">
            <span className="text-3xl font-extrabold text-black tabular-nums">{resumen?.mantenimientosMes || 0}</span>
            <span className="text-[11px] font-bold text-black bg-[#FFF9E6] border border-[#FCE48D] px-2.5 py-0.5 rounded-full tabular-nums">
              Total: {resumen?.totalMantenimientos || 0}
            </span>
          </div>
          <p className="text-[11px] text-neutral-500 mt-2">Servicios ejecutados en el mes actual</p>
        </div>

        {/* Eficiencia Preventiva */}
        <div className="itz-card p-5 hover:border-black/30 transition-colors group">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-neutral-500 uppercase tracking-wider">Eficiencia preventiva</span>
            <div className="p-2.5 bg-neutral-100 text-black rounded-xl">
              <TrendingUp className="w-5 h-5" aria-hidden="true" />
            </div>
          </div>
          <div className="mt-4 flex items-baseline justify-between gap-2">
            <span className="text-3xl font-extrabold text-black tabular-nums">
              {kpisMantenimiento?.cumplimientoPreventivo == null ? 'Sin datos' : `${kpisMantenimiento.cumplimientoPreventivo}%`}
            </span>
            <span className="text-[11px] font-bold text-neutral-800 bg-neutral-100 px-2.5 py-0.5 rounded-full tabular-nums">
              {kpisMantenimiento?.preventivos || 0} Prev.
            </span>
          </div>
          <p className="text-[11px] text-neutral-500 mt-2">Preventivos completados vs evaluados</p>
        </div>
      </div>

      {/* Carrusel de Estadísticas */}
      {(() => {
        const slides = [
          { id: 'inventario', label: 'Inventario y Equipos', icon: FolderTree },
          ...(ticketResumen ? [{ id: 'tickets', label: 'Mesa de Ayuda', icon: Ticket }] : []),
          { id: 'mantenimiento', label: 'Mantenimiento', icon: Wrench },
        ];
        const safeSlide = Math.min(activeSlide, slides.length - 1);
        const goPrev = () => setActiveSlide((prev) => (prev <= 0 ? slides.length - 1 : prev - 1));
        const goNext = () => setActiveSlide((prev) => (prev >= slides.length - 1 ? 0 : prev + 1));

        const handleTouchStart = (e) => setTouchStartX(e.touches[0].clientX);
        const handleTouchEnd = (e) => {
          if (touchStartX === null) return;
          const diff = touchStartX - e.changedTouches[0].clientX;
          if (Math.abs(diff) > 50) {
            if (diff > 0) goNext();
            else goPrev();
          }
          setTouchStartX(null);
        };

        return (
          <div className="space-y-4">
            {/* Barra de navegación del carrusel */}
            <div className="flex flex-wrap items-center justify-between gap-3 itz-card px-4 py-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {slides.map((slide, idx) => {
                  const Icon = slide.icon;
                  const isActive = safeSlide === idx;
                  return (
                    <button
                      key={slide.id}
                      type="button"
                      onClick={() => setActiveSlide(idx)}
                      className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                        isActive
                          ? 'bg-[#FEC926] text-black shadow-sm'
                          : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{slide.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label="Estadística anterior"
                  className="p-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 hover:border-black dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 transition active:scale-95"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label="Siguiente estadística"
                  className="p-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 hover:border-black dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 transition active:scale-95"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Pista fluida del carrusel */}
            <div
              className="overflow-hidden rounded-3xl"
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
            >
              <div
                className="flex transition-transform duration-500 ease-out items-start"
                style={{ transform: `translateX(-${safeSlide * 100}%)` }}
              >
                {/* SLIDE 1: Categorías de Equipo y Estados de Equipos */}
                <div className="w-full shrink-0">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 itz-card p-6 space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-200/80">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-black text-[#FEC926] rounded-xl">
                <FolderTree className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-bold text-black itz-title-rule">Categorías de Equipos</h2>
                <p className="text-xs text-neutral-500 mt-1">Distribución de inventario por clasificación</p>
              </div>
            </div>
            <button
              onClick={() => onNavigateTab && onNavigateTab('catalogos')}
              className="text-xs font-bold text-black hover:text-[#8A6500] flex items-center gap-1"
            >
              Catálogos <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3.5">
            {porCategoria && porCategoria.length > 0 ? (
              porCategoria.map((cat) => {
                const porcentaje = totalEquipos > 0 ? Math.round((cat.cantidad / totalEquipos) * 100) : 0;
                return (
                  <div key={cat.tipo_id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-neutral-900 font-semibold">{cat.tipo_nombre}</span>
                      <div className="space-x-2 text-right tabular-nums">
                        <span className="text-black font-bold">{cat.cantidad} unidades</span>
                        <span className="text-neutral-400">({porcentaje}%)</span>
                      </div>
                    </div>
                    <div className="w-full bg-neutral-100 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-[#FEC926] h-full rounded-full transition-all duration-500"
                        style={{ width: `${Math.max(porcentaje, 3)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="text-xs text-neutral-400 py-4 text-center">No hay datos de categorías registrados.</p>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 itz-card p-6 space-y-5">
          <div className="flex items-center gap-3 pb-3 border-b border-neutral-200/80">
            <div className="p-2 bg-[#FFF9E6] text-[#8A6500] border border-[#FCE48D] rounded-xl">
              <Activity className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-black itz-title-rule">Estado de los Equipos</h2>
              <p className="text-xs text-neutral-500 mt-1">Todos los equipos por estado, incluidas las bajas</p>
            </div>
          </div>

          <DonutChart
            data={equipoEstadoChartData}
            centerLabel="Equipos"
            centerValue={totalEquiposPorEstado}
            emptyMessage="No hay estados configurados."
            ariaLabel="Distribución de equipos por estado"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {porEstado && porEstado.length > 0 ? (
              porEstado.map((est) => {
                const badge = getEstadoBadge(est.estado_nombre);
                return (
                  <div
                    key={est.estado_id}
                    className={`p-3.5 rounded-xl border flex flex-col justify-between ${badge.bg}`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider">{est.estado_nombre}</span>
                      <span className={`w-2.5 h-2.5 rounded-full ${badge.dot}`} />
                    </div>
                    <div className="mt-2.5 flex items-baseline justify-between tabular-nums">
                      <span className="text-2xl font-extrabold">{est.cantidad}</span>
                      <span className="text-[11px] font-semibold opacity-75">
                        {totalEquiposPorEstado > 0 ? Math.round((est.cantidad / totalEquiposPorEstado) * 100) : 0}%
                      </span>
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="text-xs text-neutral-400 py-4 text-center col-span-2">No hay estados configurados.</p>
            )}
          </div>
        </div>
      </div>
                </div>

                {/* SLIDE 2: KPIs y Gráficas de Mesa de Ayuda (Tickets & Cerrados) */}
                {ticketResumen && (
                  <div className="w-full shrink-0">
                    <section className="itz-card p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-neutral-200/80">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-black text-[#FEC926] rounded-xl">
                <Ticket className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-bold text-black itz-title-rule">KPIs de Mesa de Ayuda y Tickets Cerrados</h2>
                <p className="text-xs text-neutral-500 mt-1">
                  Seguimiento de cierre de incidencias, distribución de estados y desempeño técnico
                </p>
              </div>
            </div>
            <button
              onClick={() => onNavigateTab && onNavigateTab('tickets', 'cerrados')}
              className="self-start sm:self-auto itz-btn-outline text-xs py-2"
            >
              <span>Ver tickets cerrados</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200">
              <span className="text-[11px] font-bold uppercase text-emerald-900">Cerrados</span>
              <div className="mt-1.5 flex items-baseline justify-between tabular-nums">
                <span className="text-2xl font-extrabold text-emerald-950">{totalCerrados}</span>
                <span className="text-xs font-bold text-emerald-700">{cerradosPct}%</span>
              </div>
              <p className="text-[11px] text-emerald-800/80 mt-1">De {totalTickets} tickets totales</p>
            </div>

            <div className="p-4 rounded-2xl bg-[#FFF9E6] border border-[#FCE48D]">
              <span className="text-[11px] font-bold uppercase text-neutral-900">En flujo activo</span>
              <div className="mt-1.5 flex items-baseline justify-between tabular-nums">
                <span className="text-2xl font-extrabold text-black">{activosTickets}</span>
                <span className="text-xs font-bold text-[#8A6500]">Resueltos: {ticketResumen.resueltos || 0}</span>
              </div>
              <p className="text-[11px] text-neutral-600 mt-1">Abiertos, asignados y en proceso</p>
            </div>

            <div className="p-4 rounded-2xl bg-red-50/70 border border-red-200">
              <span className="text-[11px] font-bold uppercase text-red-900">Críticos pendientes</span>
              <div className="mt-1.5 flex items-baseline justify-between tabular-nums">
                <span className="text-2xl font-extrabold text-red-950">{ticketResumen.criticos_pendientes || 0}</span>
                <span className="text-xs font-bold text-red-700">Rechazados: {ticketResumen.rechazados || 0}</span>
              </div>
              <p className="text-[11px] text-red-800/80 mt-1">Prioridad crítica sin resolver</p>
            </div>

            <div className="p-4 rounded-2xl bg-neutral-50 border border-neutral-200">
              <span className="text-[11px] font-bold uppercase text-neutral-700">Satisfacción promedio</span>
              <div className="mt-1.5 flex items-center gap-1.5 tabular-nums">
                <Star className="w-5 h-5 text-[#FEC926] fill-[#FEC926]" aria-hidden="true" />
                <span className="text-2xl font-extrabold text-black">
                  {ticketResumen.promedio_satisfaccion ? `${ticketResumen.promedio_satisfaccion} / 5` : 'Sin datos'}
                </span>
              </div>
              <p className="text-[11px] text-neutral-500 mt-1">Calificación al cierre del cliente</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <DonutChart
              title="Estado de Tickets"
              subtitle="Cerrados y flujo operativo"
              data={ticketStatesData}
              centerLabel="Tickets"
              centerValue={totalTickets}
              emptyMessage="Sin tickets registrados"
            />

            <HorizontalBarChart
              title="Cerrados por Categoría"
              subtitle="Fallas resueltas y cerradas"
              data={closedByCategory}
              barColor="#000000"
              emptyMessage="Aún no hay tickets cerrados"
            />

            <HorizontalBarChart
              title="Cerrados por Técnico"
              subtitle="Productividad y tiempo promedio"
              data={closedByTech}
              barColor="#FEC926"
              emptyMessage="Aún no hay tickets cerrados"
              renderSubtext={(item) => (
                <span>
                  Promedio: <b>{formatDurationMinutes(item.avgMinutes)}</b>
                  {item.avgRating ? ` · ★ ${item.avgRating}` : ''}
                </span>
              )}
            />
          </div>

          <TimeSeriesDotChart
            title="Comportamiento de tiempos de tickets"
            subtitle="Promedios y picos por semana o mes en Respuesta, Abiertos, Proceso y Finalizados"
            tickets={allTickets}
          />
                    </section>
                  </div>
                )}

                {/* SLIDE 3: KPIs de Mantenimiento, Consumo de Insumos y Próximos Mantenimientos */}
                <div className="w-full shrink-0 space-y-6">
                  <div className="bg-black text-white p-6 rounded-3xl shadow-itz-card border border-black space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-[#FEC926] text-black rounded-xl">
              <Wrench className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">KPIs de Mantenimiento</h2>
              <p className="text-xs text-neutral-400">Desglose de servicios preventivos y correctivos</p>
            </div>
          </div>
          <button
            onClick={() => onNavigateTab && onNavigateTab('bitacora')}
            className="itz-btn-gold text-xs py-2 self-start sm:self-auto"
          >
            Abrir Bitácora &amp; Agenda
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-white/[0.06] border border-white/10 p-4 rounded-2xl">
            <span className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider">Preventivos</span>
            <p className="text-2xl font-extrabold text-[#FEC926] mt-1.5 tabular-nums">{kpisMantenimiento?.preventivos || 0}</p>
            <p className="text-[10px] text-neutral-400 mt-1">Servicios programados</p>
          </div>

          <div className="bg-white/[0.06] border border-white/10 p-4 rounded-2xl">
            <span className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider">Correctivos</span>
            <p className="text-2xl font-extrabold text-white mt-1.5 tabular-nums">{kpisMantenimiento?.correctivos || 0}</p>
            <p className="text-[10px] text-neutral-400 mt-1">Atención de incidencias</p>
          </div>

          <div className="bg-white/[0.06] border border-white/10 p-4 rounded-2xl">
            <span className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider">Realizados</span>
            <p className="text-2xl font-extrabold text-emerald-400 mt-1.5 tabular-nums">{kpisMantenimiento?.realizados || 0}</p>
            <p className="text-[10px] text-neutral-400 mt-1">Completados con éxito</p>
          </div>

          <div className="bg-white/[0.06] border border-white/10 p-4 rounded-2xl">
            <span className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider">Pendientes</span>
            <p className="text-2xl font-extrabold text-[#FEC926] mt-1.5 tabular-nums">{kpisMantenimiento?.programados || 0}</p>
            <p className="text-[10px] text-neutral-400 mt-1">En agenda de trabajo</p>
          </div>
        </div>
      </div>

      {/* Consumo de Insumos */}
      <div className="itz-card p-6 space-y-4">
        <div>
          <h2 className="text-base font-bold text-black itz-title-rule">Consumo de insumos</h2>
          <p className="text-xs text-neutral-500 mt-2">
            Histórico de mantenimientos completados, por área, responsable y centro de stock. Cada insumo se presenta en su propia unidad.
          </p>
        </div>
        {consumoMateriales?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-neutral-600 uppercase text-[10px] font-bold tracking-wider">
                  <th className="py-2.5 px-3">Área</th>
                  <th className="py-2.5 px-3">Responsable</th>
                  <th className="py-2.5 px-3">Centro</th>
                  <th className="py-2.5 px-3">Insumo</th>
                  <th className="py-2.5 px-3 text-right">Cantidad</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {consumoMateriales.map((fila) => (
                  <tr key={`${fila.area}-${fila.responsable}-${fila.centro}-${fila.insumo_id}`} className="hover:bg-neutral-50">
                    <td className="py-2.5 px-3 font-medium text-neutral-900">{fila.area}</td>
                    <td className="py-2.5 px-3 text-neutral-700">{fila.responsable}</td>
                    <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded-md bg-neutral-100 font-semibold text-neutral-800">{fila.centro}</span></td>
                    <td className="py-2.5 px-3 font-semibold text-black">{fila.insumo}</td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap font-bold tabular-nums">
                      {Number(fila.cantidad).toLocaleString('es-MX')} {fila.unidad_medida}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-neutral-400">No hay consumos registrados.</p>
        )}
      </div>

      {/* Fila 4: Próximos Mantenimientos */}
      <div className="itz-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-neutral-200/80">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-[#FFF9E6] text-[#8A6500] border border-[#FCE48D] rounded-xl">
              <Calendar className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-black itz-title-rule">Mantenimientos Próximos</h2>
              <p className="text-xs text-neutral-500 mt-1">Próximos servicios agendados en el calendario</p>
            </div>
          </div>

          <button
            onClick={() => onNavigateTab && onNavigateTab('agenda')}
            className="text-xs font-bold text-black hover:text-[#8A6500] flex items-center gap-1 self-start sm:self-auto"
          >
            Ver agenda completa <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {proximosMantenimientos && proximosMantenimientos.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-neutral-600 uppercase text-[10px] font-bold tracking-wider">
                  <th className="py-3 px-3">Fecha / Turno</th>
                  <th className="py-3 px-3">Equipo</th>
                  <th className="py-3 px-3">Asignado a / Área</th>
                  <th className="py-3 px-3">Tipo Serv.</th>
                  <th className="py-3 px-3">Técnico</th>
                  <th className="py-3 px-3 text-right">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {proximosMantenimientos.map((item) => {
                  const fecha = item.fecha_programada
                    ? new Date(item.fecha_programada).toLocaleDateString('es-MX', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric'
                      })
                    : 'Sin Fecha';

                  return (
                    <tr key={item.id} className="hover:bg-neutral-50 transition-colors">
                      <td className="py-3 px-3 font-semibold text-black tabular-nums">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-neutral-400 shrink-0" aria-hidden="true" />
                          <span>{fecha}</span>
                        </div>
                        <span className="text-[10px] text-neutral-500 block font-normal">{item.turno || item.hora_programada}</span>
                      </td>

                      <td className="py-3 px-3">
                        <p className="font-bold text-black">{item.hostname || 'Sin Hostname'}</p>
                        <p className="text-[10px] text-neutral-500 font-mono">{item.serial || 'Sin Serial'}</p>
                      </td>

                      <td className="py-3 px-3">
                        <p className="font-medium text-neutral-900">{item.equipo_personal_asignado || 'Resguardo'}</p>
                        <p className="text-[10px] text-neutral-500">{item.equipo_area || 'Sin Área'}</p>
                      </td>

                      <td className="py-3 px-3">
                        <span className="font-semibold text-neutral-800 capitalize">
                          {item.tipo_mantenimiento || 'Preventivo'}
                        </span>
                      </td>

                      <td className="py-3 px-3">
                        <span className="text-neutral-700 font-medium">
                          {item.tecnico_nombre || 'Por asignar'}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-right">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-[#FFF9E6] text-[#8A6500] border border-[#FCE48D]">
                          <Clock className="w-3 h-3" aria-hidden="true" />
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
          <div className="text-center py-8 bg-neutral-50 rounded-xl border border-dashed border-neutral-300">
            <CheckCircle2 className="w-8 h-8 text-[#8A6500] mx-auto mb-2" aria-hidden="true" />
            <p className="text-xs font-bold text-black">No hay mantenimientos pendientes agendados</p>
            <p className="text-[11px] text-neutral-500 mt-0.5">Todos los mantenimientos programados se encuentran al día.</p>
          </div>
        )}
      </div>
                </div>
              </div>
            </div>

            {/* Indicadores inferiores (puntos) */}
            <div className="flex items-center justify-center gap-2 pt-1">
              {slides.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => setActiveSlide(idx)}
                  aria-label={`Ir a ${slide.label}`}
                  className={`h-2 rounded-full transition-all ${
                    safeSlide === idx
                      ? 'w-8 bg-[#FEC926]'
                      : 'w-2 bg-neutral-300 dark:bg-neutral-700 hover:bg-neutral-400 dark:hover:bg-neutral-600'
                  }`}
                />
              ))}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
