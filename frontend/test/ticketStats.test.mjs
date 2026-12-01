import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLOSED_TICKETS_PAGE_SIZE,
  aggregateClosedByCategory,
  aggregateClosedByRating,
  aggregateClosedByTechnician,
  aggregateTicketStates,
  aggregateTicketTimeseries,
  computeTicketIndividualStats,
  formatDurationMinutes,
  paginateItems,
} from '../src/utils/ticketStats.js';

process.env.TZ = 'America/Mexico_City';

test('pagina tickets cerrados estrictamente en grupos de 10', () => {
  assert.equal(CLOSED_TICKETS_PAGE_SIZE, 10);
  const tickets = Array.from({ length: 23 }, (_, i) => ({ id: i + 1, folio: `TCK-${i + 1}` }));

  const page1 = paginateItems(tickets, 1, CLOSED_TICKETS_PAGE_SIZE);
  assert.equal(page1.items.length, 10);
  assert.equal(page1.currentPage, 1);
  assert.equal(page1.totalPages, 3);
  assert.equal(page1.totalItems, 23);
  assert.equal(page1.pageSize, 10);
  assert.equal(page1.items[0].id, 1);
  assert.equal(page1.items[9].id, 10);

  const page3 = paginateItems(tickets, 3, CLOSED_TICKETS_PAGE_SIZE);
  assert.equal(page3.items.length, 3);
  assert.equal(page3.items[0].id, 21);

  const clamped = paginateItems(tickets, 99, CLOSED_TICKETS_PAGE_SIZE);
  assert.equal(clamped.currentPage, 3);
  assert.equal(clamped.items.length, 3);

  const empty = paginateItems([], 1, CLOSED_TICKETS_PAGE_SIZE);
  assert.equal(empty.items.length, 0);
  assert.equal(empty.totalPages, 1);
});

test('calcula métricas individuales de tiempo y formato de duración', () => {
  const ticket = {
    estado: 'cerrado',
    created_at: '2026-11-30T09:00:00',
    fecha_abierto: '2026-11-30T09:30:00',
    fecha_inicio_atencion: '2026-11-30T10:00:00',
    fecha_resolucion: '2026-11-30T11:30:00',
    updated_at: '2026-11-30T12:00:00',
  };

  const stats = computeTicketIndividualStats(ticket);
  assert.equal(stats.responseMinutes, 30);
  assert.equal(stats.analysisMinutes, 30);
  assert.equal(stats.executionMinutes, 90);
  assert.equal(stats.totalBusinessMinutes, 150);
  assert.equal(stats.attentionMinutes, 90);
  assert.equal(stats.calendarMinutes, 180);
  assert.equal(stats.closedAt, '2026-11-30T12:00:00');
  assert.equal(formatDurationMinutes(150), '2 h 30 min');
  assert.equal(formatDurationMinutes(60), '1 h');
  assert.equal(formatDurationMinutes(45), '45 min');
});

test('agrega estados desde resumen de backend y desde listado', () => {
  const fromResumen = aggregateTicketStates([], {
    total: 12,
    cerrados: 4,
    resueltos: 2,
    en_proceso: 2,
    asignados: 1,
    abiertos: 1,
    rechazados: 1,
  });

  const byKey = Object.fromEntries(fromResumen.map((s) => [s.key, s.value]));
  assert.equal(byKey.cerrado, 4);
  assert.equal(byKey.resuelto, 2);
  assert.equal(byKey.en_proceso, 2);
  assert.equal(byKey.asignado, 1);
  assert.equal(byKey.abierto, 1);
  assert.equal(byKey.rechazado, 1);
  assert.equal(byKey.nuevo, 1);
});

test('agrega cerrados por técnico, categoría y calificación', () => {
  const closed = [
    {
      estado: 'cerrado',
      tecnico_nombre: 'Carlos',
      categoria_falla: 'Red / Wi-Fi',
      calificacion_servicio: 5,
      created_at: '2026-11-30T09:00:00',
      fecha_abierto: '2026-11-30T09:15:00',
      fecha_inicio_atencion: '2026-11-30T09:30:00',
      fecha_resolucion: '2026-11-30T10:30:00',
    },
    {
      estado: 'cerrado',
      tecnico_nombre: 'Carlos',
      categoria_falla: 'Hardware',
      calificacion_servicio: 4,
      created_at: '2026-11-30T10:00:00',
      fecha_abierto: '2026-11-30T10:30:00',
      fecha_inicio_atencion: '2026-11-30T11:00:00',
      fecha_resolucion: '2026-11-30T12:00:00',
    },
    {
      estado: 'cerrado',
      tecnico_nombre: 'Ana',
      categoria_falla: 'Red / Wi-Fi',
      calificacion_servicio: null,
    },
  ];

  const byTech = aggregateClosedByTechnician(closed);
  assert.equal(byTech[0].label, 'Carlos');
  assert.equal(byTech[0].value, 2);
  assert.equal(byTech[0].avgRating, '4.5');
  assert.equal(byTech[1].label, 'Ana');
  assert.equal(byTech[1].value, 1);

  const byCat = aggregateClosedByCategory(closed);
  assert.equal(byCat[0].label, 'Red / Wi-Fi');
  assert.equal(byCat[0].value, 2);

  const byRating = aggregateClosedByRating(closed);
  const ratingMap = Object.fromEntries(byRating.map((r) => [r.key, r.value]));
  assert.equal(ratingMap[5], 1);
  assert.equal(ratingMap[4], 1);
  assert.equal(ratingMap[0], 1);
});

test('agrega serie temporal de tiempos por semana y por mes', () => {
  const tickets = [
    // Semana del 23 nov 2026 (lunes 23 nov)
    {
      created_at: '2026-11-24T09:00:00',
      fecha_abierto: '2026-11-24T09:20:00', // 20m
      fecha_inicio_atencion: '2026-11-24T09:50:00', // 30m
      fecha_resolucion: '2026-11-24T10:50:00', // 60m -> total 110m
    },
    {
      created_at: '2026-11-25T10:00:00',
      fecha_abierto: '2026-11-25T10:40:00', // 40m
      fecha_inicio_atencion: '2026-11-25T11:30:00', // 50m
      fecha_resolucion: '2026-11-25T13:30:00', // 120m -> total 210m
    },
    // Semana del 30 nov 2026 (lunes 30 nov)
    {
      created_at: '2026-11-30T09:00:00',
      fecha_abierto: '2026-11-30T09:15:00', // 15m
      fecha_inicio_atencion: '2026-11-30T09:30:00', // 15m
      fecha_resolucion: '2026-11-30T10:30:00', // 60m -> total 90m
    },
    // Mes siguiente: dic 2026 (lunes 30 nov sigue siendo semana 30 nov, así que ponemos 7 dic)
    {
      created_at: '2026-12-07T09:00:00',
      fecha_abierto: '2026-12-07T09:30:00', // 30m
      fecha_inicio_atencion: '2026-12-07T10:00:00', // 30m
      fecha_resolucion: '2026-12-07T11:00:00', // 60m -> total 120m
    },
  ];

  const weekly = aggregateTicketTimeseries(tickets, 'week');
  assert.equal(weekly.buckets.length, 3);
  assert.equal(weekly.buckets[0].key, '2026-11-23');
  assert.equal(weekly.buckets[0].label, 'Sem 23 Nov');
  assert.equal(weekly.buckets[0].count, 2);
  assert.equal(weekly.buckets[0].respuestaAvg, 30);
  assert.equal(weekly.buckets[0].abiertosAvg, 40);
  assert.equal(weekly.buckets[0].procesoAvg, 90);
  assert.equal(weekly.buckets[0].finalizadosAvg, 160);
  assert.equal(weekly.buckets[0].peakMaxMinutes, 210);

  assert.equal(weekly.buckets[1].key, '2026-11-30');
  assert.equal(weekly.buckets[1].count, 1);
  assert.equal(weekly.buckets[2].key, '2026-12-07');
  assert.equal(weekly.buckets[2].count, 1);

  const monthly = aggregateTicketTimeseries(tickets, 'month');
  assert.equal(monthly.buckets.length, 2);
  assert.equal(monthly.buckets[0].key, '2026-11');
  assert.equal(monthly.buckets[0].label, 'Nov 2026');
  assert.equal(monthly.buckets[0].count, 3);
  assert.equal(monthly.buckets[0].respuestaAvg, 25); // (20 + 40 + 15) / 3 = 25
  assert.equal(monthly.buckets[0].peakMaxMinutes, 210);

  assert.equal(monthly.buckets[1].key, '2026-12');
  assert.equal(monthly.buckets[1].label, 'Dic 2026');
  assert.equal(monthly.buckets[1].count, 1);
  assert.equal(monthly.buckets[1].finalizadosAvg, 120);

  assert.deepEqual(aggregateTicketTimeseries([], 'week'), { buckets: [] });
});
