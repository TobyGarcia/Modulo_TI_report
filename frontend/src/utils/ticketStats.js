import { businessMinutes } from './businessTime.js';

export const CLOSED_TICKETS_PAGE_SIZE = 10;

export const TICKET_STATE_META = [
  { key: 'cerrado', label: 'Cerrados', color: '#059669', bgClass: 'bg-emerald-50 text-emerald-700 border-emerald-200', dotClass: 'bg-emerald-500' },
  { key: 'resuelto', label: 'Resueltos', color: '#10b981', bgClass: 'bg-teal-50 text-teal-700 border-teal-200', dotClass: 'bg-teal-500' },
  { key: 'en_proceso', label: 'En proceso', color: '#4f46e5', bgClass: 'bg-indigo-50 text-indigo-700 border-indigo-200', dotClass: 'bg-indigo-500' },
  { key: 'asignado', label: 'Asignados', color: '#0891b2', bgClass: 'bg-cyan-50 text-cyan-700 border-cyan-200', dotClass: 'bg-cyan-500' },
  { key: 'abierto', label: 'Abiertos', color: '#2563eb', bgClass: 'bg-blue-50 text-blue-700 border-blue-200', dotClass: 'bg-blue-500' },
  { key: 'nuevo', label: 'Nuevos / Pendientes', color: '#d97706', bgClass: 'bg-amber-50 text-amber-700 border-amber-200', dotClass: 'bg-amber-500' },
  { key: 'rechazado', label: 'Rechazados', color: '#e11d48', bgClass: 'bg-rose-50 text-rose-700 border-rose-200', dotClass: 'bg-rose-500' },
];

export function formatDurationMinutes(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const total = Math.max(0, Math.round(Number(value)));
  if (total < 60) return `${total} min`;
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  return mins === 0 ? `${hours} h` : `${hours} h ${mins} min`;
}

export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Calculates individual timing and KPI metrics for a ticket.
 */
export function computeTicketIndividualStats(ticket) {
  if (!ticket) {
    return {
      responseMinutes: 0,
      analysisMinutes: 0,
      executionMinutes: 0,
      totalBusinessMinutes: 0,
      attentionMinutes: 0,
      calendarMinutes: null,
      closedAt: null,
    };
  }

  const measured = (from, to) => {
    if (!from || !to) return 0;
    return businessMinutes(from, to) ?? 0;
  };

  const openedAt = ticket.fecha_abierto || ticket.fecha_asignado || null;
  const responseMinutes = measured(ticket.created_at, openedAt);
  const analysisMinutes = measured(
    openedAt || ticket.created_at,
    ticket.fecha_inicio_atencion
  );
  const executionMinutes = measured(
    ticket.fecha_inicio_atencion || openedAt || ticket.created_at,
    ticket.fecha_resolucion
  );
  const totalBusinessMinutes = responseMinutes + analysisMinutes + executionMinutes;

  const closedAt = ticket.estado === 'cerrado'
    ? (ticket.updated_at || ticket.fecha_resolucion || null)
    : (ticket.fecha_resolucion || null);

  const attentionMinutes = ticket.fecha_inicio_atencion && (ticket.fecha_resolucion || closedAt)
    ? measured(ticket.fecha_inicio_atencion, ticket.fecha_resolucion || closedAt)
    : executionMinutes;

  let calendarMinutes = null;
  if (ticket.created_at && closedAt) {
    const startMs = new Date(ticket.created_at).getTime();
    const endMs = new Date(closedAt).getTime();
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs) {
      calendarMinutes = Math.round((endMs - startMs) / 60000);
    }
  }

  return {
    responseMinutes,
    analysisMinutes,
    executionMinutes,
    totalBusinessMinutes,
    attentionMinutes,
    calendarMinutes,
    closedAt,
  };
}

/**
 * Builds state distribution counts from either a ticket list or /api/tickets/stats/resumen.
 */
export function aggregateTicketStates(tickets = [], resumen = null) {
  const counts = {
    cerrado: 0,
    resuelto: 0,
    en_proceso: 0,
    asignado: 0,
    abierto: 0,
    nuevo: 0,
    rechazado: 0,
  };

  if (Array.isArray(tickets) && tickets.length > 0) {
    for (const ticket of tickets) {
      const state = ticket?.estado;
      if (state && Object.prototype.hasOwnProperty.call(counts, state)) {
        counts[state] += 1;
      }
    }
  } else if (resumen) {
    const total = Number(resumen.total) || 0;
    counts.cerrado = Number(resumen.cerrados) || 0;
    counts.resuelto = Number(resumen.resueltos) || 0;
    counts.en_proceso = Number(resumen.en_proceso) || 0;
    counts.asignado = Number(resumen.asignados) || 0;
    counts.abierto = Number(resumen.abiertos) || 0;
    counts.rechazado = Number(resumen.rechazados) || 0;
    const known =
      counts.cerrado +
      counts.resuelto +
      counts.en_proceso +
      counts.asignado +
      counts.abierto +
      counts.rechazado;
    counts.nuevo = Math.max(0, total - known);
  }

  return TICKET_STATE_META.map((meta) => ({
    ...meta,
    value: counts[meta.key] || 0,
  }));
}

/**
 * Aggregates closed tickets by assigned technician with average resolution time and rating.
 */
export function aggregateClosedByTechnician(closedTickets = []) {
  const map = new Map();
  for (const ticket of closedTickets) {
    const name = (ticket.tecnico_nombre || '').trim() || 'Sin técnico asignado';
    const entry = map.get(name) || {
      label: name,
      value: 0,
      totalMinutes: 0,
      ratingSum: 0,
      ratingCount: 0,
    };
    entry.value += 1;
    const stats = computeTicketIndividualStats(ticket);
    entry.totalMinutes += stats.totalBusinessMinutes;
    const rating = Number(ticket.calificacion_servicio);
    if (rating > 0) {
      entry.ratingSum += rating;
      entry.ratingCount += 1;
    }
    map.set(name, entry);
  }

  return Array.from(map.values())
    .map((item) => ({
      label: item.label,
      value: item.value,
      avgMinutes: item.value > 0 ? Math.round(item.totalMinutes / item.value) : 0,
      avgRating: item.ratingCount > 0 ? (item.ratingSum / item.ratingCount).toFixed(1) : null,
    }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

/**
 * Aggregates v2 Mesa de Ayuda flow states cleanly (Recibidos, Asignados, En proceso, Finalizados).
 */
export function aggregateMesaFlowStates(mesaResumen = null) {
  if (!mesaResumen) return [];
  return [
    { key: 'recibidos', label: 'Recibidos', value: Number(mesaResumen.recibidos) || 0, color: '#FEC926' },
    { key: 'asignados', label: 'Asignados', value: Number(mesaResumen.asignados) || 0, color: '#78716C' },
    { key: 'en_proceso', label: 'En proceso', value: Number(mesaResumen.en_proceso) || 0, color: '#2563EB' },
    { key: 'finalizados', label: 'Finalizados', value: Number(mesaResumen.finalizados) || 0, color: '#059669' },
  ];
}

/**
 * Aggregates closed tickets by failure category or v2 motive group,
 * including average resolution time, satisfaction rating and top sub-option.
 */
export function aggregateClosedByCategory(closedTickets = []) {
  const map = new Map();
  for (const ticket of closedTickets) {
    const category = (ticket.motivo_grupo || ticket.categoria_falla || ticket.motivo_opcion || '').trim() || 'General';
    const entry = map.get(category) || {
      label: category,
      value: 0,
      totalMinutes: 0,
      ratingSum: 0,
      ratingCount: 0,
      options: new Map(),
    };
    entry.value += 1;
    const stats = computeTicketIndividualStats(ticket);
    entry.totalMinutes += stats.totalBusinessMinutes;
    const rating = Number(ticket.calificacion_servicio);
    if (rating > 0) {
      entry.ratingSum += rating;
      entry.ratingCount += 1;
    }
    const opt = String(ticket.motivo_opcion || '').trim();
    if (opt && opt.toLowerCase() !== category.toLowerCase()) {
      entry.options.set(opt, (entry.options.get(opt) || 0) + 1);
    }
    map.set(category, entry);
  }
  return Array.from(map.values())
    .map((item) => {
      let topOption = null;
      let topOptionCount = 0;
      for (const [optName, optCount] of item.options.entries()) {
        if (optCount > topOptionCount) {
          topOption = optName;
          topOptionCount = optCount;
        }
      }
      return {
        label: item.label,
        value: item.value,
        avgMinutes: item.value > 0 ? Math.round(item.totalMinutes / item.value) : 0,
        avgRating: item.ratingCount > 0 ? (item.ratingSum / item.ratingCount).toFixed(1) : null,
        topOption,
        topOptionCount,
      };
    })
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

/**
 * Aggregates closed tickets by specific sub-motive (group + option or categoria_falla).
 */
export function aggregateClosedBySubmotive(closedTickets = []) {
  const map = new Map();
  for (const ticket of closedTickets) {
    const group = String(ticket.motivo_grupo || '').trim();
    const opt = String(ticket.motivo_opcion || '').trim();
    const detail =
      opt && group && opt.toLowerCase() !== group.toLowerCase()
        ? `${group} · ${opt}`
        : (ticket.categoria_falla || opt || group || '').trim() || 'General';
    const entry = map.get(detail) || {
      label: detail,
      group: group || detail,
      value: 0,
      totalMinutes: 0,
      ratingSum: 0,
      ratingCount: 0,
    };
    entry.value += 1;
    const stats = computeTicketIndividualStats(ticket);
    entry.totalMinutes += stats.totalBusinessMinutes;
    const rating = Number(ticket.calificacion_servicio);
    if (rating > 0) {
      entry.ratingSum += rating;
      entry.ratingCount += 1;
    }
    map.set(detail, entry);
  }
  return Array.from(map.values())
    .map((item) => ({
      label: item.label,
      group: item.group,
      value: item.value,
      avgMinutes: item.value > 0 ? Math.round(item.totalMinutes / item.value) : 0,
      avgRating: item.ratingCount > 0 ? (item.ratingSum / item.ratingCount).toFixed(1) : null,
    }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

/**
 * Aggregates closed tickets by client rating (5★ down to 1★, plus unrated).
 */
export function aggregateClosedByRating(closedTickets = []) {
  const buckets = [
    { key: 5, label: '5 estrellas', value: 0, color: '#059669' },
    { key: 4, label: '4 estrellas', value: 0, color: '#10b981' },
    { key: 3, label: '3 estrellas', value: 0, color: '#f59e0b' },
    { key: 2, label: '2 estrellas', value: 0, color: '#f97316' },
    { key: 1, label: '1 estrella', value: 0, color: '#e11d48' },
    { key: 0, label: 'Sin calificar', value: 0, color: '#94a3b8' },
  ];
  const byKey = new Map(buckets.map((b) => [b.key, b]));
  for (const ticket of closedTickets) {
    const rating = Number(ticket.calificacion_servicio);
    const key = rating >= 1 && rating <= 5 ? Math.round(rating) : 0;
    byKey.get(key).value += 1;
  }
  return buckets;
}

/**
 * Paginates an array of items strictly by pageSize (default 10).
 */
export function paginateItems(items = [], currentPage = 1, pageSize = CLOSED_TICKETS_PAGE_SIZE) {
  const safeSize = Math.max(1, Number(pageSize) || CLOSED_TICKETS_PAGE_SIZE);
  const totalItems = Array.isArray(items) ? items.length : 0;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safePage = Math.min(Math.max(1, Number(currentPage) || 1), totalPages);
  const startIndex = (safePage - 1) * safeSize;
  const pageItems = Array.isArray(items) ? items.slice(startIndex, startIndex + safeSize) : [];
  return {
    items: pageItems,
    currentPage: safePage,
    totalPages,
    totalItems,
    pageSize: safeSize,
  };
}

const MONTHS_SHORT_ES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

function getPeriodBucketMeta(dateValue, granularity) {
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return null;

  if (granularity === 'month') {
    const year = date.getFullYear();
    const month = date.getMonth();
    const key = `${year}-${String(month + 1).padStart(2, '0')}`;
    const label = `${MONTHS_SHORT_ES[month]} ${year}`;
    return { key, label };
  }

  // Default: 'week' aligned to Monday of the local week
  const weekStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = weekStart.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  weekStart.setDate(weekStart.getDate() + diffToMonday);

  const y = weekStart.getFullYear();
  const m = String(weekStart.getMonth() + 1).padStart(2, '0');
  const d = String(weekStart.getDate()).padStart(2, '0');
  return {
    key: `${y}-${m}-${d}`,
    label: `Sem ${d} ${MONTHS_SHORT_ES[weekStart.getMonth()]}`,
  };
}

/**
 * Aggregates ticket lifecycle durations by week or month for time-series charting.
 */
export function aggregateTicketTimeseries(tickets = [], granularity = 'week', maxBuckets = 12) {
  if (!Array.isArray(tickets) || tickets.length === 0) {
    return { buckets: [] };
  }

  const normalizedGranularity = granularity === 'month' ? 'month' : 'week';
  const map = new Map();

  for (const ticket of tickets) {
    if (!ticket) continue;
    const referenceDate =
      ticket.created_at ||
      ticket.fecha_abierto ||
      ticket.fecha_inicio_atencion ||
      ticket.fecha_resolucion ||
      ticket.updated_at;

    if (!referenceDate) continue;
    const meta = getPeriodBucketMeta(referenceDate, normalizedGranularity);
    if (!meta) continue;

    const stats = computeTicketIndividualStats(ticket);
    const entry = map.get(meta.key) || {
      key: meta.key,
      label: meta.label,
      count: 0,
      respuestaSum: 0,
      abiertosSum: 0,
      procesoSum: 0,
      finalizadosSum: 0,
      peakMaxMinutes: 0,
    };

    entry.count += 1;
    entry.respuestaSum += stats.responseMinutes;
    entry.abiertosSum += stats.analysisMinutes;
    entry.procesoSum += stats.executionMinutes;
    entry.finalizadosSum += stats.totalBusinessMinutes;
    entry.peakMaxMinutes = Math.max(
      entry.peakMaxMinutes,
      stats.responseMinutes,
      stats.analysisMinutes,
      stats.executionMinutes,
      stats.totalBusinessMinutes
    );

    map.set(meta.key, entry);
  }

  const sorted = Array.from(map.values())
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(-Math.max(1, Number(maxBuckets) || 12))
    .map((item) => ({
      key: item.key,
      label: item.label,
      count: item.count,
      respuestaAvg: Math.round(item.respuestaSum / item.count),
      abiertosAvg: Math.round(item.abiertosSum / item.count),
      procesoAvg: Math.round(item.procesoSum / item.count),
      finalizadosAvg: Math.round(item.finalizadosSum / item.count),
      peakMaxMinutes: Math.round(item.peakMaxMinutes),
    }));

  return { buckets: sorted };
}
