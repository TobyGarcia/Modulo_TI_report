const { sessionFixture } = require('./helpers/session-fixture');
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'qa-test-secret-only';
const dbPath = require.resolve('../src/config/db');
let existing = null;
let inserts = 0;
const blockedStates = ['nuevo', 'pendiente_aprobacion', 'abierto', 'asignado', 'en_proceso', 'resuelto'];
const db = {
  async connect() { return { query: db.query, release() {} }; },
  async query(sql, params) {
    const auth = sessionFixture(sql, params, { 9: { role: 'cliente', empleado_id: 42 } }); if (auth) return auth;
    const q = sql.replace(/\s+/g, ' ').trim().toLowerCase();
    if (['begin', 'commit', 'rollback'].includes(q)) return { rows: [] };
    if (q.startsWith('select area from empleados')) return { rows: [{ area: 'TI' }] };
    if (q.startsWith('select count(*)')) return { rows: [{ total: inserts }] };
    if (q.startsWith('select base_id from empleados')) return { rows: [{ base_id: 1 }] };
    if (q.startsWith('select id, folio, calificacion_pendiente from tickets_mantenimiento')) {
      assert.match(q, /estado in \('nuevo', 'pendiente_aprobacion', 'abierto', 'asignado', 'en_proceso', 'resuelto'\)/);
      return { rows: existing && (existing.calificacion_pendiente || blockedStates.includes(existing.estado)) ? [existing] : [] };
    }
    if (q.startsWith('insert into tickets_mantenimiento')) { inserts++; return { rows: [{ id: 2, folio: 'QA-2', estado: 'nuevo', base_id: 1 }] }; }
    if (q.startsWith('select u.id from usuarios')) return { rows: [] };
    throw new Error(`Consulta inesperada: ${q}`);
  }
};
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: db };
const app = express(); app.use(express.json()); app.use('/api/tickets', require('../src/routes/tickets.routes'));
const server = app.listen(0, '127.0.0.1');
after(() => server.close());
const token = jwt.sign({ role: 'cliente', id: 9, empleado_id: 42, session_version: 1 }, process.env.JWT_SECRET, { issuer: 'sistema-qr', audience: 'sistema-qr-web' });
async function create() {
  if (!server.listening) await new Promise(resolve => server.once('listening', resolve));
  return fetch(`http://127.0.0.1:${server.address().port}/api/tickets`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ solicitante_nombre: 'Empleado', descripcion_problema: 'Falla', fotos_evidencia: [] }) });
}
test('el endpoint antiguo deja de crear solicitudes; el nuevo flujo permite varias sin encuesta', async () => {
  for (const estado of ['nuevo', 'abierto', 'asignado', 'en_proceso']) {
    existing = { id: 1, folio: 'QA-1', estado, calificacion_pendiente: false };
    assert.equal((await create()).status, 409, estado);
  }
  existing = { id: 1, folio: 'QA-1', estado: 'cerrado', calificacion_pendiente: true };
  assert.equal((await create()).status, 409);
  assert.equal(inserts, 0);
});
test('el endpoint antiguo tampoco crea solicitudes después de cerrar; remite al nuevo flujo', async () => {
  for (const estado of ['cerrado', 'rechazado']) {
    existing = { id: 1, folio: 'QA-1', estado, calificacion_pendiente: false };
    assert.equal((await create()).status, 409, estado);
  }
});
