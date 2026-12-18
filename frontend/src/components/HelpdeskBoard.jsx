import React, { useCallback, useEffect, useRef, useState } from 'react';
import { toApiUrl } from '../utils/apiBaseUrl';
import QrScannerModal from './pwa/QrScannerModal';
import MaintenanceReportModal from './MaintenanceReportModal';
import ClosedTicketStatsModal from './ClosedTicketStatsModal';
import ticketMotives, { findTicketMotive, motiveValue } from '../utils/ticketMotives';
import {
  ArrowLeft,
  BarChart3,
  BriefcaseBusiness,
  Building2,
  Camera,
  CheckCircle2,
  Download,
  FileText,
  Inbox,
  Mail,
  Plus,
  Search,
  Send,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react';

const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 transition-colors placeholder:text-slate-400 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-200 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-amber-400 dark:focus:ring-amber-900';
const button = 'client-action rounded-lg bg-amber-400 px-4 py-2 text-sm font-bold text-neutral-950 disabled:cursor-not-allowed disabled:opacity-50 hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2';
const secondary = 'client-action rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800';
const card = 'rounded-2xl border border-slate-200/90 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-950';
const stamp = date => date ? new Date(date).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : 'Pendiente';
const stateLabels = { nuevo: 'Nuevo', asignado: 'Asignado', abierto: 'Abierto', en_proceso: 'En proceso', cerrado: 'Cerrado', rechazado: 'Rechazado' };
const stateTone = state => state === 'cerrado'
  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-500/30'
  : state === 'en_proceso'
    ? 'bg-blue-50 text-blue-700 border border-blue-200/80 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-500/30'
    : state === 'rechazado'
      ? 'bg-red-50 text-red-700 border border-red-200/80 dark:bg-red-950/40 dark:text-red-300 dark:border-red-500/30'
      : 'bg-amber-50 text-amber-800 border border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-500/30';
const priorityTone = priority => {
  const value = String(priority || '').toLowerCase();
  if (value === 'urgente') return 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300';
  if (value === 'alta') return 'bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300';
  if (value === 'media') return 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300';
  return 'bg-slate-100 text-slate-600 dark:bg-neutral-800 dark:text-neutral-300';
};
const newForm = () => ({ para:'self',motivo_grupo:'',motivo_opcion:'',motivo_otro:'',observaciones:'',descripcion:'',prioridad:'baja',beneficiario_oid:'' });
const motiveLabel = ticket => ticket?.motivo_otro ? `${ticket.motivo_opcion || 'Otros'}: ${ticket.motivo_otro}` : ticket?.motivo_opcion || ticket?.titulo || ticket?.categoria_falla || 'Solicitud de servicio';
const ratingOptions = [
  { value: 1, face: '☹️', label: 'Muy insatisfecho' },
  { value: 2, face: '🙁', label: 'Insatisfecho' },
  { value: 3, face: '😐', label: 'Neutral' },
  { value: 4, face: '🙂', label: 'Satisfecho' },
  { value: 5, face: '😀', label: 'Muy satisfecho' },
];
const ratingLabel = value => ratingOptions.find(option => Number(option.value) === Number(value));
const filterOptions = [
  { id: 'activos', label: 'Activos' },
  { id: 'cerrados', label: 'Cerrados' },
  { id: 'todos', label: 'Todos' },
];

function RatingFaces({ value, onChange, legend }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-slate-900 dark:text-neutral-100">{legend}</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5" role="radiogroup" aria-label={legend}>
        {ratingOptions.map(option => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={String(value) === String(option.value)}
            aria-label={`${option.value} de 5: ${option.label}`}
            className={`client-action rounded-xl border px-2.5 py-2.5 text-center transition ${
              String(value) === String(option.value)
                ? 'border-amber-500 bg-amber-50 ring-1 ring-amber-400/50 dark:bg-amber-950/50'
                : 'border-slate-200 bg-white hover:border-amber-400 dark:border-neutral-700 dark:bg-neutral-900'
            }`}
            onClick={() => onChange(String(option.value))}
          >
            <span className="block text-2xl leading-none" aria-hidden="true">{option.face}</span>
            <span className="mt-1.5 block text-[11px] font-medium leading-tight text-slate-700 dark:text-neutral-300">{option.label}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export default function HelpdeskBoard({
  token,
  currentUser,
  onlyAssigned = false,
  embedded = false,
  title,
  subtitle,
}) {
  const isStaff = ['admin', 'supervisor', 'tecnico'].includes(currentUser?.role);
  const isManager = ['admin', 'supervisor'].includes(currentUser?.role);
  const [tickets, setTickets] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [operators, setOperators] = useState([]);
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(!isStaff);
  const [form, setForm] = useState(newForm);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [selected, setSelected] = useState(null);
  const [observationsEnabled, setObservationsEnabled] = useState(false);
  const [ticket, setTicket] = useState(null);
  const [filter, setFilter] = useState('activos');
  const [search, setSearch] = useState('');
  const [pages, setPages] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const refreshGeneration = useRef(0);
  const [assignee, setAssignee] = useState('');
  const [qr, setQr] = useState('');
  const [scanner, setScanner] = useState(false);
  const [justification, setJustification] = useState('');
  const [noEquipment, setNoEquipment] = useState(false);
  const projectStorageKey = `mesa_ticket_proyecto_${currentUser?.id || currentUser?.object_id || 'usuario'}`;
  const [projectName, setProjectName] = useState(() => {
    try {
      const saved = localStorage.getItem(projectStorageKey);
      return saved === 'Base YL' ? saved : 'Base Peru';
    } catch {
      return 'Base Peru';
    }
  });
  const [closure, setClosure] = useState({ diagnostico: '', solucion: '', observaciones: '', mantenimiento_id: '', calificacion: '' });
  const [rating, setRating] = useState('');
  const [maintenanceEquipment, setMaintenanceEquipment] = useState(null);
  const [showStats, setShowStats] = useState(false);
  const idempotency = useRef(null);
  const active = useRef(null);
  const selectedMotive = findTicketMotive(form.motivo_grupo, form.motivo_opcion);

  const api = useCallback(async (path, options = {}) => {
    const response = await fetch(toApiUrl(`/api/mesa${path}`), {
      ...options,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...options.headers },
      cache: 'no-store',
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw Object.assign(new Error(data.error || `Error ${response.status}`), data, { status: response.status });
    }
    return options.pdf ? response : response.json();
  }, [token]);

  const refresh = useCallback(async () => {
    const generation = ++refreshGeneration.current;
    const params = new URLSearchParams({ q: search, estado: filter, mios: onlyAssigned ? 'true' : 'false' });
    const list = [];
    let last = [];
    for (let page = 0; page < pages; page++) {
      if (list.length) params.set('before', String(list[list.length - 1].id));
      last = await api(`/tickets?${params}`);
      list.push(...last);
      if (last.length < 100) break;
    }
    const who = await api('/perfil');
    if (generation !== refreshGeneration.current) return;
    setTickets(list);
    setLoaded(true);
    setProfile(who);
    setHasMore(last.length === 100);
    if (isStaff) setOperators(await api('/responsables'));
    if (active.current) setTicket(await api(`/tickets/${active.current}`));
  }, [api, isStaff, pages, search, filter, onlyAssigned]);

  useEffect(() => {
    const first = setTimeout(() => refresh().catch(e => setError(e.message)), 250);
    const timer = setInterval(() => refresh().catch(() => {}), 15000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [refresh]);

  useEffect(() => {
    if (!creating || form.para !== 'other' || selected || query.trim().length < 2) {
      setResults([]);
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api(`/personas?q=${encodeURIComponent(query)}`, { signal: controller.signal })
        .then(setResults)
        .catch(e => {
          if (e.name !== 'AbortError') setError(e.message);
        });
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, form.para, creating, selected, api]);

  async function run(fn) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function open(id) {
    setCreating(false);
    setError('');
    setNotice('');
    setQr('');
    setJustification('');
    setNoEquipment(false);
    setClosure({ diagnostico: '', solucion: '', observaciones: '', mantenimiento_id: '', calificacion: '' });
    setRating('');
    setAssignee('');
    try {
      active.current = id;
      setTicket(await api(`/tickets/${id}`));
    } catch (e) {
      active.current = null;
      setError(e.message);
    }
  }

  function backToList() {
    setCreating(false);
    setTicket(null);
    active.current = null;
    setError('');
  }

  function startNewRequest() {
    setCreating(true);
    setTicket(null);
    active.current = null;
    setForm(newForm());
    setObservationsEnabled(false);
    setSelected(null);
    setQuery('');
    setResults([]);
    setError('');
    setNotice('');
  }

  function update(key, value) {
    setForm(f => ({ ...f, [key]: value }));
    idempotency.current = null;
  }

  async function submit(event) {
    event.preventDefault();
    await run(async () => {
      idempotency.current ||= crypto.randomUUID();
      const result = await api('/tickets', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotency.current },
        body: JSON.stringify(form),
      });
      setCreating(false);
      setForm(newForm());
      setObservationsEnabled(false);
      setSelected(null);
      setQuery('');
      idempotency.current = null;
      setFilter('activos');
      setSearch('');
      setPages(1);
      await open(result.ticket.id);
      setNotice(
        result.posibles_duplicados
          ? `Solicitud ${result.ticket.folio} registrada. Hay una solicitud similar en tu seguimiento; revisa si corresponden al mismo incidente.`
          : `Solicitud ${result.ticket.folio} registrada.`
      );
    });
  }

  const action = (name, body = {}) => api(`/tickets/${ticket.id}/${name}`, { method: 'POST', body: JSON.stringify(body) });

  async function associate() {
    await run(async () => {
      await action('equipo', noEquipment ? { no_aplica: true, motivo: 'No requiere equipo físico' } : { qr, justificacion: justification });
      setNotice('Asociación registrada. La asignación del inventario se conserva.');
    });
  }

  function toggleNoEquipment(event) {
    const checked = event.target.checked;
    setNoEquipment(checked);
    if (checked) {
      run(async () => {
        await action('equipo', { no_aplica: true, motivo: 'No requiere equipo físico' });
        setNotice('Registrado: esta solicitud no requiere equipo físico.');
      });
    }
  }

  async function download() {
    await run(async () => {
      const response = await api(`/tickets/${ticket.id}/pdf`, { pdf: true });
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${ticket.folio}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setNotice('PDF descargado. Puedes abrirlo e imprimirlo.');
    });
  }

  const visible = tickets.filter(
    t =>
      (filter === 'todos' ||
        (filter === 'cerrados' ? ['cerrado', 'rechazado'].includes(t.estado) : !['cerrado', 'rechazado'].includes(t.estado))) &&
      `${t.folio} ${motiveLabel(t)} ${t.solicitante_nombre}`.toLowerCase().includes(search.toLowerCase())
  );

  const work = ticket && isStaff && (isManager || Number(ticket.tecnico_id) === Number(currentUser.id));
  const closed = ticket?.estado === 'cerrado';
  const showAssignmentSection = Boolean(
    ticket &&
    isStaff &&
    !closed &&
    !['rechazado', 'cancelado'].includes(ticket.estado) &&
    (isManager ||
      ticket.estado === 'nuevo' ||
      (Number(ticket.tecnico_id) === Number(currentUser.id) && ['asignado', 'abierto'].includes(ticket.estado)))
  );
  const participant = ticket && (Number(ticket.creador_id) === Number(currentUser.id) || Number(ticket.empleado_id) === Number(currentUser.empleado_id));
  const subject = form.para === 'self' ? profile : selected;
  const subjectInitials = String(subject?.nombre || currentUser?.nombre || 'ITZ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0])
    .join('')
    .toUpperCase();

  const boardTitle = title || (isStaff ? (onlyAssigned ? 'Mis tickets' : 'Mesa de trabajo') : 'Mis solicitudes');
  const boardSubtitle = subtitle || 'Crea y consulta tus tickets.';
  const listTitle = onlyAssigned ? 'Asignados a mí' : isStaff ? 'Tickets' : 'Mis tickets';
  const showDetailOnMobile = Boolean(creating || ticket);

  return (
    <div
      className={`client-portal-reveal w-full space-y-5 text-slate-900 dark:text-neutral-100 ${
        embedded ? '' : 'mx-auto max-w-[1600px] px-4 py-5 md:px-6 md:py-6 lg:px-8'
      }`}
    >
      {/* Encabezado limpio sin botón Actualizar */}
      <header className="flex flex-col gap-3 border-b border-slate-200 pb-4 dark:border-neutral-800 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-0.5">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white md:text-3xl">
            {boardTitle}
          </h1>
          <p className="text-sm text-slate-500 dark:text-neutral-400">{boardSubtitle}</p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            className={`${button} inline-flex min-h-10 w-full items-center justify-center gap-2 sm:w-auto`}
            onClick={startNewRequest}
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            <span>Nueva solicitud</span>
          </button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          aria-live="assertive"
          className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-200"
        >
          <span className="min-w-0 break-words">{error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            aria-label="Cerrar error"
            className="shrink-0 rounded p-0.5 opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-100"
        >
          <span className="min-w-0 break-words">{notice}</span>
          <button
            type="button"
            onClick={() => setNotice('')}
            aria-label="Cerrar aviso"
            className="shrink-0 rounded p-0.5 opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Grilla maestra-detalle completamente responsive */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(320px,380px)_minmax(0,1fr)] xl:grid-cols-[minmax(350px,420px)_minmax(0,1fr)]">
        {/* Columna izquierda: Lista de tickets */}
        <section
          className={`${card} min-w-0 space-y-4 p-4 md:p-5 lg:sticky lg:top-[84px] ${
            showDetailOnMobile ? 'hidden lg:block' : 'block'
          }`}
        >
          <header className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3.5 dark:border-neutral-800">
            <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">{listTitle}</h2>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-slate-600 dark:bg-neutral-800 dark:text-neutral-300">
              {visible.length}
            </span>
          </header>

          {/* Buscador + filtro segmentado limpio */}
          <div className="space-y-3">
            <div className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                aria-label="Buscar solicitudes"
                maxLength={100}
                className={`${field} pl-9 ${search ? 'pr-9' : ''}`}
                value={search}
                onChange={e => {
                  setSearch(e.target.value);
                  setPages(1);
                }}
                placeholder="Buscar por folio, motivo o persona..."
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setPages(1);
                  }}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-neutral-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div
              role="group"
              aria-label="Filtrar tickets por estado"
              className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-neutral-900"
            >
              {filterOptions.map(option => {
                const isSelected = filter === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setFilter(option.id);
                      setPages(1);
                    }}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                      isSelected
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-neutral-800 dark:text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-neutral-400 dark:hover:text-neutral-200'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Lista scrolleable */}
          <div className="space-y-2 lg:max-h-[calc(100dvh-290px)] lg:overflow-y-auto lg:pr-0.5">
            {visible.map(t => {
              const isSelected = ticket?.id === t.id && !creating;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => open(t.id)}
                  className={`client-list-item w-full rounded-xl border p-3.5 text-left transition-all ${
                    isSelected
                      ? 'border-amber-400 bg-amber-50/75 shadow-sm ring-1 ring-amber-400/35 dark:border-amber-500/60 dark:bg-amber-950/30'
                      : 'border-slate-200/80 bg-white hover:border-amber-300 hover:bg-slate-50/70 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-neutral-700 dark:hover:bg-neutral-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-[11px] font-semibold tracking-wide text-slate-500 dark:text-neutral-400">
                      {t.folio}
                    </span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${stateTone(t.estado)}`}>
                      {stateLabels[t.estado] || t.estado}
                    </span>
                  </div>

                  <h3 className="mt-2 line-clamp-2 text-sm font-bold leading-snug text-slate-900 dark:text-white">
                    {motiveLabel(t)}
                  </h3>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 text-xs">
                    <span className="min-w-0 truncate font-medium text-slate-700 dark:text-neutral-200">
                      {t.solicitante_nombre}
                    </span>
                    {t.prioridad && (
                      <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold capitalize ${priorityTone(t.prioridad)}`}>
                        {t.prioridad}
                      </span>
                    )}
                  </div>

                  <p className="mt-1.5 truncate text-[11px] text-slate-500 dark:text-neutral-400">
                    {[t.area_afectada, t.tecnico_nombre || 'Sin asignar'].filter(Boolean).join(' · ')}
                  </p>
                </button>
              );
            })}

            {!loaded && !visible.length && (
              <div className="space-y-2 py-2" aria-busy="true">
                <div className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-neutral-900" />
                <div className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-neutral-900" />
              </div>
            )}

            {loaded && !visible.length && (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-10 text-center dark:border-neutral-800 dark:bg-neutral-900/40">
                <Inbox className="h-8 w-8 text-slate-400 dark:text-neutral-600" aria-hidden="true" />
                <p className="mt-2.5 text-sm font-semibold text-slate-700 dark:text-neutral-200">No hay tickets aquí</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-neutral-400">
                  Cambia el filtro o crea una nueva solicitud.
                </p>
              </div>
            )}

            {hasMore && (
              <button
                type="button"
                disabled={busy}
                className={`${secondary} w-full`}
                onClick={() => setPages(n => n + 1)}
              >
                Cargar más
              </button>
            )}
          </div>
        </section>

        {/* Columna derecha: Crear solicitud */}
        {creating && (
          <section className={`${card} min-w-0 p-5 md:p-6`}>
            <button
              type="button"
              onClick={backToList}
              className="mb-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 lg:hidden"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ver lista de tickets ({visible.length})</span>
            </button>

            <header className="mb-5 flex flex-col gap-4 border-b border-slate-200 pb-4 dark:border-neutral-800 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-0.5">
                <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Nueva solicitud</h2>
                <p className="text-xs text-slate-500 dark:text-neutral-400">Completa los datos para registrar el ticket.</p>
              </div>

              <div
                role="radiogroup"
                aria-label="Destinatario de la solicitud"
                className="inline-flex w-fit gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-neutral-700 dark:bg-neutral-900"
              >
                <label
                  className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    form.para === 'self'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-neutral-800 dark:text-white'
                      : 'text-slate-500 dark:text-neutral-400'
                  }`}
                >
                  <input
                    className="sr-only"
                    type="radio"
                    name="para"
                    checked={form.para === 'self'}
                    onChange={() => {
                      update('para', 'self');
                      update('beneficiario_oid', '');
                      setSelected(null);
                    }}
                  />
                  <UserRound aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Para mí</span>
                </label>

                <label
                  className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    form.para === 'other'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-neutral-800 dark:text-white'
                      : 'text-slate-500 dark:text-neutral-400'
                  }`}
                >
                  <input
                    className="sr-only"
                    type="radio"
                    name="para"
                    checked={form.para === 'other'}
                    onChange={() => update('para', 'other')}
                  />
                  <UsersRound aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Para otra persona</span>
                </label>
              </div>
            </header>

            <form onSubmit={submit} className="space-y-4">
              {form.para === 'other' && (
                <div className="space-y-2">
                  <label className="block text-sm font-semibold">
                    Buscar persona por nombre o correo
                    <input
                      aria-label="Buscar persona por nombre o correo"
                      className={`${field} mt-1`}
                      value={query}
                      placeholder="Nombre completo o correo corporativo..."
                      onChange={e => {
                        setQuery(e.target.value);
                        setSelected(null);
                        update('beneficiario_oid', '');
                      }}
                      maxLength={100}
                    />
                  </label>
                  {!!results.length && (
                    <ul
                      className="max-h-60 divide-y overflow-y-auto rounded-xl border border-slate-200 dark:divide-neutral-800 dark:border-neutral-700"
                      aria-label="Personas del directorio"
                    >
                      {results.map(p => (
                        <li key={p.object_id}>
                          <button
                            type="button"
                            className="w-full px-3.5 py-2.5 text-left text-sm transition-colors hover:bg-amber-50 dark:hover:bg-neutral-800"
                            onClick={() => {
                              setSelected(p);
                              setQuery(p.nombre);
                              update('beneficiario_oid', p.object_id);
                              setResults([]);
                            }}
                          >
                            <span className="font-semibold">{p.nombre}</span>{' '}
                            <span className="break-all text-xs text-slate-500">· {p.email}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {!selected && query.length >= 2 && !results.length && (
                    <p className="text-xs text-slate-500">
                      Selecciona una persona del directorio. Si no aparece, verifica el nombre o correo.
                    </p>
                  )}
                </div>
              )}

              {/* Ficha de persona atendida */}
              <div className="flex flex-col gap-3 rounded-xl border border-slate-200/80 bg-slate-50/90 p-4 dark:border-neutral-800 dark:bg-neutral-900/70 sm:flex-row sm:items-center">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-400 text-sm font-bold text-neutral-950">
                  {subjectInitials}
                </div>
                <div className="grid min-w-0 flex-1 grid-cols-1 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2">
                  <div className="min-w-0 sm:col-span-2">
                    <span className="mr-1.5 text-xs text-slate-500 dark:text-neutral-400">Persona atendida:</span>
                    <b className="break-words">{subject?.nombre || 'Pendiente de seleccionar'}</b>
                  </div>
                  <div className="flex min-w-0 items-center gap-1.5 text-xs text-slate-600 dark:text-neutral-300">
                    <Mail aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="break-all">{subject?.email || 'Sin correo disponible'}</span>
                  </div>
                  <div className="flex min-w-0 items-center gap-1.5 text-xs text-slate-600 dark:text-neutral-300">
                    <Building2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">Departamento: {subject?.area || 'Sin dato'}</span>
                  </div>
                  <div className="flex min-w-0 items-center gap-1.5 text-xs text-slate-600 dark:text-neutral-300">
                    <BriefcaseBusiness aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">Puesto: {subject?.puesto || 'Sin dato'}</span>
                  </div>
                  <div className="flex min-w-0 items-center gap-1.5 text-xs text-slate-600 dark:text-neutral-300">
                    <Building2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">Empresa: {subject?.empresa || 'Sin dato'}</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_200px]">
                <label className="block text-sm font-semibold">
                  Motivo
                  <select
                    required
                    className={`${field} mt-1`}
                    value={motiveValue(form.motivo_grupo, form.motivo_opcion)}
                    onChange={e => {
                      const [groupId, optionId] = e.target.value.split(':');
                      update('motivo_grupo', groupId || '');
                      update('motivo_opcion', optionId || '');
                      update('motivo_otro', '');
                    }}
                  >
                    <option value="">Selecciona el motivo de la solicitud</option>
                    {ticketMotives.map(group => (
                      <optgroup key={group.id} label={group.label}>
                        {group.options.map(option => (
                          <option key={`${group.id}:${option.id}`} value={`${group.id}:${option.id}`}>
                            {option.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>

                <label className="block text-sm font-semibold">
                  Prioridad
                  <select
                    className={`${field} mt-1 capitalize`}
                    value={form.prioridad}
                    onChange={e => update('prioridad', e.target.value)}
                  >
                    {['baja', 'media', 'alta', 'urgente'].map(p => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {selectedMotive?.requiresDetail && (
                <label className="block text-sm font-semibold">
                  Otros / motivo registrado:
                  <input
                    required
                    minLength={3}
                    maxLength={1000}
                    className={`${field} mt-1`}
                    value={form.motivo_otro}
                    onChange={e => update('motivo_otro', e.target.value)}
                    placeholder="Especifica el motivo"
                  />
                </label>
              )}

              <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300 text-amber-500 focus:ring-amber-400"
                  checked={observationsEnabled}
                  onChange={e => {
                    setObservationsEnabled(e.target.checked);
                    if (!e.target.checked) update('observaciones', '');
                  }}
                />
                <span>
                  Agregar observaciones <span className="font-normal text-slate-500">(opcional)</span>
                </span>
              </label>

              {observationsEnabled && (
                <label className="block text-sm font-semibold">
                  Observaciones
                  <textarea
                    maxLength={12000}
                    rows={3}
                    className={`${field} mt-1 resize-y`}
                    value={form.observaciones}
                    onChange={e => update('observaciones', e.target.value)}
                    placeholder="Agrega información adicional de la solicitud"
                  />
                </label>
              )}

              <label className="block text-sm font-semibold">
                Descripción
                <textarea
                  required
                  minLength={10}
                  maxLength={12000}
                  rows={4}
                  className={`${field} mt-1 resize-y`}
                  value={form.descripcion}
                  onChange={e => update('descripcion', e.target.value)}
                  placeholder="Describe brevemente el problema o requerimiento"
                />
              </label>

              <footer className="flex flex-wrap justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-neutral-800">
                <button
                  type="button"
                  className={secondary}
                  onClick={() => {
                    setCreating(false);
                    setForm(newForm());
                    setObservationsEnabled(false);
                    setSelected(null);
                    setQuery('');
                    setResults([]);
                  }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className={`${button} inline-flex items-center gap-2`}
                  disabled={busy || (form.para === 'other' && !selected)}
                >
                  <Send aria-hidden="true" className="h-4 w-4" />
                  <span>Enviar solicitud</span>
                </button>
              </footer>
            </form>
          </section>
        )}

        {/* Columna derecha: Detalle del ticket */}
        {ticket && !creating && (
          <article className={`${card} min-w-0 space-y-6 p-5 md:p-6`}>
            <button
              type="button"
              onClick={backToList}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 lg:hidden"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Volver a la lista</span>
            </button>

            <header className="space-y-4 border-b border-slate-200 pb-5 dark:border-neutral-800">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md border border-amber-200/80 bg-amber-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-300">
                  {ticket.folio}
                </span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${stateTone(ticket.estado)}`}>
                  {stateLabels[ticket.estado] || ticket.estado}
                </span>
                {ticket.prioridad && (
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${priorityTone(ticket.prioridad)}`}>
                    Prioridad {ticket.prioridad}
                  </span>
                )}
              </div>

              <h2 className="break-words text-xl font-bold tracking-tight text-slate-900 dark:text-white md:text-2xl">
                {motiveLabel(ticket)}
              </h2>

              <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
                <div>
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-neutral-500">
                    Descripción
                  </span>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800 dark:text-neutral-200">
                    {ticket.descripcion_problema}
                  </p>
                </div>
                {ticket.observaciones_solicitante && (
                  <div className="border-t border-slate-200/80 pt-3 dark:border-neutral-800">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-neutral-500">
                      Observaciones
                    </span>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700 dark:text-neutral-300">
                      {ticket.observaciones_solicitante}
                    </p>
                  </div>
                )}
              </div>
            </header>

            {/* Metadatos sin desbordamientos */}
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <div className="min-w-0 rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2.5 dark:border-neutral-800/80 dark:bg-neutral-900/40">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-neutral-500">
                  Persona atendida
                </dt>
                <dd className="mt-1 min-w-0">
                  <span className="block break-words text-sm font-semibold text-slate-900 dark:text-neutral-100">
                    {ticket.solicitante_nombre}
                  </span>
                  {ticket.solicitante_email && (
                    <span className="block break-all text-xs text-slate-500 dark:text-neutral-400">
                      {ticket.solicitante_email}
                    </span>
                  )}
                </dd>
              </div>

              <div className="min-w-0 rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2.5 dark:border-neutral-800/80 dark:bg-neutral-900/40">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-neutral-500">
                  Área de la persona atendida
                </dt>
                <dd className="mt-1 break-words text-sm font-medium text-slate-900 dark:text-neutral-100">
                  {ticket.area_afectada || 'Sin dato en Entra'}
                </dd>
              </div>

              <div className="min-w-0 rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2.5 dark:border-neutral-800/80 dark:bg-neutral-900/40">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-neutral-500">
                  Responsable TI
                </dt>
                <dd className="mt-1 break-words text-sm font-medium text-slate-900 dark:text-neutral-100">
                  {ticket.tecnico_nombre || 'Sin asignar'}
                </dd>
              </div>

              <div className="min-w-0 rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2.5 dark:border-neutral-800/80 dark:bg-neutral-900/40">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-neutral-500">
                  Registró
                </dt>
                <dd className="mt-1 break-words text-sm font-medium text-slate-900 dark:text-neutral-100">
                  {ticket.creador_snapshot?.nombre || 'Registro histórico'}
                </dd>
              </div>

              <div className="min-w-0 rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2.5 dark:border-neutral-800/80 dark:bg-neutral-900/40">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-neutral-500">
                  Registrado
                </dt>
                <dd className="mt-1 text-sm font-medium tabular-nums text-slate-900 dark:text-neutral-100">
                  {stamp(ticket.created_at)}
                </dd>
              </div>

              <div className="min-w-0 rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2.5 dark:border-neutral-800/80 dark:bg-neutral-900/40">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-neutral-500">
                  Cierre
                </dt>
                <dd className="mt-1 text-sm font-medium tabular-nums text-slate-900 dark:text-neutral-100">
                  {stamp(ticket.fecha_resolucion)}
                </dd>
              </div>
            </dl>

            {/* Asignación y atención */}
            {showAssignmentSection && (
              <section className="space-y-3 border-t border-slate-200 pt-5 dark:border-neutral-800">
                <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                  Asignación y atención
                </h3>

                {isManager ? (
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                    <label className="block flex-1 text-sm font-semibold">
                      Responsable
                      <select
                        className={`${field} mt-1`}
                        value={assignee}
                        onChange={e => setAssignee(e.target.value)}
                      >
                        <option value="">Selecciona un responsable</option>
                        {operators.map(o => (
                          <option key={o.id} value={o.id}>
                            {o.nombre} ({o.role})
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className={secondary}
                        disabled={busy || !assignee}
                        onClick={() => run(() => action('asignar', { responsable_id: Number(assignee) }))}
                      >
                        Asignar responsable
                      </button>
                      {!ticket.tecnico_id && (
                        <button
                          type="button"
                          className={button}
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              await action('asignar', { responsable_id: currentUser.id });
                              await action('iniciar');
                            })
                          }
                        >
                          Resolver directamente
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2.5">
                    {ticket.estado === 'nuevo' && (
                      <button
                        type="button"
                        className={button}
                        disabled={busy}
                        onClick={() => run(() => action('asignar', { responsable_id: currentUser.id }))}
                      >
                        Tomar ticket
                      </button>
                    )}
                    {Number(ticket.tecnico_id) === Number(currentUser.id) && ['asignado', 'abierto'].includes(ticket.estado) && (
                      <button
                        type="button"
                        className={button}
                        disabled={busy}
                        onClick={() => run(() => action('iniciar'))}
                      >
                        Iniciar atención
                      </button>
                    )}
                  </div>
                )}

                {isManager && Number(ticket.tecnico_id) === Number(currentUser.id) && ['asignado', 'abierto'].includes(ticket.estado) && (
                  <div>
                    <button
                      type="button"
                      className={button}
                      disabled={busy}
                      onClick={() => run(() => action('iniciar'))}
                    >
                      Iniciar atención
                    </button>
                  </div>
                )}
              </section>
            )}

            {/* Equipo y cierre */}
            {work && ticket.estado === 'en_proceso' && (
              <section className="space-y-5 border-t border-slate-200 pt-5 dark:border-neutral-800">
                <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/50">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                    Equipo vinculado
                  </h3>

                  <p className="break-words text-sm text-slate-700 dark:text-neutral-300">
                    {ticket.equipo_id
                      ? `Equipo vinculado: #${ticket.equipo_id} · QR ${ticket.equipo_qr || 'pendiente de escanear'}`
                      : ticket.sin_equipo_motivo
                        ? `No aplica equipo: ${ticket.sin_equipo_motivo}`
                        : 'Pendiente de asociar equipo o indicar que no aplica.'}
                  </p>

                  <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-slate-300 text-amber-500 focus:ring-amber-400"
                      checked={noEquipment}
                      disabled={busy}
                      onChange={toggleNoEquipment}
                    />
                    <span>No aplica equipo</span>
                  </label>

                  {noEquipment ? (
                    <p className="text-xs text-slate-500 dark:text-neutral-400">
                      Se registrará automáticamente que esta solicitud no requiere equipo físico.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      <label className="block text-sm font-semibold">
                        QR del equipo o número de serie
                        <input
                          aria-label="QR del equipo o número de serie"
                          className={`${field} mt-1`}
                          value={qr}
                          onChange={e => setQr(e.target.value)}
                          placeholder="Escanea el QR o escribe el número de serie"
                        />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className={`${secondary} inline-flex items-center gap-2`}
                          onClick={() => setScanner(true)}
                        >
                          <Camera className="h-4 w-4" aria-hidden="true" />
                          <span>Escanear con cámara</span>
                        </button>
                        <button
                          type="button"
                          className={secondary}
                          disabled={busy || !qr.trim()}
                          onClick={associate}
                        >
                          Registrar asociación
                        </button>
                      </div>
                    </div>
                  )}

                  {ticket.equipo_id && ticket.equipo_qr && !ticket.mantenimiento_id && (
                    <div className="pt-1">
                      <button
                        type="button"
                        className={`${secondary} inline-flex items-center gap-2`}
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            const response = await fetch(toApiUrl(`/api/equipos/${ticket.equipo_id}`), {
                              headers: { Authorization: `Bearer ${token}` },
                            });
                            if (!response.ok) throw new Error('No fue posible cargar el equipo para su mantenimiento.');
                            setMaintenanceEquipment(await response.json());
                          })
                        }
                      >
                        <FileText className="h-4 w-4" aria-hidden="true" />
                        <span>Registrar mantenimiento, evidencias y firmas</span>
                      </button>
                    </div>
                  )}

                  {ticket.mantenimiento_id && (
                    <p className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Mantenimiento vinculado: #{ticket.mantenimiento_id}</span>
                    </p>
                  )}
                </div>

                {/* Formulario de cierre */}
                <form
                  className="space-y-4"
                  onSubmit={e => {
                    e.preventDefault();
                    run(async () => {
                      const result = await action('cerrar', { ...closure, proyecto_nombre: projectName });
                      setNotice(
                        result.documento_estado === 'listo'
                          ? 'Ticket cerrado. El PDF está listo para descargar.'
                          : 'Ticket cerrado e historial conservado. La generación del PDF falló; usa Descargar PDF para reintentarlo.'
                      );
                    });
                  }}
                >
                  <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                    Cierre del ticket
                  </h3>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <label className="block text-sm font-semibold">
                      Diagnóstico
                      <textarea
                        required
                        minLength={5}
                        maxLength={12000}
                        rows={3}
                        className={`${field} mt-1 resize-y`}
                        value={closure.diagnostico}
                        onChange={e => setClosure(c => ({ ...c, diagnostico: e.target.value }))}
                      />
                    </label>
                    <label className="block text-sm font-semibold">
                      Solución
                      <textarea
                        required
                        minLength={5}
                        maxLength={12000}
                        rows={3}
                        className={`${field} mt-1 resize-y`}
                        value={closure.solucion}
                        onChange={e => setClosure(c => ({ ...c, solucion: e.target.value }))}
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_220px]">
                    <label className="block text-sm font-semibold">
                      Observaciones
                      <textarea
                        maxLength={12000}
                        rows={2}
                        className={`${field} mt-1 resize-y`}
                        value={closure.observaciones}
                        onChange={e => setClosure(c => ({ ...c, observaciones: e.target.value }))}
                      />
                    </label>

                    <label className="block text-sm font-semibold">
                      Nombre del Proyecto
                      <select
                        required
                        className={`${field} mt-1`}
                        value={projectName}
                        onChange={e => {
                          setProjectName(e.target.value);
                          try {
                            localStorage.setItem(projectStorageKey, e.target.value);
                          } catch {
                            // Ignorar almacenamiento bloqueado.
                          }
                        }}
                      >
                        <option>Base Peru</option>
                        <option>Base YL</option>
                      </select>
                    </label>
                  </div>

                  <RatingFaces
                    value={closure.calificacion}
                    onChange={value => setClosure(c => ({ ...c, calificacion: value }))}
                    legend="Calificación del cliente (opcional, si está presente)"
                  />

                  <div className="space-y-1 text-xs text-slate-500 dark:text-neutral-400">
                    <p>La calificación se registra junto con el cierre. Si el cliente no está presente, podrá responder después.</p>
                    <p>Las evidencias, firmas y materiales del mantenimiento vinculado quedarán en la captura de cierre.</p>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button type="submit" className={button} disabled={busy || !projectName}>
                      Cerrar ticket y generar PDF
                    </button>
                  </div>
                </form>
              </section>
            )}

            {/* Documento de cierre */}
            {closed && (
              <section className="space-y-4 border-t border-slate-200 pt-5 dark:border-neutral-800">
                <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                  Documento de cierre
                </h3>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/50">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">Diagnóstico</span>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-800 dark:text-neutral-200">
                      {ticket.cierre_snapshot?.diagnostico_tecnico || ticket.diagnostico_tecnico || 'Sin dato'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/50">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">Solución</span>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-800 dark:text-neutral-200">
                      {ticket.cierre_snapshot?.solucion_tecnico || ticket.solucion_tecnico || 'Sin dato'}
                    </p>
                  </div>
                </div>

                {(ticket.cierre_snapshot?.equipo || ticket.sin_equipo_motivo) && (
                  <p className="break-words text-sm text-slate-600 dark:text-neutral-300">
                    {ticket.cierre_snapshot?.equipo
                      ? `Equipo: ${ticket.cierre_snapshot.equipo.hostname} · ${ticket.cierre_snapshot.equipo.serial}`
                      : `No aplica equipo: ${ticket.sin_equipo_motivo}`}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  {(ticket.tiene_pdf || ticket.cierre_snapshot) && (
                    <button
                      type="button"
                      className={`${button} inline-flex items-center gap-2`}
                      disabled={busy}
                      onClick={download}
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      <span>Descargar PDF</span>
                    </button>
                  )}
                  {isStaff && (
                    <button
                      type="button"
                      className={`${secondary} inline-flex items-center gap-2`}
                      onClick={() => setShowStats(true)}
                    >
                      <BarChart3 className="h-4 w-4" aria-hidden="true" />
                      <span>Estadísticas del ticket</span>
                    </button>
                  )}
                </div>

                {!ticket.tiene_pdf && !ticket.cierre_snapshot && (
                  <p className="text-sm text-slate-500">Este registro histórico no tiene PDF guardado. Su historial se conserva.</p>
                )}

                {participant && ticket.calificacion_servicio ? (
                  <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
                    Calificación registrada: {ratingLabel(ticket.calificacion_servicio)?.face}{' '}
                    <b>{ratingLabel(ticket.calificacion_servicio)?.label}</b>. Ya no puede modificarse.
                  </p>
                ) : participant ? (
                  <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/50">
                    <RatingFaces value={rating} onChange={setRating} legend="Encuesta de satisfacción opcional" />
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        className={secondary}
                        disabled={busy || !rating}
                        onClick={() => run(() => action('calificar', { calificacion: Number(rating) }))}
                      >
                        Enviar calificación
                      </button>
                      <p className="text-xs text-slate-500">Puedes descargar el PDF y crear otra solicitud sin responder.</p>
                    </div>
                  </div>
                ) : null}
              </section>
            )}

            {/* Historial */}
            <section className="space-y-3 border-t border-slate-200 pt-5 dark:border-neutral-800">
              <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                Historial
              </h3>
              {!ticket.eventos.length ? (
                <p className="text-sm text-slate-500">Registro anterior al nuevo flujo. Se conservan sus datos y mensajes.</p>
              ) : (
                <ol className="space-y-2.5 border-l-2 border-slate-200 pl-4 dark:border-neutral-800">
                  {ticket.eventos.map(e => (
                    <li key={e.id} className="relative text-sm">
                      <span
                        className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-amber-400 dark:border-neutral-950"
                        aria-hidden="true"
                      />
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <b className="capitalize text-slate-900 dark:text-white">{e.tipo.replaceAll('_', ' ')}</b>
                        <span className="text-xs text-slate-500 dark:text-neutral-400">· {e.actor_nombre}</span>
                        <span className="text-xs tabular-nums text-slate-400 dark:text-neutral-500">{stamp(e.created_at)}</span>
                      </div>
                      {e.datos?.motivo && <p className="mt-0.5 break-words text-xs text-slate-600 dark:text-neutral-300">{e.datos.motivo}</p>}
                      {e.datos?.justificacion && <p className="mt-0.5 break-words text-xs text-slate-600 dark:text-neutral-300">{e.datos.justificacion}</p>}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </article>
        )}

        {/* Estado inicial sin ticket seleccionado (visible en escritorio) */}
        {!creating && !ticket && (
          <section className={`${card} hidden min-h-[420px] flex-col items-center justify-center p-10 text-center lg:flex`}>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100/90 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
              <FileText aria-hidden="true" className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-white">Selecciona un ticket</h2>
            <p className="mt-1 max-w-xs text-sm text-slate-500 dark:text-neutral-400">
              Elige una solicitud de la lista para ver su detalle y acciones, o registra una nueva.
            </p>
            <button
              type="button"
              className={`${button} mt-5 inline-flex min-h-10 items-center gap-2`}
              onClick={startNewRequest}
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              <span>Nueva solicitud</span>
            </button>
          </section>
        )}
      </div>

      <QrScannerModal
        isOpen={scanner}
        onClose={() => setScanner(false)}
        rawPayload
        onScanSuccess={value => {
          setQr(String(value));
          setScanner(false);
        }}
      />
      {showStats && ticket && <ClosedTicketStatsModal ticket={ticket} isPinned onClose={() => setShowStats(false)} />}
      {maintenanceEquipment && (
        <MaintenanceReportModal
          isOpen
          saveLabel="Guardar reporte y volver al ticket"
          equipment={maintenanceEquipment}
          currentUser={currentUser}
          onClose={() => setMaintenanceEquipment(null)}
          onSave={data =>
            run(async () => {
              const response = await fetch(toApiUrl('/api/mantenimientos/reporte'), {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...data, ticket_id: ticket.id }),
              });
              const result = await response.json();
              if (!response.ok) throw new Error(result.error || 'No fue posible guardar el mantenimiento.');
              setClosure(c => ({ ...c, mantenimiento_id: result.reporte.id }));
              setMaintenanceEquipment(null);
              setNotice('Mantenimiento vinculado al ticket. Ya puedes completar el cierre.');
            })
          }
        />
      )}
    </div>
  );
}
