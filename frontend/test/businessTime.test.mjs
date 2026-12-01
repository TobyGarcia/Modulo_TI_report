import { test } from 'node:test';
import assert from 'node:assert/strict';
import { businessMinutes, stateStart } from '../src/utils/businessTime.js';

process.env.TZ = 'America/Mexico_City';

test('cuenta sólo horas laborales y excluye el fin de semana', () => {
  assert.equal(businessMinutes('2026-11-27T16:30:00', '2026-11-30T09:30:00'), 120);
  assert.equal(businessMinutes('2026-11-30T17:00:00', '2026-12-01T08:00:00'), 0);
});

test('estado asignado usa únicamente fecha real de asignación', () => {
  const ticket = { estado: 'asignado', created_at: '2026-11-01T09:00:00', fecha_asignado: '2026-11-30T09:00:00' };
  assert.equal(stateStart(ticket), ticket.fecha_asignado);
  assert.equal(businessMinutes(stateStart(ticket), '2026-11-30T10:00:00'), 60);
  assert.equal(stateStart({ ...ticket, fecha_asignado: null }), null);
  assert.equal(businessMinutes(null, '2026-11-30T10:00:00'), null);
});
