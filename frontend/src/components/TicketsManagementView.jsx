import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, CheckCircle, Clock, Eye, LogOut, RefreshCw, Ticket } from 'lucide-react';
import { businessMinutes, stateStart } from '../utils/businessTime';
import Modal from './ui/Modal';

const COLUMNS = [
  { key: 'nuevo', title: 'Nuevos', classes: 'bg-amber-50 border-amber-200', header: 'bg-amber-100 text-amber-900', accent: 'text-amber-800 bg-amber-50' },
  { key: 'abierto', title: 'Abiertos', classes: 'bg-blue-50 border-blue-200', header: 'bg-blue-100 text-blue-900', accent: 'text-blue-800 bg-blue-50' },
  { key: 'asignado', title: 'Asignados', classes: 'bg-cyan-50 border-cyan-200', header: 'bg-cyan-100 text-cyan-900', accent: 'text-cyan-800 bg-cyan-50' },
  { key: 'en_proceso', title: 'En progreso', classes: 'bg-indigo-50 border-indigo-200', header: 'bg-indigo-100 text-indigo-900', accent: 'text-indigo-800 bg-indigo-50' },
  { key: 'resuelto', title: 'Resueltos', classes: 'bg-emerald-50 border-emerald-200', header: 'bg-emerald-100 text-emerald-900', accent: 'text-emerald-800 bg-emerald-50' }
];
const minutes = (from, to = new Date()) => businessMinutes(from, to) ?? 0;
const duration = (value) => value >= 60 ? `${Math.floor(value / 60)} h ${value % 60} min` : `${value} min`;

function TicketCard({ ticket, accent = 'text-slate-700 bg-slate-50', elapsed, onSelect }) {
  const isTerminal = ['resuelto', 'cerrado'].includes(ticket.estado);
  return (
    <article className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm space-y-2">
      <div className="flex justify-between gap-2">
        <b className="font-mono text-xs text-blue-700">{ticket.folio}</b>
        <span className="text-[10px] uppercase font-bold text-slate-500">{ticket.prioridad}</span>
      </div>
      <p className="font-bold text-xs text-slate-800">{ticket.categoria_falla}</p>
      <p className="text-[11px] text-slate-500">{ticket.solicitante_nombre} · {ticket.area_solicitante || 'General'}</p>
      {elapsed && (
        <div className={`flex justify-between text-[11px] font-bold rounded-lg px-2 py-1.5 ${accent}`}>
          <span className="flex gap-1 items-center"><Clock className="w-3 h-3" />Tiempo laboral</span>
          <span>{elapsed}</span>
        </div>
      )}
      <button
        onClick={() => onSelect(ticket)}
        className="w-full text-[11px] font-bold text-slate-600 hover:text-blue-700 flex justify-center gap-1 rounded-lg py-1 focus-visible:ring-2 focus-visible:ring-blue-500 outline-none"
      >
        <Eye className="w-3.5 h-3.5" />
        {isTerminal ? 'Ver detalle y KPI' : 'Ver detalle'}
      </button>
    </article>
  );
}

export default function TicketsManagementView({ token, onLogout }) {
  const [tickets, setTickets] = useState([]); const [loading, setLoading] = useState(true); const [selected, setSelected] = useState(null); const [tab, setTab] = useState('activos'); const [now, setNow] = useState(new Date());
  const load = async () => { setLoading(true); try { const response = await fetch('/api/tickets', { headers: { Authorization: `Bearer ${token}` } }); if (response.ok) setTickets(await response.json()); } finally { setLoading(false); } };
  useEffect(() => { load(); }, [token]);
  // Teams puede pausar intervalos largos en pestañas embebidas. Un pulso corto
  // mantiene el contador visible actualizado también dentro del iframe.
  useEffect(() => { const id = window.setInterval(() => setNow(new Date()), 10000); return () => window.clearInterval(id); }, []);
  const closed = tickets.filter((ticket) => ticket.estado === 'cerrado');
  const kpi = useMemo(() => {
    const valued = closed.filter((ticket) => Number(ticket.calificacion_servicio) > 0);
    const opened = closed.filter((ticket) => ticket.fecha_abierto);
    const started = closed.filter((ticket) => ticket.fecha_inicio_atencion);
    const resolved = closed.filter((ticket) => ticket.fecha_resolucion);
    const average = (values) => values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0;
    const response = average(opened.map((ticket) => minutes(ticket.created_at, ticket.fecha_abierto)));
    const analysis = average(started.map((ticket) => minutes(ticket.fecha_abierto || ticket.created_at, ticket.fecha_inicio_atencion)));
    const execution = average(resolved.map((ticket) => minutes(ticket.fecha_inicio_atencion || ticket.fecha_abierto || ticket.created_at, ticket.fecha_resolucion)));
    return { total: closed.length, rating: valued.length ? (valued.reduce((sum, ticket) => sum + Number(ticket.calificacion_servicio), 0) / valued.length).toFixed(1) : '—', response, analysis, execution, accumulated: response + analysis + execution };
  }, [closed]);
  const timeInState = (ticket) => {
    if (['resuelto', 'cerrado'].includes(ticket.estado)) return null;
    const elapsed = businessMinutes(stateStart(ticket), now);
    return elapsed === null ? 'Sin fecha registrada' : duration(elapsed);
  };
  const ticketKpi = (ticket) => {
    // Cada fase sólo se contabiliza si tiene su marca de fin; así un dato
    // histórico incompleto nunca vuelve a contar contra la hora actual.
    const measured = (from, to) => from && to ? minutes(from, to) : 0;
    const response = measured(ticket.created_at, ticket.fecha_abierto);
    const analysis = measured(ticket.fecha_abierto || ticket.created_at, ticket.fecha_inicio_atencion);
    const execution = measured(ticket.fecha_inicio_atencion || ticket.fecha_abierto || ticket.created_at, ticket.fecha_resolucion);
    return { response, analysis, execution, total: response + analysis + execution };
  };
  return <div className="p-6 max-w-[1500px] mx-auto space-y-5"><header className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap justify-between gap-4 items-center"><div><h1 className="text-xl font-black text-slate-900 flex gap-2 items-center"><Ticket className="text-blue-600" /> Mesa de Ayuda</h1><p className="text-xs text-slate-500 mt-1">Supervisión del flujo y resultados de atención.</p></div><div className="flex gap-2"><button onClick={load} className="inline-flex gap-2 items-center px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold"><RefreshCw className="w-4 h-4" />Actualizar</button>{onLogout && <button onClick={onLogout} className="inline-flex gap-2 items-center px-3 py-2 rounded-xl bg-slate-100 hover:bg-red-50 text-red-700 text-xs font-bold"><LogOut className="w-4 h-4" />Salir</button>}</div></header><div className="bg-white border border-slate-200 rounded-2xl p-2 flex gap-2"><button onClick={() => setTab('activos')} className={`flex-1 py-2 rounded-xl text-xs font-bold ${tab === 'activos' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>Tickets activos</button><button onClick={() => setTab('cerrados')} className={`flex-1 py-2 rounded-xl text-xs font-bold ${tab === 'cerrados' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>Cerrados y estadísticas</button></div>
    {loading ? <div className="text-center p-12 text-sm text-slate-400">Cargando tickets…</div> : tab === 'activos' ? <div className="grid md:grid-cols-2 xl:grid-cols-5 gap-4">{COLUMNS.map((column) => { const items = tickets.filter((ticket) => ticket.estado === column.key); return <section key={column.key} className={`rounded-2xl border overflow-hidden ${column.classes}`}><div className={`px-4 py-3 flex justify-between ${column.header}`}><h2 className="font-black text-sm">{column.title}</h2><span className="text-xs font-bold px-2 py-0.5 rounded-full bg-white/70">{items.length}</span></div><div className="p-3 space-y-3 min-h-40">{items.length ? items.map((ticket) => <TicketCard key={ticket.id} ticket={ticket} accent={column.accent} elapsed={timeInState(ticket)} onSelect={setSelected} />) : <p className="text-xs text-slate-400 text-center pt-6">Sin tickets.</p>}</div></section>; })}</div> : <div className="space-y-5"><div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3"><Metric label="Tickets cerrados" value={kpi.total} /><Metric label="Nuevo · tiempo de respuesta" value={duration(kpi.response)} /><Metric label="Abierto · análisis" value={duration(kpi.analysis)} /><Metric label="En progreso · ejecución" value={duration(kpi.execution)} /><Metric label="Total acumulado medido" value={duration(kpi.accumulated)} /><Metric label="Calificación promedio" value={kpi.rating === '—' ? 'Sin evaluaciones' : `${kpi.rating} / 5`} highlight /></div><section className="bg-white rounded-2xl border border-slate-200 overflow-hidden"><div className="p-4 border-b"><h2 className="font-black text-sm text-slate-800">Tickets cerrados</h2><p className="text-xs text-slate-500">Sólo aparecen solicitudes confirmadas y calificadas por el cliente.</p></div>{closed.length ? <div className="divide-y">{closed.map((ticket) => <div key={ticket.id} className="p-4 flex flex-wrap justify-between gap-3 text-xs"><div><b className="font-mono text-blue-700">{ticket.folio}</b><p className="font-bold mt-1">{ticket.categoria_falla}</p><p className="text-slate-500 mt-1">{ticket.solicitante_nombre} · Cerrado: {ticket.updated_at ? new Date(ticket.updated_at).toLocaleString('es-MX') : '—'}</p></div><div className="text-right"><p className="font-bold text-amber-700">Calificación: {ticket.calificacion_servicio || '—'} / 5</p><p className="text-slate-500 mt-1">Tiempo acumulado: {duration(minutes(ticket.created_at, ticket.fecha_resolucion || ticket.updated_at))}</p><button onClick={() => setSelected(ticket)} className="mt-2 font-bold text-blue-700">Ver detalle</button></div></div>)}</div> : <p className="p-10 text-center text-sm text-slate-400">Aún no hay tickets cerrados.</p>}</section></div>}
    {selected && (
      <Modal
        isOpen={Boolean(selected)}
        onClose={() => setSelected(null)}
        titleId="ticket-detail-title"
        overlayClassName="fixed inset-0 z-50 bg-black/50 p-4 flex items-center justify-center animate-fade-in"
        className="w-full max-w-lg bg-white rounded-3xl p-6 space-y-4 shadow-2xl"
      >
        <div className="flex justify-between">
          <div>
            <h2 id="ticket-detail-title" className="font-black">{selected.folio}</h2>
            <p className="text-xs text-slate-500">{selected.estado.replace('_', ' ')}</p>
          </div>
          <button
            type="button"
            onClick={() => setSelected(null)}
            aria-label="Cerrar"
            className="text-slate-400 hover:text-slate-700 p-1 rounded-lg focus-visible:ring-2 focus-visible:ring-blue-500 outline-none"
          >
            ✕
          </button>
        </div>
        <div className="text-xs space-y-3">
          <p><b>Solicitante:</b> {selected.solicitante_nombre} · {selected.area_solicitante || 'General'}</p>
          <p><b>Solicitud:</b> {selected.categoria_falla}</p>
          <p className="bg-slate-50 rounded-xl p-3">{selected.descripcion_problema}</p>
          <p><b>Técnico:</b> {selected.tecnico_nombre || 'Aún no tomado'}</p>
          <p><b>Calificación:</b> {selected.calificacion_servicio || 'Sin calificación'}{selected.comentarios_cierre ? ` · ${selected.comentarios_cierre}` : ''}</p>
          {['resuelto', 'cerrado'].includes(selected.estado) && (
            <div className="rounded-xl border border-blue-100 bg-blue-50 p-3">
              <p className="font-black text-blue-900 mb-2">KPI individuales de atención</p>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <p className="bg-white rounded-lg p-2"><b>Respuesta</b><br />{duration(ticketKpi(selected).response)}</p>
                <p className="bg-white rounded-lg p-2"><b>Análisis</b><br />{duration(ticketKpi(selected).analysis)}</p>
                <p className="bg-white rounded-lg p-2"><b>Ejecución</b><br />{duration(ticketKpi(selected).execution)}</p>
                <p className="bg-blue-600 text-white rounded-lg p-2"><b>Total</b><br />{duration(ticketKpi(selected).total)}</p>
              </div>
            </div>
          )}
          {selected.diagnostico_tecnico && (
            <p className="bg-emerald-50 rounded-xl p-3"><b>Diagnóstico:</b> {selected.diagnostico_tecnico}<br /><b>Solución:</b> {selected.solucion_tecnico}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setSelected(null)}
          className="w-full py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-bold focus-visible:ring-2 focus-visible:ring-blue-500 outline-none"
        >
          Cerrar
        </button>
      </Modal>
    )}
  </div>;
}
function Metric({ label, value, highlight }) {
  const numeric = Number.parseFloat(String(value));
  const width = Number.isFinite(numeric) ? Math.min(100, highlight ? (numeric / 5) * 100 : numeric) : 0;
  return <div className={`p-4 rounded-2xl border ${highlight ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-200'}`}><span className="block text-[10px] uppercase font-bold text-slate-500">{label}</span><span className="block text-lg font-black mt-1 text-slate-800">{value}</span><div className="mt-3 h-2 rounded-full bg-slate-100 overflow-hidden" aria-label={`${label}: ${value}`}><div className={`h-full rounded-full ${highlight ? 'bg-amber-500' : 'bg-blue-600'}`} style={{ width: `${width}%` }} /></div></div>;
}
