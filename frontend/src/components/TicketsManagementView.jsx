import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Clock, Eye, LogOut, RefreshCw, Star, Ticket } from 'lucide-react';
import { businessMinutes, stateStart } from '../utils/businessTime';
import { ticketBoardLabel, ticketBoardState } from '../utils/ticketBoard';
import {
  CLOSED_TICKETS_PAGE_SIZE,
  aggregateClosedByCategory,
  aggregateClosedByRating,
  aggregateClosedByTechnician,
  aggregateTicketStates,
  computeTicketIndividualStats,
  formatDateTime,
  formatDurationMinutes,
  paginateItems,
} from '../utils/ticketStats';
import { DonutChart, HorizontalBarChart, TimeSeriesDotChart } from './ui/AdminCharts';
import ClosedTicketStatsModal from './ClosedTicketStatsModal';
import Pagination from './Pagination';
import Modal from './ui/Modal';
import TicketChat from './pwa/TicketChat';

const COLUMNS = [
  { key: 'nuevo', title: 'Nuevos', classes: 'bg-[#FFF9E6]/60 border-[#FCE48D]', header: 'bg-[#FEC926] text-black', badge: 'bg-black text-[#FEC926]', accent: 'text-[#8A6500] bg-[#FFF9E6] border border-[#FCE48D]' },
  { key: 'asignado', title: 'Asignados', classes: 'bg-neutral-50 border-[#E5E5E2]', header: 'bg-neutral-900 text-white', badge: 'bg-white/15 text-white', accent: 'text-black bg-neutral-100 border border-neutral-200' },
  { key: 'en_proceso', title: 'En progreso', classes: 'bg-emerald-50/40 border-emerald-200/80', header: 'bg-black text-[#FEC926]', badge: 'bg-[#FEC926] text-black', accent: 'text-emerald-800 bg-emerald-50 border border-emerald-200' },
];
const minutes = (from, to = new Date()) => businessMinutes(from, to) ?? 0;
const duration = (value) => (value >= 60 ? `${Math.floor(value / 60)} h ${value % 60} min` : `${value} min`);

function TicketCard({ ticket, accent = 'text-slate-700 bg-slate-50', elapsed, onSelect }) {
  const isTerminal = ['resuelto', 'cerrado'].includes(ticket.estado);
  return (
    <article className="bg-white rounded-xl border border-[#E5E5E2] hover:border-black/30 p-3.5 shadow-sm transition-all space-y-2">
      <div className="flex justify-between gap-2 items-center">
        <b className="font-mono text-xs text-black bg-[#FFF9E6] border border-[#FCE48D] px-2 py-0.5 rounded-md">{ticket.folio}</b>
        <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full ${
          ticket.prioridad === 'critica' || ticket.prioridad === 'alta'
            ? 'bg-red-50 text-red-700 border border-red-200'
            : 'bg-neutral-100 text-neutral-600'
        }`}>{ticket.prioridad}</span>
      </div>
      <p className="font-bold text-xs text-black">{ticket.categoria_falla}</p>
      <p className="text-[11px] text-neutral-500">
        {ticket.solicitante_nombre} · {ticket.area_solicitante || 'General'}
      </p>
      {ticket.area_afectada && <p className="text-[11px] font-semibold text-[#8A6500]">Área con falla: {ticket.area_afectada}</p>}
      {ticket.tecnico_nombre && <p className="text-[11px] text-neutral-700"><b>Técnico:</b> {ticket.tecnico_nombre}</p>}
      {elapsed && (
        <div className={`flex justify-between text-[11px] font-bold rounded-lg px-2.5 py-1.5 tabular-nums ${accent}`}>
          <span className="flex gap-1 items-center">
            <Clock className="w-3 h-3" />
            Tiempo laboral
          </span>
          <span>{elapsed}</span>
        </div>
      )}
      <button
        type="button"
        onClick={() => onSelect(ticket)}
        className="w-full text-[11px] font-bold text-neutral-700 hover:text-black hover:bg-[#F6F6F4] flex justify-center items-center gap-1.5 rounded-lg py-1.5 border border-transparent hover:border-[#E5E5E2] transition-colors focus-visible:ring-2 focus-visible:ring-[#FEC926] outline-none"
      >
        <Eye className="w-3.5 h-3.5" />
        {isTerminal ? 'Ver detalle y KPI' : 'Ver detalle'}
      </button>
    </article>
  );
}

export default function TicketsManagementView({ token, onLogout, currentUser, initialTab = 'activos' }) {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [tab, setTab] = useState(() => initialTab === 'cerrados' ? 'cerrados' : 'activos');
  const [now, setNow] = useState(new Date());
  const [closedPage, setClosedPage] = useState(1);
  const [hoveredClosedTicket, setHoveredClosedTicket] = useState(null);
  const [pinnedClosedTicket, setPinnedClosedTicket] = useState(null);
  const [period, setPeriod] = useState('todos');
  const [referenceDate, setReferenceDate] = useState(() => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; });
  const [baseFilter, setBaseFilter] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [technicians, setTechnicians] = useState([]);
  const [reassignId, setReassignId] = useState('');
  const [actionError, setActionError] = useState('');
  const closePreviewTimerRef = useRef(null);

  const load = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/tickets', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) setTickets(await response.json());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    fetch('/api/usuarios/tecnicos', { headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.ok ? res.json() : [])
      .then(data => setTechnicians(Array.isArray(data) ? data : []))
      .catch(() => setTechnicians([]));
  }, [token]);

  const filteredTickets = useMemo(() => tickets.filter(ticket => {
    if (baseFilter && String(ticket.base_id || '') !== baseFilter) return false;
    if (companyFilter && ticket.empresa !== companyFilter) return false;
    if (period === 'todos') return true;
    const rawDate = ticket.fecha_resolucion || ticket.created_at;
    if (!rawDate || !referenceDate) return false;
    const date = new Date(rawDate);
    const start = new Date(`${referenceDate}T00:00:00`);
    if (Number.isNaN(date.getTime()) || Number.isNaN(start.getTime())) return false;
    const end = new Date(start);
    if (period === 'semana') { start.setDate(start.getDate() - ((start.getDay() + 6) % 7)); end.setTime(start.getTime()); end.setDate(end.getDate() + 7); }
    if (period === 'mes') { start.setDate(1); end.setTime(start.getTime()); end.setMonth(end.getMonth() + 1); }
    if (period === 'anio') { start.setMonth(0, 1); end.setTime(start.getTime()); end.setFullYear(end.getFullYear() + 1); }
    return date >= start && date < end;
  }), [tickets, baseFilter, companyFilter, period, referenceDate]);

  const reassign = async () => {
    if (!reassignId) return;
    setActionError('');
    try {
      const response = await fetch(`/api/tickets/${selected.id}/reasignar`, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ tecnico_id: Number(reassignId) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No se pudo reasignar el ticket');
      setSelected(null); setReassignId(''); await load();
    } catch (err) { setActionError(err.message); }
  };

  // Teams puede pausar intervalos largos en pestañas embebidas. Un pulso corto
  // mantiene el contador visible actualizado también dentro del iframe.
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 10000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => () => {
    if (closePreviewTimerRef.current) {
      window.clearTimeout(closePreviewTimerRef.current);
    }
  }, []);

  const closed = useMemo(
    () => filteredTickets.filter((ticket) => ticketBoardState(ticket.estado) === 'cerrado'),
    [filteredTickets]
  );

  const closedPagination = useMemo(
    () => paginateItems(closed, closedPage, CLOSED_TICKETS_PAGE_SIZE),
    [closed, closedPage]
  );

  useEffect(() => {
    if (closedPagination.currentPage !== closedPage) {
      setClosedPage(closedPagination.currentPage);
    }
  }, [closedPagination.currentPage, closedPage]);

  const kpi = useMemo(() => {
    const valued = closed.filter((ticket) => Number(ticket.calificacion_servicio) > 0);
    const opened = closed.filter((ticket) => ticket.fecha_abierto);
    const started = closed.filter((ticket) => ticket.fecha_inicio_atencion);
    const resolved = closed.filter((ticket) => ticket.fecha_resolucion);
    const average = (values) =>
      values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0;
    const response = average(opened.map((ticket) => minutes(ticket.created_at, ticket.fecha_abierto)));
    const analysis = average(
      started.map((ticket) => minutes(ticket.fecha_abierto || ticket.created_at, ticket.fecha_inicio_atencion))
    );
    const execution = average(
      resolved.map((ticket) =>
        minutes(ticket.fecha_inicio_atencion || ticket.fecha_abierto || ticket.created_at, ticket.fecha_resolucion)
      )
    );
    return {
      total: closed.length,
      rating: valued.length
        ? (valued.reduce((sum, ticket) => sum + Number(ticket.calificacion_servicio), 0) / valued.length).toFixed(1)
        : '—',
      response,
      analysis,
      execution,
      accumulated: response + analysis + execution,
    };
  }, [closed]);

  const stateDistribution = useMemo(() => aggregateTicketStates(
    filteredTickets.map((ticket) => ({ ...ticket, estado: ticketBoardState(ticket.estado) }))
  ).filter((state) => !['abierto', 'resuelto'].includes(state.key)), [filteredTickets]);
  const closedByTech = useMemo(() => aggregateClosedByTechnician(closed), [closed]);
  const closedByCategory = useMemo(() => aggregateClosedByCategory(closed), [closed]);
  const closedByRating = useMemo(() => aggregateClosedByRating(closed), [closed]);

  const cancelPreviewClose = () => {
    if (closePreviewTimerRef.current) {
      window.clearTimeout(closePreviewTimerRef.current);
      closePreviewTimerRef.current = null;
    }
  };

  const openHoverPreview = (ticket) => {
    if (pinnedClosedTicket) return;
    cancelPreviewClose();
    setHoveredClosedTicket(ticket);
  };

  const scheduleHoverClose = () => {
    cancelPreviewClose();
    closePreviewTimerRef.current = window.setTimeout(() => {
      setHoveredClosedTicket(null);
    }, 180);
  };

  const handlePinClosedTicket = (ticket) => {
    cancelPreviewClose();
    setHoveredClosedTicket(null);
    setPinnedClosedTicket(ticket);
  };

  const handleCloseStatsModal = () => {
    cancelPreviewClose();
    setPinnedClosedTicket(null);
    setHoveredClosedTicket(null);
  };

  const timeInState = (ticket) => {
    if (['resuelto', 'cerrado'].includes(ticket.estado)) return null;
    const elapsed = businessMinutes(stateStart(ticket), now);
    return elapsed === null ? 'Sin fecha registrada' : duration(elapsed);
  };

  const ticketKpi = (ticket) => {
    const measured = (from, to) => (from && to ? minutes(from, to) : 0);
    const response = measured(ticket.created_at, ticket.fecha_abierto);
    const analysis = measured(ticket.fecha_abierto || ticket.created_at, ticket.fecha_inicio_atencion);
    const execution = measured(
      ticket.fecha_inicio_atencion || ticket.fecha_abierto || ticket.created_at,
      ticket.fecha_resolucion
    );
    return { response, analysis, execution, total: response + analysis + execution };
  };

  const activeStatsTicket = pinnedClosedTicket || hoveredClosedTicket;

  return (
    <div className="p-6 max-w-[1500px] mx-auto space-y-5">
      <header className="itz-card p-5 flex flex-wrap justify-between gap-4 items-center">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-black text-[#FEC926] flex items-center justify-center shrink-0">
            <Ticket className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-black tracking-tight itz-title-rule">
              Mesa de Ayuda
            </h1>
            <p className="text-xs text-neutral-500 mt-1.5">Supervisión del flujo y resultados de atención TI.</p>
          </div>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={load}
            className="itz-btn-outline !py-2 !px-3.5 !text-xs"
          >
            <RefreshCw className="w-4 h-4" />
            Actualizar
          </button>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex gap-2 items-center px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-bold transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Salir
            </button>
          )}
        </div>
      </header>

      <div className="itz-card p-1.5 flex gap-2">
        <button
          type="button"
          onClick={() => setTab('activos')}
          className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-colors ${
            tab === 'activos' ? 'bg-black text-[#FEC926] shadow-sm' : 'text-neutral-600 hover:bg-neutral-100 hover:text-black'
          }`}
        >
          Tickets activos
        </button>
        <button
          type="button"
          onClick={() => setTab('cerrados')}
          className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-colors ${
            tab === 'cerrados' ? 'bg-black text-[#FEC926] shadow-sm' : 'text-neutral-600 hover:bg-neutral-100 hover:text-black'
          }`}
        >
          Cerrados y estadísticas ({closed.length})
        </button>
      </div>

      {loading ? (
        <div className="text-center p-12 text-sm text-slate-400">Cargando tickets…</div>
      ) : tab === 'activos' ? (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {COLUMNS.map((column) => {
            const items = tickets.filter((ticket) => ticketBoardState(ticket.estado) === column.key);
            return (
              <section key={column.key} className={`rounded-2xl border overflow-hidden ${column.classes}`}>
                <div className={`px-4 py-3 flex justify-between items-center ${column.header}`}>
                  <h2 className="font-extrabold text-sm tracking-tight">{column.title}</h2>
                  <span className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full tabular-nums ${column.badge}`}>{items.length}</span>
                </div>
                <div className="p-3 space-y-3 min-h-40">
                  {items.length ? (
                    items.map((ticket) => (
                      <TicketCard
                        key={ticket.id}
                        ticket={ticket}
                        accent={column.accent}
                        elapsed={timeInState(ticket)}
                        onSelect={(ticket) => { setReassignId(''); setActionError(''); setSelected(ticket); }}
                      />
                    ))
                  ) : (
                    <p className="text-xs text-slate-400 text-center pt-6">Sin tickets.</p>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid gap-3 rounded-2xl border bg-white p-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <label className="font-bold">Periodo<select value={period} onChange={e => { setPeriod(e.target.value); setClosedPage(1); }} className="mt-1 w-full rounded-xl border p-2"><option value="todos">Todos</option><option value="semana">Semana</option><option value="mes">Mes</option><option value="anio">Año</option></select></label>
            <label className="font-bold">Fecha de referencia<input type="date" value={referenceDate} onChange={e => { setReferenceDate(e.target.value); setClosedPage(1); }} className="mt-1 w-full rounded-xl border p-2" /></label>
            <label className="font-bold">Base<select value={baseFilter} onChange={e => { setBaseFilter(e.target.value); setClosedPage(1); }} className="mt-1 w-full rounded-xl border p-2"><option value="">Todas</option>{[...new Map(tickets.filter(t => t.base_id).map(t => [String(t.base_id), t.base_nombre || `Base ${t.base_id}`])).entries()].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
            <label className="font-bold">Empresa<select value={companyFilter} onChange={e => { setCompanyFilter(e.target.value); setClosedPage(1); }} className="mt-1 w-full rounded-xl border p-2"><option value="">Todas</option>{[...new Set(tickets.map(t => t.empresa).filter(Boolean))].sort().map(name => <option key={name} value={name}>{name}</option>)}</select></label>
          </div>
          {/* KPI Summary Cards */}
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
            <Metric label="Tickets cerrados" value={kpi.total} totalReference={filteredTickets.length || 1} />
            <Metric label="Nuevo · tiempo de respuesta" value={duration(kpi.response)} />
            <Metric label="Asignado · análisis" value={duration(kpi.analysis)} />
            <Metric label="En progreso · ejecución" value={duration(kpi.execution)} />
            <Metric label="Total acumulado medido" value={duration(kpi.accumulated)} />
            <Metric
              label="Calificación promedio"
              value={kpi.rating === '—' ? 'Sin evaluaciones' : `${kpi.rating} / 5`}
              highlight
            />
          </div>

          {/* Admin KPI & Cerrados Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <DonutChart
              title="Distribución general por estado de ticket"
              subtitle="Comparativa de tickets cerrados frente al resto de etapas"
              data={stateDistribution}
              centerLabel="Tickets"
              centerValue={filteredTickets.length}
              emptyMessage="No hay tickets registrados todavía."
            />

            <HorizontalBarChart
              title="Tickets cerrados por técnico"
              subtitle="Volumen de cierres, tiempo laboral promedio y satisfacción"
              data={closedByTech}
              barColor="#000000"
              emptyMessage="Aún no hay tickets cerrados asignados a técnicos."
              renderSubtext={(item) => (
                <span>
                  Promedio: <b>{formatDurationMinutes(item.avgMinutes)}</b>
                  {item.avgRating ? ` · Calificación: ${item.avgRating} / 5` : ''}
                </span>
              )}
            />

            <HorizontalBarChart
              title="Tickets cerrados por categoría de falla"
              subtitle="Incidencias resueltas y confirmadas por tipo"
              data={closedByCategory}
              barColor="#FEC926"
              emptyMessage="Aún no hay categorías registradas en tickets cerrados."
            />

            <HorizontalBarChart
              title="Calificaciones de tickets cerrados"
              subtitle="Evaluación otorgada por los solicitantes al cierre"
              data={closedByRating}
              emptyMessage="Aún no hay evaluaciones de clientes."
            />
          </div>

          <TimeSeriesDotChart
            title="Comportamiento de tiempos de tickets"
            subtitle="Promedios y picos por semana o mes en Respuesta, Asignados, Proceso y Finalizados"
            tickets={filteredTickets}
          />

          {/* Paginated Closed Tickets (10 per page) + Hover/Focus Individual Stats */}
          <section className="itz-card overflow-hidden">
            <div className="p-4 border-b border-[#E5E5E2] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-extrabold text-sm text-black flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Tickets Cerrados
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Pasa el cursor o enfoca una fila para ver sus estadísticas individuales; haz clic para fijar el detalle.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold tabular-nums">
                  {closed.length} {closed.length === 1 ? 'cerrado' : 'cerrados'}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-neutral-100 text-neutral-700 font-semibold tabular-nums">
                  Página {closedPagination.currentPage} de {closedPagination.totalPages} ({CLOSED_TICKETS_PAGE_SIZE} por página)
                </span>
              </div>
            </div>

            {closedPagination.items.length ? (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-bold text-slate-500">
                        <th className="py-3 px-4">Folio</th>
                        <th className="py-3 px-4">Categoría / Prioridad</th>
                        <th className="py-3 px-4">Solicitante</th>
                        <th className="py-3 px-4">Técnico</th>
                        <th className="py-3 px-4">Tiempo laboral</th>
                        <th className="py-3 px-4">Calificación</th>
                        <th className="py-3 px-4 text-right">Cierre</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {closedPagination.items.map((ticket) => {
                        const rowStats = computeTicketIndividualStats(ticket);
                        const isHighlighted = activeStatsTicket?.id === ticket.id;

                        return (
                          <tr
                            key={ticket.id}
                            tabIndex={0}
                            onMouseEnter={() => openHoverPreview(ticket)}
                            onMouseLeave={scheduleHoverClose}
                            onFocus={() => openHoverPreview(ticket)}
                            onBlur={(e) => {
                              if (!pinnedClosedTicket && !e.currentTarget.contains(e.relatedTarget)) {
                                scheduleHoverClose();
                              }
                            }}
                            onClick={() => handlePinClosedTicket(ticket)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handlePinClosedTicket(ticket);
                              }
                            }}
                            className={`cursor-pointer transition outline-none focus-visible:bg-amber-50/80 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FEC926] ${
                              isHighlighted ? 'bg-amber-50/60' : 'hover:bg-slate-50/90'
                            }`}
                          >
                            <td className="py-3 px-4 font-mono font-bold text-amber-800 whitespace-nowrap">
                              {ticket.folio}
                            </td>
                            <td className="py-3 px-4">
                              <p className="font-bold text-slate-800">{ticket.categoria_falla || 'General'}</p>
                              <span className="text-[10px] uppercase font-semibold text-slate-400">
                                {ticket.prioridad || 'media'}
                              </span>
                            </td>
                            <td className="py-3 px-4">
                              <p className="font-semibold text-slate-800">{ticket.solicitante_nombre || '—'}</p>
                              <p className="text-[11px] text-slate-400">{ticket.area_solicitante || 'General'}</p>
                            </td>
                            <td className="py-3 px-4 text-slate-700 font-medium">
                              {ticket.tecnico_nombre || 'Sin asignar'}
                            </td>
                            <td className="py-3 px-4 font-bold text-slate-800 whitespace-nowrap">
                              {formatDurationMinutes(rowStats.totalBusinessMinutes)}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              {Number(ticket.calificacion_servicio) > 0 ? (
                                <span className="inline-flex items-center gap-1 font-bold text-amber-700">
                                  <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                                  {ticket.calificacion_servicio} / 5
                                </span>
                              ) : (
                                <span className="text-slate-400">Sin evaluar</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right text-slate-500 whitespace-nowrap">
                              {formatDateTime(rowStats.closedAt)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <Pagination
                  currentPage={closedPagination.currentPage}
                  totalPages={closedPagination.totalPages}
                  totalItems={closedPagination.totalItems}
                  pageSize={CLOSED_TICKETS_PAGE_SIZE}
                  onPageChange={setClosedPage}
                />
              </>
            ) : (
              <p className="p-10 text-center text-sm text-slate-400">Aún no hay tickets cerrados.</p>
            )}
          </section>
        </div>
      )}

      {/* Hover/Focus & Pinned Closed Ticket Individual Stats Modal */}
      <ClosedTicketStatsModal
        ticket={activeStatsTicket}
        isPinned={Boolean(pinnedClosedTicket)}
        onPin={() => pinnedClosedTicket == null && hoveredClosedTicket && handlePinClosedTicket(hoveredClosedTicket)}
        onClose={handleCloseStatsModal}
        onCancelClose={cancelPreviewClose}
        onScheduleClose={scheduleHoverClose}
      />

      {/* Active Ticket Detail Modal */}
      {selected && (
        <Modal
          isOpen={Boolean(selected)}
          onClose={() => setSelected(null)}
          titleId="ticket-detail-title"
          overlayClassName="fixed inset-0 z-50 bg-black/50 p-4 flex items-center justify-center animate-fade-in"
          className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white rounded-3xl p-6 space-y-4 shadow-2xl"
        >
          <div className="flex justify-between">
            <div>
              <h2 id="ticket-detail-title" className="font-black">
                {selected.folio}
              </h2>
              <p className="text-xs text-slate-500">{ticketBoardLabel(selected.estado)}</p>
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              aria-label="Cerrar"
              className="text-slate-400 hover:text-slate-700 p-1 rounded-lg focus-visible:ring-2 focus-visible:ring-[#FEC926] outline-none"
            >
              ✕
            </button>
          </div>
          <div className="text-xs space-y-3">
            <p>
              <b>Solicitante:</b> {selected.solicitante_nombre} · {selected.area_solicitante || 'General'}
            </p>
            {selected.area_afectada && <p><b>Área donde ocurre la falla:</b> {selected.area_afectada}</p>}
            <p>
              <b>Solicitud:</b> {selected.categoria_falla}
            </p>
            <p className="bg-slate-50 rounded-xl p-3">{selected.descripcion_problema}</p>
            <p>
              <b>Técnico:</b> {selected.tecnico_nombre || 'Aún no tomado'}
            </p>
            {(currentUser?.role === 'admin' && ['abierto', 'asignado', 'en_proceso'].includes(selected.estado)) && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2"><label className="block font-bold">Reasignar técnico<select value={reassignId} onChange={e => setReassignId(e.target.value)} className="mt-1 block w-full rounded-lg border bg-white p-2"><option value="">Selecciona un técnico</option>{technicians.map(t => <option key={t.id} value={t.id}>{t.nombre}</option>)}</select></label>{actionError && <p role="alert" className="text-red-700">{actionError}</p>}<button type="button" disabled={!reassignId} onClick={reassign} className="rounded-lg bg-black px-3 py-2 font-bold text-amber-400 disabled:opacity-50">Reasignar</button></div>}
            <p>
              <b>Calificación:</b> {selected.calificacion_servicio || 'Sin calificación'}
              {selected.comentarios_cierre ? ` · ${selected.comentarios_cierre}` : ''}
            </p>
            {['resuelto', 'cerrado'].includes(selected.estado) && (
              <div className="rounded-xl border border-amber-100 bg-amber-50 p-3">
                <p className="font-black text-amber-950 mb-2">KPI individuales de atención</p>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <p className="bg-white rounded-lg p-2">
                    <b>Respuesta</b>
                    <br />
                    {duration(ticketKpi(selected).response)}
                  </p>
                  <p className="bg-white rounded-lg p-2">
                    <b>Análisis</b>
                    <br />
                    {duration(ticketKpi(selected).analysis)}
                  </p>
                  <p className="bg-white rounded-lg p-2">
                    <b>Ejecución</b>
                    <br />
                    {duration(ticketKpi(selected).execution)}
                  </p>
                  <p className="bg-black text-[#FEC926] rounded-lg p-2">
                    <b>Total</b>
                    <br />
                    {duration(ticketKpi(selected).total)}
                  </p>
                </div>
              </div>
            )}
            {selected.diagnostico_tecnico && (
              <p className="bg-amber-50 rounded-xl p-3">
                <b>Diagnóstico:</b> {selected.diagnostico_tecnico}
                <br />
                <b>Solución:</b> {selected.solucion_tecnico}
              </p>
            )}
          </div>
          <TicketChat ticketId={selected.id} folio={selected.folio} token={token} />
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="w-full py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-bold focus-visible:ring-2 focus-visible:ring-[#FEC926] outline-none"
          >
            Cerrar
          </button>
        </Modal>
      )}
    </div>
  );
}

function Metric({ label, value, highlight, totalReference }) {
  const numeric = Number.parseFloat(String(value));
  const width = Number.isFinite(numeric)
    ? Math.min(
        100,
        highlight
          ? (numeric / 5) * 100
          : totalReference
            ? Math.round((numeric / totalReference) * 100)
            : numeric
      )
    : 0;
  return (
    <div className={`p-4 rounded-2xl border ${highlight ? 'bg-[#FFF9E6] border-[#FCE48D]' : 'bg-white border-[#E5E5E2]'}`}>
      <span className="block text-[10px] uppercase tracking-wider font-bold text-neutral-500">{label}</span>
      <span className="block text-lg font-extrabold mt-1 text-black tabular-nums">{value}</span>
      <div className="mt-3 h-2 rounded-full bg-neutral-100 overflow-hidden" aria-label={`${label}: ${value}`}>
        <div className={`h-full rounded-full ${highlight ? 'bg-[#FEC926]' : 'bg-black'}`} style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}
