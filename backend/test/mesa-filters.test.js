const test = require('node:test');
const assert = require('node:assert/strict');
const flow = require('../src/services/ticket-workflow.service');

test('listTickets aplica filtros de base, técnico, prioridad, estado granular y rango de fechas', async () => {
  const captured = [];
  const fakeDb = {
    query: async (sql, params) => {
      captured.push({ sql, params });
      return {
        rows: [
          {
            id: 42,
            folio: 'ITZ-20261221-000042',
            estado: 'en_proceso',
            prioridad: 'alta',
            base_clave: 'PERU',
            tecnico_id: 7,
            tecnico_nombre: 'Mauricio Blanquet',
          },
        ],
      };
    },
  };

  const admin = { id: 1, empleado_id: 1, role: 'admin', base_id: 1 };
  const rows = await flow.listTickets(admin, fakeDb, {
    query: 'internet',
    state: 'en_proceso',
    base: 'Base Perú',
    technicianId: '7',
    priority: 'alta',
    dateFrom: '2026-12-01',
    dateTo: '2026-12-21',
    limit: 250,
  });

  assert.equal(rows.length, 1);
  assert.equal(rows[0].base_clave, 'PERU');
  assert.equal(captured.length, 1);

  const { sql, params } = captured[0];
  assert.match(sql, /AS base_clave/);
  assert.match(sql, /America\/Mexico_City/);
  assert.equal(params[5], 'internet');
  assert.equal(params[6], 'en_proceso');
  assert.equal(params[8], 'PERU');
  assert.equal(params[9], 'id');
  assert.equal(params[10], 7);
  assert.equal(params[11], 'alta');
  assert.equal(params[12], '2026-12-01');
  assert.equal(params[13], '2026-12-21');
  assert.equal(params[14], 250);
});

test('listTickets soporta filtro sin_asignar y rechaza parámetros inválidos', async () => {
  let lastParams = null;
  const fakeDb = {
    query: async (_sql, params) => {
      lastParams = params;
      return { rows: [] };
    },
  };

  const admin = { id: 1, empleado_id: 1, role: 'admin', base_id: 1 };
  await flow.listTickets(admin, fakeDb, { base: 'YL', technicianId: 'sin_asignar', state: 'recibidos', limit: 999 });
  assert.equal(lastParams[6], 'recibidos');
  assert.equal(lastParams[8], 'YL');
  assert.equal(lastParams[9], 'unassigned');
  assert.equal(lastParams[10], null);
  assert.equal(lastParams[14], 500);

  await assert.rejects(() => flow.listTickets(admin, fakeDb, { base: 'MARTE' }), /Base inválida/);
  await assert.rejects(() => flow.listTickets(admin, fakeDb, { technicianId: 'abc' }), /Técnico inválido/);
  await assert.rejects(() => flow.listTickets(admin, fakeDb, { priority: 'super' }), /Prioridad inválida/);
  await assert.rejects(() => flow.listTickets(admin, fakeDb, { dateFrom: '21/12/2026' }), /Fecha inicial inválida/);
  await assert.rejects(() => flow.listTickets(admin, fakeDb, { dateTo: 'invalida' }), /Fecha final inválida/);
});
