import React, { useCallback, useEffect, useRef, useState } from 'react';
import { toApiUrl } from '../utils/apiBaseUrl';
import QrScannerModal from './pwa/QrScannerModal';
import MaintenanceReportModal from './MaintenanceReportModal';
import ClosedTicketStatsModal from './ClosedTicketStatsModal';
import TicketExplorerView from './TicketExplorerView';
import ticketMotives, { findTicketMotive, motiveValue } from '../utils/ticketMotives';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  BriefcaseBusiness,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronRight,
  CircleDot,
  ClipboardList,
  Clock,
  Download,
  FileCheck2,
  FilePenLine,
  FileText,
  Flag,
  Hash,
  History,
  Inbox,
  Link2,
  Mail,
  MessageSquareText,
  Monitor,
  Plus,
  Search,
  Send,
  SlidersHorizontal,
  User,
  UserCheck,
  UsersRound,
  X,
  XCircle,
} from 'lucide-react';

const field = 'w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-950 transition-colors placeholder:text-stone-400 focus:border-stone-950 focus:outline-none dark:border-neutral-700 dark:bg-[#1b1b1e] dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-[#FEC926]';
const primaryBtn = 'client-action inline-flex cursor-pointer items-center justify-center gap-2 rounded-md bg-[#FEC926] px-4 py-2 text-sm font-semibold text-neutral-950 disabled:cursor-not-allowed disabled:opacity-50 hover:bg-[#eab515]';
const darkBtn = 'client-action inline-flex cursor-pointer items-center justify-center gap-2 rounded-md bg-[#111112] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 hover:bg-stone-800 dark:bg-[#FEC926] dark:text-neutral-950 dark:hover:bg-[#eab515]';
const secondaryBtn = 'client-action inline-flex cursor-pointer items-center justify-center gap-2 rounded-md border border-stone-300 bg-transparent px-3.5 py-2 text-sm font-medium text-stone-800 disabled:cursor-not-allowed disabled:opacity-50 hover:bg-stone-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-white/[0.06]';

const stamp = date => date ? new Date(date).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : 'Pendiente';
const stateLabels = { nuevo: 'Nuevo', asignado: 'Asignado', abierto: 'Abierto', en_proceso: 'En proceso', cerrado: 'Cerrado', rechazado: 'Rechazado' };
const newForm = () => ({ para:'self',motivo_grupo:'',motivo_opcion:'',motivo_otro:'',observaciones:'',descripcion:'',prioridad:'baja',beneficiario_oid:'',beneficiario_empleado_id:'' });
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

function StatusIndicator({ estado, size = 'sm' }) {
  const iconSize = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4';
  const label = stateLabels[estado] || estado;
  if (estado === 'cerrado') {
    return (
      <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className={`${iconSize} shrink-0`} strokeWidth={1.75} aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  if (estado === 'en_proceso') {
    return (
      <span className="inline-flex items-center gap-1.5 font-medium text-blue-700 dark:text-blue-400">
        <CircleDot className={`${iconSize} shrink-0`} strokeWidth={1.75} aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  if (estado === 'rechazado') {
    return (
      <span className="inline-flex items-center gap-1.5 font-medium text-red-700 dark:text-red-400">
        <XCircle className={`${iconSize} shrink-0`} strokeWidth={1.75} aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 font-medium text-[#855C00] dark:text-[#FEC926]">
      <Clock className={`${iconSize} shrink-0`} strokeWidth={1.75} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

function PriorityIndicator({ prioridad, prefix = false }) {
  if (!prioridad) return null;
  const normalized = String(prioridad).toLowerCase();
  const tone = normalized === 'urgente'
    ? 'text-red-700 dark:text-red-400'
    : normalized === 'alta'
      ? 'text-orange-700 dark:text-orange-400'
      : normalized === 'media'
        ? 'text-[#855C00] dark:text-[#FEC926]'
        : 'text-stone-500 dark:text-neutral-400';

  return (
    <span className={`inline-flex items-center gap-1 capitalize ${tone}`}>
      <Flag className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <span>{prefix ? `Prioridad ${prioridad}` : prioridad}</span>
    </span>
  );
}

function RatingFaces({ value, onChange, legend, hideLegend = false }) {
  return (
    <fieldset className="space-y-2.5">
      <legend className={hideLegend ? 'sr-only' : 'text-sm font-semibold text-stone-900 dark:text-neutral-100'}>
        {legend}
      </legend>
      <div className="ticket-rating-grid" role="radiogroup" aria-label={legend}>
        {ratingOptions.map(option => {
          const active = String(value) === String(option.value);
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={`${option.value} de 5: ${option.label}`}
              className={`client-action ticket-rating-btn cursor-pointer rounded-md border px-3 py-2 transition-colors ${
                active
                  ? 'border-stone-950 bg-[#FAF7EA] dark:border-[#FEC926] dark:bg-[#FEC926]/10'
                  : 'border-stone-200 bg-white hover:border-stone-400 dark:border-neutral-800 dark:bg-[#1b1b1e] dark:hover:border-neutral-600'
              }`}
              onClick={() => onChange(String(option.value))}
            >
              <span className="shrink-0 text-xl leading-none" aria-hidden="true">{option.face}</span>
              <span className="text-xs font-medium leading-tight text-stone-700 dark:text-neutral-300">{option.label}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function PropertyRow({ icon: Icon, label, children }) {
  return (
    <div className="flex items-start gap-2.5 py-2.5 min-[1360px]:first:pt-0 min-[1360px]:last:pb-0">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <dt className="text-xs text-stone-500 dark:text-neutral-400">{label}</dt>
        <dd className="mt-0.5 min-w-0 text-sm font-medium text-stone-950 dark:text-neutral-100">{children}</dd>
      </div>
    </div>
  );
}

function OverviewTicketRow({ ticket: item, onOpen, showTechnician = false }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(item.id)}
      className="group flex w-full cursor-pointer items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-stone-50/90 dark:hover:bg-white/[0.025] px-2 -mx-2 rounded-md"
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px]">
          <span className="font-mono text-stone-500 dark:text-neutral-400">{item.folio}</span>
          <StatusIndicator estado={item.estado} size="sm" />
          <PriorityIndicator prioridad={item.prioridad} />
        </div>
        <p className="mt-1 truncate text-sm font-medium text-stone-950 dark:text-white">
          {motiveLabel(item)}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-stone-500 dark:text-neutral-400">
          <span className="inline-flex min-w-0 items-center gap-1 truncate">
            <User className="h-3 w-3 shrink-0 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate">{item.solicitante_nombre}</span>
          </span>
          {showTechnician && (
            <span className="truncate text-stone-400 dark:text-neutral-500">
              · {item.tecnico_nombre || 'Sin asignar'}
            </span>
          )}
        </p>
      </div>
      <ChevronRight
        className="h-4 w-4 shrink-0 text-stone-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-stone-600 dark:text-neutral-600 dark:group-hover:text-neutral-300"
        strokeWidth={1.75}
        aria-hidden="true"
      />
    </button>
  );
}

export default function HelpdeskBoard({
  token,
  currentUser,
  onlyAssigned = false,
  embedded = false,
  title,
  initialCreating,
  onCreatingChange,
  onTicketsCountChange,
}) {
  const isStaff = ['admin', 'supervisor', 'tecnico'].includes(currentUser?.role);
  const isManager = ['admin', 'supervisor'].includes(currentUser?.role);
  const [tickets, setTickets] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [operators, setOperators] = useState([]);
  const [summary, setSummary] = useState(null);
  const [activeSnapshot, setActiveSnapshot] = useState([]);
  const [overviewFilter, setOverviewFilter] = useState('todos');
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(() => (
    typeof initialCreating === 'boolean' ? initialCreating : !isStaff
  ));
  const [form, setForm] = useState(newForm);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [selected, setSelected] = useState(null);
  const [searchingPeople, setSearchingPeople] = useState(false);
  const [peopleError, setPeopleError] = useState('');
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
  const companyStorageKey = `mesa_ticket_empresa_${currentUser?.id || currentUser?.object_id || 'usuario'}`;
  const [documentCompany, setDocumentCompany] = useState(() => {
    try { return localStorage.getItem(companyStorageKey) === 'MCCLICK' ? 'MCCLICK' : 'ITZAMNA'; } catch { return 'ITZAMNA'; }
  });
  const [closure, setClosure] = useState({ diagnostico: '', solucion: '', observaciones: '', mantenimiento_id: '', calificacion: '' });
  const [closureRatingEnabled, setClosureRatingEnabled] = useState(false);
  const [rating, setRating] = useState('');
  const [maintenanceEquipment, setMaintenanceEquipment] = useState(null);
  const [showStats, setShowStats] = useState(false);
  const [viewMode, setViewMode] = useState('board'); // 'board' | 'explorer' (solo staff)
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
    if (onTicketsCountChange) {
      const activeCount = list.filter(t => !['cerrado', 'rechazado'].includes(t.estado)).length;
      onTicketsCountChange(activeCount);
    }
    setHasMore(last.length === 100);
    if (isStaff) {
      const needsActiveFetch = !(filter === 'activos' && !search.trim() && !onlyAssigned);
      const [opsResult, summaryResult, activeResult] = await Promise.allSettled([
        api('/responsables'),
        api('/resumen'),
        needsActiveFetch ? api('/tickets?estado=activos') : Promise.resolve(list),
      ]);
      if (generation !== refreshGeneration.current) return;
      if (opsResult.status === 'fulfilled' && Array.isArray(opsResult.value)) {
        setOperators(opsResult.value);
      }
      if (summaryResult.status === 'fulfilled' && summaryResult.value) {
        setSummary(summaryResult.value);
      }
      if (activeResult.status === 'fulfilled' && Array.isArray(activeResult.value)) {
        setActiveSnapshot(activeResult.value);
      }
    }
    if (active.current) setTicket(await api(`/tickets/${active.current}`));
  }, [api, isStaff, pages, search, filter, onlyAssigned, onTicketsCountChange]);

  useEffect(() => {
    onCreatingChange?.(creating);
  }, [creating, onCreatingChange]);

  useEffect(() => {
    setOverviewFilter('todos');
  }, [onlyAssigned]);

  useEffect(() => {
    const first = setTimeout(() => refresh().catch(e => setError(e.message)), 200);
    const timer = setInterval(() => refresh().catch(() => {}), 15000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [refresh]);

  useEffect(() => {
    if (!creating || form.para !== 'other' || selected || query.trim().length < 2) {
      setResults([]);
      setSearchingPeople(false);
      setPeopleError('');
      return undefined;
    }
    const controller = new AbortController();
    setSearchingPeople(true);
    setPeopleError('');
    const timer = setTimeout(() => {
      api(`/personas?q=${encodeURIComponent(query)}`, { signal: controller.signal })
        .then(data => {
          setResults(Array.isArray(data) ? data : []);
          setSearchingPeople(false);
        })
        .catch(e => {
          if (e.name !== 'AbortError') {
            setPeopleError(e.message || 'No se pudo consultar el directorio.');
            setSearchingPeople(false);
          }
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
    setClosureRatingEnabled(false);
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
    setViewMode('board');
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
      const updated = await action('equipo', noEquipment ? { no_aplica: true, motivo: 'No requiere equipo físico' } : { qr, justificacion: justification });
      setTicket(await api(`/tickets/${updated.id}`));
      setQr('');
      setNotice('Asociación registrada. La asignación del inventario se conserva.');
    });
  }

  function toggleNoEquipment(event) {
    const checked = event.target.checked;
    setNoEquipment(checked);
    if (checked && !ticket?.sin_equipo_motivo) {
      setBusy(true);
      setError('');
      action('equipo', { no_aplica: true, motivo: 'No requiere equipo físico' })
        .then(updated => { setTicket(updated); setNotice('Registrado: esta solicitud no requiere equipo físico.'); })
        .catch(error => setError(error.message || 'No fue posible registrar la opción.'))
        .finally(() => setBusy(false));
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
  const boardTitle = title || (isStaff ? (onlyAssigned ? 'Mis tickets' : 'Mesa de trabajo') : 'Mis solicitudes');
  const showDetailOnMobile = Boolean(creating || ticket);

  const staffScopedActive = onlyAssigned
    ? activeSnapshot.filter(t => Number(t.tecnico_id) === Number(currentUser?.id))
    : activeSnapshot;
  const openQueueTickets = staffScopedActive.filter(t => ['nuevo', 'abierto', 'asignado'].includes(t.estado));
  const inProgressTickets = staffScopedActive.filter(t => t.estado === 'en_proceso');
  const myAssignedTickets = activeSnapshot.filter(t => Number(t.tecnico_id) === Number(currentUser?.id));
  const unassignedTickets = activeSnapshot.filter(t => !t.tecnico_id);
  const highPriorityTickets = staffScopedActive.filter(t =>
    ['alta', 'urgente', 'critica'].includes(String(t.prioridad || '').toLowerCase())
  );

  const totalActiveCount = onlyAssigned ? myAssignedTickets.length : (summary?.activos ?? activeSnapshot.length);
  const openPendingCount = openQueueTickets.length;
  const inProgressCount = inProgressTickets.length;
  const myAssignedCount = summary?.mios ?? myAssignedTickets.length;
  const unassignedCount = unassignedTickets.length;
  const progressBase = Math.max(openPendingCount + inProgressCount, 1);
  const openPct = Math.round((openPendingCount / progressBase) * 100);
  const inProgressPct = openPendingCount + inProgressCount > 0 ? 100 - openPct : 0;

  const toggleOverviewFilter = (key) => {
    setOverviewFilter(prev => (prev === key ? 'todos' : key));
  };

  const focusedOverviewConfig = {
    abiertos: {
      title: 'Tickets abiertos',
      icon: Inbox,
      iconClass: 'text-stone-500 dark:text-neutral-400',
      items: openQueueTickets,
      emptyText: 'No hay tickets abiertos pendientes de iniciar.',
      showTechnician: !onlyAssigned,
    },
    en_proceso: {
      title: 'Tickets en proceso',
      icon: CircleDot,
      iconClass: 'text-blue-600 dark:text-blue-400',
      items: inProgressTickets,
      emptyText: 'No hay tickets en atención en este momento.',
      showTechnician: !onlyAssigned,
    },
    mios: {
      title: 'Asignados a mí',
      icon: UserCheck,
      iconClass: 'text-[#855C00] dark:text-[#FEC926]',
      items: myAssignedTickets,
      emptyText: 'No tienes tickets activos asignados por el momento.',
      showTechnician: false,
    },
    sin_asignar: {
      title: 'Tickets sin asignar',
      icon: AlertCircle,
      iconClass: 'text-amber-600 dark:text-amber-400',
      items: unassignedTickets,
      emptyText: 'Todos los tickets activos ya tienen un responsable asignado.',
      showTechnician: false,
    },
    alta: {
      title: 'Prioridad alta o urgente',
      icon: Flag,
      iconClass: 'text-orange-600 dark:text-orange-400',
      items: highPriorityTickets,
      emptyText: 'No tienes tickets activos de prioridad alta o urgente.',
      showTechnician: !onlyAssigned,
    },
  }[overviewFilter] || null;

  return (
    <div
      className={`helpdesk-shell client-portal-reveal w-full space-y-4 text-stone-900 dark:text-neutral-100 ${
        embedded ? '' : 'mx-auto max-w-[1680px] px-3 py-3 sm:px-5 sm:py-4 lg:px-6 lg:py-5'
      }`}
    >
      {error && (
        <div
          role="alert"
          aria-live="assertive"
          className="flex items-start justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-200"
        >
          <span className="min-w-0 break-words">{error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            aria-label="Cerrar error"
            className="shrink-0 cursor-pointer rounded p-0.5 opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start justify-between gap-3 rounded-md border border-amber-200 bg-[#FFFDF4] px-4 py-2.5 text-sm text-stone-900 dark:border-amber-500/30 dark:bg-[#19160E] dark:text-amber-100"
        >
          <span className="min-w-0 break-words">{notice}</span>
          <button
            type="button"
            onClick={() => setNotice('')}
            aria-label="Cerrar aviso"
            className="shrink-0 cursor-pointer rounded p-0.5 opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Selector de sección para personal TI (Mesa de trabajo vs Consulta y filtros) */}
      {isStaff && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 dark:border-neutral-800">
          <div role="tablist" aria-label="Vistas de Mesa de Ayuda" className="flex items-center gap-6">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'board'}
              onClick={() => setViewMode('board')}
              className={`relative inline-flex cursor-pointer items-center gap-2 pb-3 text-sm transition-colors focus:outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-[#FEC926]/70 ${
                viewMode === 'board'
                  ? 'font-semibold text-stone-950 dark:text-white'
                  : 'font-medium text-stone-500 hover:text-stone-900 dark:text-neutral-400 dark:hover:text-neutral-200'
              }`}
            >
              <Inbox className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Mesa de trabajo</span>
              {summary?.activos > 0 && (
                <span className="font-mono text-xs tabular-nums text-stone-400 dark:text-neutral-500">
                  {summary.activos}
                </span>
              )}
              {viewMode === 'board' && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#FEC926]" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'explorer'}
              onClick={() => setViewMode('explorer')}
              className={`relative inline-flex cursor-pointer items-center gap-2 pb-3 text-sm transition-colors focus:outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-[#FEC926]/70 ${
                viewMode === 'explorer'
                  ? 'font-semibold text-stone-950 dark:text-white'
                  : 'font-medium text-stone-500 hover:text-stone-900 dark:text-neutral-400 dark:hover:text-neutral-200'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Consulta y filtros</span>
              {viewMode === 'explorer' && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#FEC926]" aria-hidden="true" />
              )}
            </button>
          </div>

          {viewMode === 'explorer' && (
            <button
              type="button"
              onClick={startNewRequest}
              className="mb-2 inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-[#FEC926] px-3 py-1.5 text-xs font-semibold text-neutral-950 transition-colors hover:bg-[#eab515]"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
              <span>Nueva solicitud</span>
            </button>
          )}
        </div>
      )}

      {isStaff && viewMode === 'explorer' ? (
        <TicketExplorerView
          token={token}
          operators={operators}
          onOpenTicket={(id) => {
            setViewMode('board');
            open(id);
          }}
          onDownloadPdf={(row) =>
            run(async () => {
              const res = await api(`/tickets/${row.id}/pdf`, { pdf: true });
              const blob = await res.blob();
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = `${(row.folio || `ticket-${row.id}`).replace(/[^A-Za-z0-9_-]/g, '')}.pdf`;
              link.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            })
          }
        />
      ) : (
      /* Marco arquitectónico unificado: bandeja izquierda + documento central + panel lateral según ancho real */
      <div className="helpdesk-frame rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416]">
        {/* Panel izquierdo: Bandeja de tickets */}
        <aside
          aria-label="Lista de tickets"
          data-mobile-hidden={showDetailOnMobile ? 'true' : 'false'}
          className="helpdesk-queue flex flex-col"
        >
          {/* Cabecera compacta de la bandeja */}
          <div className="flex items-center justify-between gap-3 border-b border-stone-200 px-4 py-3.5 dark:border-neutral-800">
            <div className="flex min-w-0 items-baseline gap-2">
              <h1 className="truncate text-[15px] font-semibold tracking-tight text-stone-950 dark:text-white">
                {boardTitle}
              </h1>
              <span className="font-mono text-xs tabular-nums text-stone-400 dark:text-neutral-500">
                {visible.length}
              </span>
            </div>

            <button
              type="button"
              onClick={startNewRequest}
              className="client-action inline-flex !min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md bg-[#FEC926] px-3 py-1.5 text-xs font-semibold text-neutral-950 hover:bg-[#eab515]"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
              <span>Nueva solicitud</span>
            </button>
          </div>

          {/* Buscador integrado */}
          <div className="border-b border-stone-200 px-4 py-2.5 dark:border-neutral-800">
            <div className="relative">
              <Search
                aria-hidden="true"
                strokeWidth={1.75}
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400"
              />
              <input
                aria-label="Buscar solicitudes"
                maxLength={100}
                className={`w-full rounded-md border border-stone-200 bg-stone-50/70 py-1.5 pl-8 text-sm text-stone-900 outline-none transition-colors placeholder:text-stone-400 focus:border-stone-400 focus:bg-white dark:border-neutral-800 dark:bg-[#1b1b1e] dark:text-white dark:focus:border-neutral-600 ${
                  search ? 'pr-8' : 'pr-3'
                }`}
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
                  className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-stone-400 hover:text-stone-700 dark:hover:text-neutral-200"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Filtro por estado con subrayado limpio (sin etiquetas/pastillas) */}
          <div
            role="group"
            aria-label="Filtrar tickets por estado"
            className="grid grid-cols-3 border-b border-stone-200 px-2 dark:border-neutral-800"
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
                  className={`relative cursor-pointer py-2.5 text-xs transition-colors ${
                    isSelected
                      ? 'font-semibold text-stone-950 dark:text-white'
                      : 'font-normal text-stone-500 hover:text-stone-800 dark:text-neutral-400 dark:hover:text-neutral-200'
                  }`}
                >
                  {option.label}
                  {isSelected && (
                    <span
                      className="absolute inset-x-3 bottom-0 h-[2px] bg-stone-950 dark:bg-[#FEC926]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Lista de filas separadas por líneas finas */}
          <div className="flex-1 divide-y divide-stone-100 overflow-y-auto dark:divide-neutral-800/80">
            {!loaded && !visible.length && (
              <div className="space-y-3 p-4" aria-busy="true">
                <div className="h-16 animate-pulse rounded bg-stone-100 dark:bg-neutral-900" />
                <div className="h-16 animate-pulse rounded bg-stone-100 dark:bg-neutral-900" />
                <div className="h-16 animate-pulse rounded bg-stone-100 dark:bg-neutral-900" />
              </div>
            )}

            {visible.map(t => {
              const isSelected = ticket?.id === t.id && !creating;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => open(t.id)}
                  className={`client-list-item block w-full cursor-pointer border-l-[3px] px-4 py-3.5 text-left ${
                    isSelected
                      ? 'border-l-[#FEC926] bg-[#FAF8F0] dark:bg-white/[0.04]'
                      : 'border-l-transparent bg-transparent hover:bg-stone-50 dark:hover:bg-white/[0.025]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate font-mono text-stone-500 dark:text-neutral-400">
                      {t.folio}
                    </span>
                    <StatusIndicator estado={t.estado} size="sm" />
                  </div>

                  <h2 className="mt-1.5 line-clamp-2 text-[14px] font-semibold leading-snug text-stone-950 dark:text-white">
                    {motiveLabel(t)}
                  </h2>

                  <div className="mt-2 flex items-center justify-between gap-2 text-xs text-stone-600 dark:text-neutral-400">
                    <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                      <User className="h-3.5 w-3.5 shrink-0 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
                      <span className="truncate">{t.solicitante_nombre}</span>
                    </span>
                    <PriorityIndicator prioridad={t.prioridad} />
                  </div>

                  <p className="mt-1 truncate pl-5 text-[11px] text-stone-400 dark:text-neutral-500">
                    {[t.area_afectada, t.tecnico_nombre || 'Sin asignar'].filter(Boolean).join(' · ')}
                  </p>
                </button>
              );
            })}

            {loaded && !visible.length && (
              <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                <Inbox className="h-6 w-6 text-stone-400 dark:text-neutral-600" strokeWidth={1.5} aria-hidden="true" />
                <p className="mt-2.5 text-sm font-medium text-stone-700 dark:text-neutral-300">
                  No hay tickets en esta vista
                </p>
                <p className="mt-1 text-xs text-stone-500 dark:text-neutral-500">
                  Cambia el filtro o registra una nueva solicitud.
                </p>
              </div>
            )}

            {hasMore && (
              <div className="p-3">
                <button
                  type="button"
                  disabled={busy}
                  className={`${secondaryBtn} w-full`}
                  onClick={() => setPages(n => n + 1)}
                >
                  Cargar más
                </button>
              </div>
            )}
          </div>
        </aside>

        {/* Área principal derecha: Crear solicitud */}
        {creating && (
          <section className="ticket-canvas helpdesk-main-pane min-w-0 flex-1 px-4 py-5 sm:px-6 sm:py-6 md:px-8 lg:px-10">
            <div className="mx-auto max-w-3xl space-y-6">
              <button
                type="button"
                onClick={backToList}
                className="helpdesk-mobile-back cursor-pointer items-center gap-1.5 text-xs font-medium text-stone-600 hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Volver a tickets ({visible.length})</span>
              </button>

              <header className="flex flex-col gap-4 border-b border-stone-200 pb-4 dark:border-neutral-800 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="text-xl font-semibold tracking-tight text-stone-950 dark:text-white">
                    Nueva solicitud
                  </h2>
                </div>

                {/* Selector de destinatario por pestaña limpia */}
                <div
                  role="radiogroup"
                  aria-label="Destinatario de la solicitud"
                  className="inline-flex items-center gap-4 border-b border-stone-200 dark:border-neutral-800 sm:border-b-0"
                >
                  <label
                    className={`relative inline-flex cursor-pointer items-center gap-1.5 pb-1.5 text-sm transition-colors ${
                      form.para === 'self'
                        ? 'font-semibold text-stone-950 dark:text-white'
                        : 'text-stone-500 hover:text-stone-800 dark:text-neutral-400'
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
                        update('beneficiario_empleado_id', '');
                        setSelected(null);
                      }}
                    />
                    <User className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    <span>Para mí</span>
                    {form.para === 'self' && (
                      <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#FEC926]" aria-hidden="true" />
                    )}
                  </label>

                  <label
                    className={`relative inline-flex cursor-pointer items-center gap-1.5 pb-1.5 text-sm transition-colors ${
                      form.para === 'other'
                        ? 'font-semibold text-stone-950 dark:text-white'
                        : 'text-stone-500 hover:text-stone-800 dark:text-neutral-400'
                    }`}
                  >
                    <input
                      className="sr-only"
                      type="radio"
                      name="para"
                      checked={form.para === 'other'}
                      onChange={() => update('para', 'other')}
                    />
                    <UsersRound className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    <span>Para otra persona</span>
                    {form.para === 'other' && (
                      <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#FEC926]" aria-hidden="true" />
                    )}
                  </label>
                </div>
              </header>

              <form onSubmit={submit} className="space-y-5">
                {form.para === 'other' && (
                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-stone-800 dark:text-neutral-200">
                      Buscar persona por nombre o correo
                      <input
                        aria-label="Buscar persona por nombre o correo"
                        className={`${field} mt-1.5`}
                        value={query}
                        placeholder="Nombre completo o correo corporativo..."
                        onChange={e => {
                          setQuery(e.target.value);
                          setSelected(null);
                          update('beneficiario_oid', '');
                          update('beneficiario_empleado_id', '');
                        }}
                        maxLength={100}
                      />
                    </label>
                    {searchingPeople && (
                      <p className="text-xs text-stone-500">Buscando en el directorio…</p>
                    )}
                    {peopleError && (
                      <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-700">
                        {peopleError}
                      </p>
                    )}
                    {!!results.length && (
                      <ul
                        className="max-h-60 divide-y divide-stone-100 overflow-y-auto rounded-md border border-stone-200 bg-white dark:divide-neutral-800 dark:border-neutral-700 dark:bg-[#1b1b1e]"
                        aria-label="Personas del directorio"
                      >
                        {results.map(p => (
                          <li key={p.object_id || `emp-${p.empleado_id}`}>
                            <button
                              type="button"
                              className="w-full cursor-pointer px-3.5 py-2.5 text-left text-sm transition-colors hover:bg-stone-50 dark:hover:bg-white/[0.04]"
                              onClick={() => {
                                setSelected(p);
                                setQuery(p.nombre);
                                update('beneficiario_oid', p.object_id || '');
                                update('beneficiario_empleado_id', p.empleado_id || '');
                                setResults([]);
                              }}
                            >
                              <span className="font-medium text-stone-950 dark:text-white">{p.nombre}</span>{' '}
                              <span className="wrap-anywhere text-xs text-stone-500">· {p.email || 'Sin correo'}{p.area ? ` · ${p.area}` : ''}{p.puesto ? ` · ${p.puesto}` : ''}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {!searchingPeople && !peopleError && !selected && query.trim().length >= 2 && !results.length && (
                      <p className="text-xs text-stone-500">
                        Selecciona una persona del directorio. Si no aparece, verifica el nombre o correo.
                      </p>
                    )}
                  </div>
                )}

                {/* Resumen plano de persona atendida (sin cajas pesadas) */}
                <div className="border-y border-stone-200 py-3.5 dark:border-neutral-800">
                  <div className="grid grid-cols-1 gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
                    <div className="flex min-w-0 items-center gap-2 text-sm sm:col-span-2">
                      <User className="h-4 w-4 shrink-0 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                      <span className="text-stone-500">Persona atendida:</span>
                      <span className="truncate font-semibold text-stone-950 dark:text-white">
                        {subject?.nombre || 'Pendiente de seleccionar'}
                      </span>
                    </div>
                    <div className="flex min-w-0 items-center gap-2 text-stone-600 dark:text-neutral-300">
                      <Mail className="h-3.5 w-3.5 shrink-0 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                      <span className="wrap-anywhere">{subject?.email || 'Sin correo disponible'}</span>
                    </div>
                    <div className="flex min-w-0 items-center gap-2 text-stone-600 dark:text-neutral-300">
                      <Building2 className="h-3.5 w-3.5 shrink-0 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                      <span className="truncate">Departamento: {subject?.area || 'Sin dato'}</span>
                    </div>
                    <div className="flex min-w-0 items-center gap-2 text-stone-600 dark:text-neutral-300">
                      <BriefcaseBusiness className="h-3.5 w-3.5 shrink-0 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                      <span className="truncate">Puesto: {subject?.puesto || 'Sin dato'}</span>
                    </div>
                    <div className="flex min-w-0 items-center gap-2 text-stone-600 dark:text-neutral-300">
                      <Building2 className="h-3.5 w-3.5 shrink-0 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                      <span className="truncate">Empresa: {subject?.empresa || 'Sin dato'}</span>
                    </div>
                  </div>
                </div>

                <div className="ticket-form-asym">
                  <label className="block text-sm font-medium text-stone-800 dark:text-neutral-200">
                    Motivo
                    <select
                      required
                      className={`${field} mt-1.5`}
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

                  <label className="block text-sm font-medium text-stone-800 dark:text-neutral-200">
                    Prioridad
                    <select
                      className={`${field} mt-1.5 capitalize`}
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
                  <label className="block text-sm font-medium text-stone-800 dark:text-neutral-200">
                    Otros / motivo registrado:
                    <input
                      required
                      minLength={3}
                      maxLength={1000}
                      className={`${field} mt-1.5`}
                      value={form.motivo_otro}
                      onChange={e => update('motivo_otro', e.target.value)}
                      placeholder="Especifica el motivo"
                    />
                  </label>
                )}

                <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-stone-800 dark:text-neutral-200">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-stone-300 text-stone-950 focus:ring-[#FEC926]"
                    checked={observationsEnabled}
                    onChange={e => {
                      setObservationsEnabled(e.target.checked);
                      if (!e.target.checked) update('observaciones', '');
                    }}
                  />
                  <span>
                    Agregar observaciones <span className="font-normal text-stone-500">(opcional)</span>
                  </span>
                </label>

                {observationsEnabled && (
                  <label className="block text-sm font-medium text-stone-800 dark:text-neutral-200">
                    Observaciones
                    <textarea
                      maxLength={12000}
                      rows={3}
                      className={`${field} mt-1.5 resize-y`}
                      value={form.observaciones}
                      onChange={e => update('observaciones', e.target.value)}
                      placeholder="Agrega información adicional de la solicitud"
                    />
                  </label>
                )}

                <label className="block text-sm font-medium text-stone-800 dark:text-neutral-200">
                  Descripción
                  <textarea
                    required
                    minLength={10}
                    maxLength={12000}
                    rows={4}
                    className={`${field} mt-1.5 resize-y`}
                    value={form.descripcion}
                    onChange={e => update('descripcion', e.target.value)}
                    placeholder="Describe brevemente el problema o requerimiento"
                  />
                </label>

                <footer className="flex flex-wrap justify-end gap-2.5 border-t border-stone-200 pt-4 dark:border-neutral-800">
                  <button
                    type="button"
                    className={secondaryBtn}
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
                    className={primaryBtn}
                    disabled={busy || (form.para === 'other' && !selected)}
                  >
                    <Send aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
                    <span>Enviar solicitud</span>
                  </button>
                </footer>
              </form>
            </div>
          </section>
        )}

        {/* Área principal derecha: Documento del ticket + Panel de propiedades */}
        {ticket && !creating && (
          <div className="helpdesk-detail-split helpdesk-main-pane">
            {/* Documento central */}
            <article className="ticket-canvas min-w-0 flex-1 space-y-6 px-4 py-5 sm:px-6 sm:py-6 md:px-8">
              <button
                type="button"
                onClick={backToList}
                className="helpdesk-mobile-back cursor-pointer items-center gap-1.5 text-xs font-medium text-stone-600 hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Volver a la lista</span>
              </button>

              {/* Cabecera editorial sin etiquetas ni pastillas */}
              <header className="space-y-3 border-b border-stone-200 pb-5 dark:border-neutral-800">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                  <span className="inline-flex items-center gap-1 font-mono font-medium text-stone-600 dark:text-neutral-400">
                    <Hash className="h-3.5 w-3.5 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                    {ticket.folio}
                  </span>
                  <StatusIndicator estado={ticket.estado} size="md" />
                  <PriorityIndicator prioridad={ticket.prioridad} prefix />
                </div>

                <h2 className="break-words text-2xl font-semibold tracking-tight text-stone-950 [text-wrap:balance] dark:text-white">
                  {motiveLabel(ticket)}
                </h2>
              </header>

              {/* Contenido del reporte: lectura directa sin recuadros anidados */}
              <div className="max-w-[68ch] space-y-5">
                <section className="space-y-1.5">
                  <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500 dark:text-neutral-400">
                    <FileText className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Descripción</span>
                  </h3>
                  <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed text-stone-800 dark:text-neutral-200">
                    {ticket.descripcion_problema}
                  </p>
                </section>

                {ticket.observaciones_solicitante && (
                  <section className="space-y-1.5 border-l-2 border-[#FEC926] pl-4">
                    <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500 dark:text-neutral-400">
                      <MessageSquareText className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Observaciones del solicitante</span>
                    </h3>
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-stone-700 dark:text-neutral-300">
                      {ticket.observaciones_solicitante}
                    </p>
                  </section>
                )}
              </div>

              {/* Asignación y atención (solo si existen acciones disponibles) */}
              {showAssignmentSection && (
                <section className="space-y-3 border-t border-stone-200 pt-6 dark:border-neutral-800">
                  <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-stone-950 dark:text-white">
                    <UserCheck className="h-4 w-4 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                    <span>Asignación y atención</span>
                  </h3>

                  {isManager ? (
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                      <label className="block max-w-sm flex-1 text-sm font-medium text-stone-700 dark:text-neutral-300">
                        Responsable
                        <select
                          className={`${field} mt-1.5`}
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
                          className={secondaryBtn}
                          disabled={busy || !assignee}
                          onClick={() => run(() => action('asignar', { responsable_id: Number(assignee) }))}
                        >
                          Asignar responsable
                        </button>
                        {!ticket.tecnico_id && (
                          <button
                            type="button"
                            className={primaryBtn}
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
                          className={primaryBtn}
                          disabled={busy}
                          onClick={() => run(() => action('asignar', { responsable_id: currentUser.id }))}
                        >
                          Tomar ticket
                        </button>
                      )}
                      {Number(ticket.tecnico_id) === Number(currentUser.id) && ['asignado', 'abierto'].includes(ticket.estado) && (
                        <button
                          type="button"
                          className={primaryBtn}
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
                        className={primaryBtn}
                        disabled={busy}
                        onClick={() => run(() => action('iniciar'))}
                      >
                        Iniciar atención
                      </button>
                    </div>
                  )}
                </section>
              )}

              {/* Equipo y cierre del ticket */}
              {work && ticket.estado === 'en_proceso' && (
                <>
                  <section className="space-y-4 border-t border-stone-200 pt-6 dark:border-neutral-800">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-stone-950 dark:text-white">
                        <Monitor className="h-4 w-4 text-stone-500 dark:text-neutral-400" strokeWidth={1.75} aria-hidden="true" />
                        <span>Equipo vinculado</span>
                      </h3>

                      <label className="inline-flex cursor-pointer items-center gap-2.5 text-xs font-medium text-stone-700 select-none dark:text-neutral-300">
                        <span className="relative inline-flex shrink-0 items-center">
                          <input
                            type="checkbox"
                            role="switch"
                            aria-checked={noEquipment}
                            className="peer sr-only"
                            checked={noEquipment}
                            disabled={busy}
                            onChange={toggleNoEquipment}
                          />
                          <span
                            aria-hidden="true"
                            className="h-5 w-9 rounded-full bg-stone-300 transition-colors duration-150 peer-checked:bg-[#FEC926] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#c68a1d] peer-disabled:opacity-50 dark:bg-neutral-700"
                          />
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-150 peer-checked:translate-x-4 peer-checked:bg-neutral-950"
                          />
                        </span>
                        <span>No aplica equipo</span>
                      </label>
                    </div>

                    {ticket.equipo_id ? (
                      <div className="rounded-md border border-stone-200/90 bg-stone-50/70 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/50">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-xs font-semibold text-stone-950 dark:text-white">
                            <span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />
                            <span className="font-mono">{ticket.equipo_detalle?.hostname || 'Sin hostname'}</span>
                          </span>
                          <span className="font-mono text-[11px] text-stone-500 dark:text-neutral-400">
                            S/N: {ticket.equipo_detalle?.serial || 'Sin dato'}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-stone-600 dark:text-neutral-400">
                          {[ticket.equipo_detalle?.marca, ticket.equipo_detalle?.modelo].filter(Boolean).join(' ') || 'Sin marca / modelo'}
                        </p>
                      </div>
                    ) : (
                      <p className="break-words text-xs text-stone-500 dark:text-neutral-400">
                        {ticket.sin_equipo_motivo
                          ? `No aplica equipo: ${ticket.sin_equipo_motivo}`
                          : 'Escanea el QR o escribe el número de serie para vincular el activo a esta solicitud.'}
                      </p>
                    )}

                    {noEquipment ? (
                      <p className="text-xs text-stone-500 dark:text-neutral-400">
                        Se registrará automáticamente que esta solicitud no requiere equipo físico.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        <label className="block text-xs font-medium text-stone-700 dark:text-neutral-300">
                          QR del equipo o número de serie
                        </label>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                          <input
                            aria-label="QR del equipo o número de serie"
                            className={`${field} flex-1`}
                            value={qr}
                            onChange={e => setQr(e.target.value)}
                            placeholder="Escanea el QR o escribe el número de serie"
                          />
                          <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
                            <button
                              type="button"
                              className={`${secondaryBtn} whitespace-nowrap`}
                              onClick={() => setScanner(true)}
                            >
                              <Camera className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                              <span>Escanear QR</span>
                            </button>
                            <button
                              type="button"
                              className={`${primaryBtn} whitespace-nowrap`}
                              disabled={busy || !qr.trim()}
                              onClick={associate}
                            >
                              <Link2 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                              <span>Asociar</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {ticket.equipo_id && ticket.equipo_qr && !ticket.mantenimiento_id && (
                      <div className="flex flex-col justify-between gap-3 rounded-md border border-stone-200/90 bg-white p-3.5 dark:border-neutral-800 dark:bg-[#141416] sm:flex-row sm:items-center">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#111112] text-[#FEC926] dark:bg-[#FEC926]/15">
                            <ClipboardList className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-stone-950 dark:text-white">
                              Reporte de mantenimiento (SGI R2PTI1)
                            </p>
                            <p className="text-[11px] text-stone-500 dark:text-neutral-400">
                              Checklist operativo, insumos, evidencias y firma
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          className={`${primaryBtn} w-full shrink-0 sm:w-auto`}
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
                          <ClipboardList className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                          <span>Registrar reporte</span>
                        </button>
                      </div>
                    )}

                    {ticket.mantenimiento_id && (
                      <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <span>Mantenimiento vinculado: #{ticket.mantenimiento_id}</span>
                      </p>
                    )}
                  </section>

                  <section className="space-y-4 border-t border-stone-200 pt-6 dark:border-neutral-800">
                    <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-stone-950 dark:text-white">
                      <FileCheck2 className="h-4 w-4 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                      <span>Cierre del ticket</span>
                    </h3>

                    <form
                      className="space-y-4"
                      onSubmit={e => {
                        e.preventDefault();
                        run(async () => {
                          const result = await action('cerrar', {
                            ...closure,
                            calificacion: closureRatingEnabled ? closure.calificacion : '',
                            proyecto_nombre: projectName,
                            empresa_documento: documentCompany,
                          });
                          setNotice(
                            result.documento_estado === 'listo'
                              ? 'Ticket cerrado. El PDF está listo para descargar.'
                              : 'Ticket cerrado e historial conservado. La generación del PDF falló; usa Descargar PDF para reintentarlo.'
                          );
                        });
                      }}
                    >
                      <div className="ticket-form-2col">
                        <label className="block text-sm font-medium text-stone-700 dark:text-neutral-300">
                          Diagnóstico
                          <textarea
                            required
                            minLength={5}
                            maxLength={12000}
                            rows={3}
                            className={`${field} mt-1.5 resize-y`}
                            value={closure.diagnostico}
                            onChange={e => setClosure(c => ({ ...c, diagnostico: e.target.value }))}
                          />
                        </label>
                        <label className="block text-sm font-medium text-stone-700 dark:text-neutral-300">
                          Solución
                          <textarea
                            required
                            minLength={5}
                            maxLength={12000}
                            rows={3}
                            className={`${field} mt-1.5 resize-y`}
                            value={closure.solucion}
                            onChange={e => setClosure(c => ({ ...c, solucion: e.target.value }))}
                          />
                        </label>
                      </div>

                      <div className="ticket-form-asym items-stretch">
                        <label className="flex flex-col text-sm font-medium text-stone-700 dark:text-neutral-300">
                          Observaciones
                          <textarea
                            maxLength={12000}
                            rows={4}
                            className={`${field} mt-1.5 flex-1 min-h-[112px] resize-y`}
                            value={closure.observaciones}
                            onChange={e => setClosure(c => ({ ...c, observaciones: e.target.value }))}
                          />
                        </label>

                        <div className="flex flex-col gap-3.5">
                          <label className="block text-sm font-medium text-stone-700 dark:text-neutral-300">
                            Nombre del Proyecto
                            <select
                              required
                              className={`${field} mt-1.5`}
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
                          <label className="block text-sm font-medium text-stone-700 dark:text-neutral-300">
                            Empresa del documento
                            <select required className={`${field} mt-1.5`} value={documentCompany} onChange={e => { setDocumentCompany(e.target.value); try { localStorage.setItem(companyStorageKey, e.target.value); } catch {} }}>
                              <option value="ITZAMNA">Itzamná</option>
                              <option value="MCCLICK">McClick</option>
                            </select>
                          </label>
                        </div>
                      </div>

                      <div className="space-y-3">
                        <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-3 select-none">
                          <span className="relative inline-flex shrink-0 items-center">
                            <input
                              type="checkbox"
                              role="switch"
                              aria-checked={closureRatingEnabled}
                              className="peer sr-only"
                              checked={closureRatingEnabled}
                              disabled={busy}
                              onChange={e => {
                                const checked = e.target.checked;
                                setClosureRatingEnabled(checked);
                                if (!checked) setClosure(c => ({ ...c, calificacion: '' }));
                              }}
                            />
                            <span
                              aria-hidden="true"
                              className="h-6 w-11 rounded-full bg-stone-300 transition-colors duration-150 peer-checked:bg-[#FEC926] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#c68a1d] peer-disabled:opacity-50 dark:bg-neutral-700"
                            />
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 peer-checked:translate-x-5 peer-checked:bg-neutral-950"
                            />
                          </span>
                          <span className="text-sm font-medium text-stone-800 dark:text-neutral-200">
                            Calificación del cliente (opcional, si está presente)
                          </span>
                        </label>

                        {closureRatingEnabled && (
                          <div className="space-y-2">
                            <RatingFaces
                              value={closure.calificacion}
                              onChange={value => setClosure(c => ({ ...c, calificacion: value }))}
                              legend="Calificación del cliente (opcional, si está presente)"
                              hideLegend
                            />
                            <p className="text-xs text-stone-500 dark:text-neutral-400">
                              La calificación se registra junto con el cierre. Si el cliente no está presente, podrá responder después.
                            </p>
                          </div>
                        )}

                        <p className="text-xs text-stone-500 dark:text-neutral-400">
                          Las evidencias, firmas y materiales del mantenimiento vinculado quedarán en la captura de cierre.
                        </p>
                      </div>

                      <div className="flex justify-end pt-1">
                        <button type="submit" className={darkBtn} disabled={busy || !projectName}>
                          <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          <span>Cerrar ticket y generar PDF</span>
                        </button>
                      </div>
                    </form>
                  </section>
                </>
              )}

              {/* Documento de cierre */}
              {closed && (
                <section className="space-y-4 border-t border-stone-200 pt-6 dark:border-neutral-800">
                  <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-stone-950 dark:text-white">
                    <FileCheck2 className="h-4 w-4 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                    <span>Documento de cierre</span>
                  </h3>

                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    <div>
                      <span className="block text-xs font-medium text-stone-500 dark:text-neutral-400">Diagnóstico</span>
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-stone-800 dark:text-neutral-200">
                        {ticket.cierre_snapshot?.diagnostico_tecnico || ticket.diagnostico_tecnico || 'Sin dato'}
                      </p>
                    </div>
                    <div>
                      <span className="block text-xs font-medium text-stone-500 dark:text-neutral-400">Solución</span>
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-stone-800 dark:text-neutral-200">
                        {ticket.cierre_snapshot?.solucion_tecnico || ticket.solucion_tecnico || 'Sin dato'}
                      </p>
                    </div>
                  </div>

                  {(ticket.cierre_snapshot?.equipo || ticket.sin_equipo_motivo) && (
                    <p className="inline-flex items-center gap-2 break-words text-sm text-stone-600 dark:text-neutral-300">
                      <Monitor className="h-4 w-4 shrink-0 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                      <span>
                        {ticket.cierre_snapshot?.equipo
                          ? `Equipo: ${ticket.cierre_snapshot.equipo.hostname} · ${ticket.cierre_snapshot.equipo.serial}`
                          : `No aplica equipo: ${ticket.sin_equipo_motivo}`}
                      </span>
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5">
                    {(ticket.tiene_pdf || ticket.cierre_snapshot) && (
                      <button type="button" className={primaryBtn} disabled={busy} onClick={download}>
                        <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        <span>Descargar PDF</span>
                      </button>
                    )}
                    {isStaff && (
                      <button type="button" className={secondaryBtn} onClick={() => setShowStats(true)}>
                        <BarChart3 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        <span>Estadísticas del ticket</span>
                      </button>
                    )}
                  </div>

                  {!ticket.tiene_pdf && !ticket.cierre_snapshot && (
                    <p className="text-sm text-stone-500">Este registro histórico no tiene PDF guardado. Su historial se conserva.</p>
                  )}

                  {!isStaff && participant && ticket.calificacion_servicio ? (
                    <p className="border-l-2 border-emerald-500 pl-3.5 text-sm text-stone-700 dark:text-neutral-300">
                      Calificación registrada: {ratingLabel(ticket.calificacion_servicio)?.face}{' '}
                      <b>{ratingLabel(ticket.calificacion_servicio)?.label}</b>. Ya no puede modificarse.
                    </p>
                  ) : !isStaff && participant ? (
                    <div className="space-y-3 border-t border-stone-200 pt-4 dark:border-neutral-800">
                      <RatingFaces value={rating} onChange={setRating} legend="Encuesta de satisfacción opcional" />
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          className={secondaryBtn}
                          disabled={busy || !rating}
                          onClick={() => run(() => action('calificar', { calificacion: Number(rating) }))}
                        >
                          Enviar calificación
                        </button>
                        <p className="text-xs text-stone-500">Puedes descargar el PDF y crear otra solicitud sin responder.</p>
                      </div>
                    </div>
                  ) : null}
                </section>
              )}

              {/* Historial */}
              <section className="space-y-3 border-t border-stone-200 pt-6 dark:border-neutral-800">
                <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-stone-950 dark:text-white">
                  <History className="h-4 w-4 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                  <span>Historial</span>
                </h3>
                {!(Array.isArray(ticket.eventos) ? ticket.eventos : []).length ? (
                  <p className="text-sm text-stone-500">Registro anterior al nuevo flujo. Se conservan sus datos y mensajes.</p>
                ) : (
                  <ol className="space-y-2.5 border-l border-stone-200 pl-4 dark:border-neutral-800">
                    {(Array.isArray(ticket.eventos) ? ticket.eventos : []).map(e => (
                      <li key={e.id} className="text-xs">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="font-semibold capitalize text-stone-900 dark:text-neutral-100">
                            {e.tipo.replaceAll('_', ' ')}
                          </span>
                          <span className="text-stone-500 dark:text-neutral-400">· {e.actor_nombre}</span>
                          <span className="tabular-nums text-stone-400 dark:text-neutral-500">{stamp(e.created_at)}</span>
                        </div>
                        {e.datos?.motivo && <p className="mt-0.5 break-words text-stone-600 dark:text-neutral-300">{e.datos.motivo}</p>}
                        {e.datos?.justificacion && <p className="mt-0.5 break-words text-stone-600 dark:text-neutral-300">{e.datos.justificacion}</p>}
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </article>

            {/* Panel de propiedades del ticket: lateral sticky en contenedores >= 1120px, grilla debajo en menores */}
            <aside
              aria-label="Detalles del ticket"
              className="helpdesk-props bg-[#FAFAF8] px-4 py-5 dark:bg-[#111113] sm:px-6 sm:py-6"
            >
              <h3 className="text-xs font-semibold text-stone-500 dark:text-neutral-400">
                Detalles del ticket
              </h3>
              <dl className="helpdesk-props-list mt-3 divide-y divide-stone-200/70 dark:divide-neutral-800/70">
                <PropertyRow icon={User} label="Persona atendida">
                  <span className="block break-words">{ticket.solicitante_nombre}</span>
                  {ticket.solicitante_email && (
                    <span className="mt-0.5 flex items-start gap-1.5 text-xs font-normal text-stone-500 dark:text-neutral-400">
                      <Mail className="mt-0.5 h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      <span className="wrap-anywhere">{ticket.solicitante_email}</span>
                    </span>
                  )}
                </PropertyRow>

                <PropertyRow icon={Building2} label="Área de la persona atendida">
                  <span className="break-words">{ticket.area_afectada || 'Sin dato en Entra'}</span>
                </PropertyRow>

                <PropertyRow icon={UserCheck} label="Responsable TI">
                  <span className="break-words">{ticket.tecnico_nombre || 'Sin asignar'}</span>
                </PropertyRow>

                <PropertyRow icon={FilePenLine} label="Registró">
                  <span className="break-words">{ticket.creador_snapshot?.nombre || 'Registro histórico'}</span>
                </PropertyRow>

                <PropertyRow icon={Calendar} label="Registrado">
                  <span className="tabular-nums">{stamp(ticket.created_at)}</span>
                </PropertyRow>

                <PropertyRow icon={CheckCircle2} label="Cierre">
                  <span className="tabular-nums">{stamp(ticket.fecha_resolucion)}</span>
                </PropertyRow>
              </dl>
            </aside>
          </div>
        )}

        {/* Estado inicial sin ticket seleccionado (visible en 2/3 paneles) */}
        {!creating && !ticket && (
          isStaff ? (
            <section
              aria-label="Resumen operativo de tickets"
              className="helpdesk-empty-desktop ticket-canvas helpdesk-main-pane min-w-0 flex-1 flex-col px-6 py-6 lg:px-9 lg:py-8"
            >
              <div className="mx-auto w-full max-w-4xl space-y-7">
                {/* Encabezado limpio */}
                <header className="flex flex-wrap items-end justify-between gap-4 border-b border-stone-200 pb-4 dark:border-neutral-800">
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight text-stone-950 dark:text-white">
                      {onlyAssigned ? 'Resumen de mis tickets' : 'Resumen operativo'}
                    </h2>
                    <p className="mt-0.5 text-sm text-stone-500 dark:text-neutral-400">
                      Estado actual de las solicitudes activas. Selecciona cualquiera para abrir su detalle.
                    </p>
                  </div>
                  <button type="button" className={secondaryBtn} onClick={startNewRequest}>
                    <Plus aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
                    <span>Nueva solicitud</span>
                  </button>
                </header>

                {/* Franja de indicadores clave clickeables (estilo editorial plano, sin tarjetas anidadas) */}
                <div
                  role="group"
                  aria-label="Filtrar resumen por indicador"
                  className="overview-kpi-grid overflow-hidden rounded-md border border-stone-200 dark:border-neutral-800"
                >
                  <button
                    type="button"
                    aria-pressed={overviewFilter === 'abiertos'}
                    onClick={() => toggleOverviewFilter('abiertos')}
                    className={`relative cursor-pointer px-4 py-4 text-left transition-colors ${
                      overviewFilter === 'abiertos'
                        ? 'bg-white dark:bg-[#141416]'
                        : 'bg-[#FAFAF8] hover:bg-white dark:bg-[#111113] dark:hover:bg-[#161619]'
                    }`}
                  >
                    {overviewFilter === 'abiertos' && (
                      <span className="absolute inset-x-0 top-0 h-[2px] bg-[#FEC926]" aria-hidden="true" />
                    )}
                    <div className="flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-neutral-400">
                      <Inbox className="h-3.5 w-3.5 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                      <span>Abiertos</span>
                    </div>
                    <p className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-stone-950 dark:text-white">
                      {openPendingCount}
                    </p>
                    <p className="mt-1 text-[11px] text-stone-500 dark:text-neutral-500">
                      {totalActiveCount} {totalActiveCount === 1 ? 'activo en total' : 'activos en total'}
                    </p>
                  </button>

                  <button
                    type="button"
                    aria-pressed={overviewFilter === 'en_proceso'}
                    onClick={() => toggleOverviewFilter('en_proceso')}
                    className={`relative cursor-pointer px-4 py-4 text-left transition-colors ${
                      overviewFilter === 'en_proceso'
                        ? 'bg-white dark:bg-[#141416]'
                        : 'bg-[#FAFAF8] hover:bg-white dark:bg-[#111113] dark:hover:bg-[#161619]'
                    }`}
                  >
                    {overviewFilter === 'en_proceso' && (
                      <span className="absolute inset-x-0 top-0 h-[2px] bg-[#FEC926]" aria-hidden="true" />
                    )}
                    <div className="flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-neutral-400">
                      <CircleDot className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" strokeWidth={1.75} aria-hidden="true" />
                      <span>En proceso</span>
                    </div>
                    <p className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-blue-700 dark:text-blue-400">
                      {inProgressCount}
                    </p>
                    <p className="mt-1 text-[11px] text-stone-500 dark:text-neutral-500">
                      En atención técnica
                    </p>
                  </button>

                  <button
                    type="button"
                    aria-pressed={overviewFilter === 'mios'}
                    onClick={() => toggleOverviewFilter('mios')}
                    className={`relative cursor-pointer px-4 py-4 text-left transition-colors ${
                      overviewFilter === 'mios' || (overviewFilter === 'todos' && myAssignedCount > 0)
                        ? 'bg-white dark:bg-[#141416]'
                        : 'bg-[#FAFAF8] hover:bg-white dark:bg-[#111113] dark:hover:bg-[#161619]'
                    }`}
                  >
                    {(overviewFilter === 'mios' || (overviewFilter === 'todos' && myAssignedCount > 0)) && (
                      <span className="absolute inset-x-0 top-0 h-[2px] bg-[#FEC926]" aria-hidden="true" />
                    )}
                    <div className="flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-neutral-400">
                      <UserCheck className="h-3.5 w-3.5 text-[#855C00] dark:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
                      <span>Asignados a mí</span>
                    </div>
                    <p className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-stone-950 dark:text-white">
                      {myAssignedCount}
                    </p>
                    <p className="mt-1 text-[11px] text-stone-500 dark:text-neutral-500">
                      Tu carga activa
                    </p>
                  </button>

                  {!onlyAssigned ? (
                    <button
                      type="button"
                      aria-pressed={overviewFilter === 'sin_asignar'}
                      onClick={() => toggleOverviewFilter('sin_asignar')}
                      className={`relative cursor-pointer px-4 py-4 text-left transition-colors ${
                        overviewFilter === 'sin_asignar'
                          ? 'bg-white dark:bg-[#141416]'
                          : 'bg-[#FAFAF8] hover:bg-white dark:bg-[#111113] dark:hover:bg-[#161619]'
                      }`}
                    >
                      {overviewFilter === 'sin_asignar' && (
                        <span className="absolute inset-x-0 top-0 h-[2px] bg-[#FEC926]" aria-hidden="true" />
                      )}
                      <div className="flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-neutral-400">
                        <AlertCircle
                          className={`h-3.5 w-3.5 ${unassignedCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-stone-400'}`}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>Sin asignar</span>
                      </div>
                      <p className={`mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums ${unassignedCount > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-stone-950 dark:text-white'}`}>
                        {unassignedCount}
                      </p>
                      <p className="mt-1 text-[11px] text-stone-500 dark:text-neutral-500">
                        {unassignedCount > 0 ? 'Pendientes de responsable' : 'Todos asignados'}
                      </p>
                    </button>
                  ) : (
                    <button
                      type="button"
                      aria-pressed={overviewFilter === 'alta'}
                      onClick={() => toggleOverviewFilter('alta')}
                      className={`relative cursor-pointer px-4 py-4 text-left transition-colors ${
                        overviewFilter === 'alta'
                          ? 'bg-white dark:bg-[#141416]'
                          : 'bg-[#FAFAF8] hover:bg-white dark:bg-[#111113] dark:hover:bg-[#161619]'
                      }`}
                    >
                      {overviewFilter === 'alta' && (
                        <span className="absolute inset-x-0 top-0 h-[2px] bg-[#FEC926]" aria-hidden="true" />
                      )}
                      <div className="flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-neutral-400">
                        <Flag
                          className={`h-3.5 w-3.5 ${highPriorityTickets.length > 0 ? 'text-orange-600 dark:text-orange-400' : 'text-stone-400'}`}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>Prioridad alta</span>
                      </div>
                      <p className={`mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums ${highPriorityTickets.length > 0 ? 'text-orange-700 dark:text-orange-400' : 'text-stone-950 dark:text-white'}`}>
                        {highPriorityTickets.length}
                      </p>
                      <p className="mt-1 text-[11px] text-stone-500 dark:text-neutral-500">
                        Alta o urgente
                      </p>
                    </button>
                  )}
                </div>

                {/* Distribución proporcional de activos */}
                {openPendingCount + inProgressCount > 0 && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-neutral-400">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-[#FEC926]" aria-hidden="true" />
                          <span>Abiertos · <strong className="font-semibold tabular-nums text-stone-800 dark:text-neutral-200">{openPendingCount}</strong></span>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-blue-600 dark:bg-blue-500" aria-hidden="true" />
                          <span>En proceso · <strong className="font-semibold tabular-nums text-stone-800 dark:text-neutral-200">{inProgressCount}</strong></span>
                        </span>
                      </div>
                      {highPriorityTickets.length > 0 && (
                        <button
                          type="button"
                          onClick={() => toggleOverviewFilter('alta')}
                          className="inline-flex cursor-pointer items-center gap-1 font-medium text-orange-700 hover:underline dark:text-orange-400"
                        >
                          <Flag className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span className="tabular-nums">{highPriorityTickets.length} de prioridad alta/urgente</span>
                        </button>
                      )}
                    </div>
                    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-neutral-800" aria-hidden="true">
                      {openPct > 0 && <div style={{ width: `${openPct}%` }} className="bg-[#FEC926] transition-all duration-300" />}
                      {inProgressPct > 0 && <div style={{ width: `${inProgressPct}%` }} className="bg-blue-600 transition-all duration-300 dark:bg-blue-500" />}
                    </div>
                  </div>
                )}

                {/* Vista filtrada al pulsar un indicador, o listas directas por defecto */}
                {focusedOverviewConfig ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3 border-b border-stone-200 pb-2 dark:border-neutral-800">
                      <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-900 dark:text-neutral-100">
                        <focusedOverviewConfig.icon
                          className={`h-3.5 w-3.5 ${focusedOverviewConfig.iconClass}`}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>{focusedOverviewConfig.title}</span>
                        <span className="font-mono font-normal tabular-nums text-stone-400 dark:text-neutral-500">
                          {focusedOverviewConfig.items.length}
                        </span>
                      </h3>
                      <button
                        type="button"
                        onClick={() => setOverviewFilter('todos')}
                        className="cursor-pointer text-xs font-medium text-stone-500 transition-colors hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white"
                      >
                        Ver resumen completo
                      </button>
                    </div>

                    {focusedOverviewConfig.items.length > 0 ? (
                      <div className="divide-y divide-stone-100 dark:divide-neutral-800/80">
                        {focusedOverviewConfig.items.map(item => (
                          <OverviewTicketRow
                            key={item.id}
                            ticket={item}
                            onOpen={open}
                            showTechnician={focusedOverviewConfig.showTechnician}
                          />
                        ))}
                      </div>
                    ) : (
                      <p className="py-6 text-xs text-stone-500 dark:text-neutral-400">
                        {focusedOverviewConfig.emptyText}
                      </p>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Listas directas accionables */}
                    <div className="overview-lists-grid">
                      {/* Columna 1: Asignados a mí */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between border-b border-stone-200 pb-2 dark:border-neutral-800">
                          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-900 dark:text-neutral-100">
                            <UserCheck className="h-3.5 w-3.5 text-[#855C00] dark:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
                            <span>Asignados a mí</span>
                          </h3>
                          <span className="font-mono text-xs tabular-nums text-stone-400 dark:text-neutral-500">
                            {myAssignedTickets.length}
                          </span>
                        </div>

                        {myAssignedTickets.length > 0 ? (
                          <div className="divide-y divide-stone-100 dark:divide-neutral-800/80">
                            {myAssignedTickets.slice(0, 6).map(item => (
                              <OverviewTicketRow key={item.id} ticket={item} onOpen={open} />
                            ))}
                          </div>
                        ) : (
                          <p className="py-5 text-xs text-stone-500 dark:text-neutral-400">
                            No tienes tickets activos asignados por el momento.
                          </p>
                        )}
                      </div>

                      {/* Columna 2: En proceso (o abiertos por iniciar si no hay en proceso) */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between border-b border-stone-200 pb-2 dark:border-neutral-800">
                          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-900 dark:text-neutral-100">
                            {inProgressTickets.length > 0 ? (
                              <>
                                <CircleDot className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" strokeWidth={1.75} aria-hidden="true" />
                                <span>En proceso</span>
                              </>
                            ) : (
                              <>
                                <Clock className="h-3.5 w-3.5 text-[#855C00] dark:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
                                <span>Abiertos pendientes</span>
                              </>
                            )}
                          </h3>
                          <span className="font-mono text-xs tabular-nums text-stone-400 dark:text-neutral-500">
                            {inProgressTickets.length > 0 ? inProgressTickets.length : openQueueTickets.length}
                          </span>
                        </div>

                        {(inProgressTickets.length > 0 ? inProgressTickets : openQueueTickets).length > 0 ? (
                          <div className="divide-y divide-stone-100 dark:divide-neutral-800/80">
                            {(inProgressTickets.length > 0 ? inProgressTickets : openQueueTickets).slice(0, 6).map(item => (
                              <OverviewTicketRow
                                key={item.id}
                                ticket={item}
                                onOpen={open}
                                showTechnician={!onlyAssigned}
                              />
                            ))}
                          </div>
                        ) : (
                          <p className="py-5 text-xs text-stone-500 dark:text-neutral-400">
                            No hay solicitudes activas en atención ahora mismo.
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Sección adicional solo cuando existen tickets sin asignar */}
                    {!onlyAssigned && unassignedTickets.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between border-b border-stone-200 pb-2 dark:border-neutral-800">
                          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                            <AlertCircle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>Pendientes de asignar</span>
                          </h3>
                          <span className="font-mono text-xs tabular-nums text-amber-700 dark:text-amber-400">
                            {unassignedTickets.length}
                          </span>
                        </div>
                        <div className="divide-y divide-stone-100 dark:divide-neutral-800/80">
                          {unassignedTickets.slice(0, 5).map(item => (
                            <OverviewTicketRow key={item.id} ticket={item} onOpen={open} />
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>
          ) : (
            <section className="helpdesk-empty-desktop helpdesk-main-pane flex-1 flex-col items-center justify-center px-8 py-16 text-center">
              <FileText className="h-7 w-7 text-stone-400 dark:text-neutral-600" strokeWidth={1.5} aria-hidden="true" />
              <h2 className="mt-3 text-base font-semibold text-stone-900 dark:text-white">Selecciona un ticket</h2>
              <p className="mt-1 max-w-xs text-sm text-stone-500 dark:text-neutral-400">
                Elige una solicitud de la bandeja para revisar su detalle o crea una nueva.
              </p>
              <button type="button" className={`${secondaryBtn} mt-4`} onClick={startNewRequest}>
                <Plus aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
                <span>Nueva solicitud</span>
              </button>
            </section>
          )
        )}
      </div>
      )}

      <QrScannerModal
        isOpen={scanner}
        onClose={() => setScanner(false)}
        rawPayload
        onScanSuccess={value => {
          const raw = String(value).trim();
          const match = raw.match(/^https?:\/\/[^/]+\/scan\/(\d+)\/?(?:[?#].*)?$/i);
          setQr(match ? match[1] : raw);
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
