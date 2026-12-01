import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLOSED_TICKETS_PAGE_SIZE,
  aggregateClosedByCategory,
  aggregateClosedByRating,
  aggregateClosedByTechnician,
  aggregateTicketStates,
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
