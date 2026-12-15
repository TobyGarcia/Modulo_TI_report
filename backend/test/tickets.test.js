const { sessionFixture } = require('./helpers/session-fixture');
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'qa-test-secret-only';
const dbPath = require.resolve('../src/config/db');
let ticket = {};
let report = null;
let snapshot = null;
let failReport = false;
const accessToken = 'test-private-token';
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: {
  async connect() { return { query: this.query.bind(this), release() {} }; },
  async query(sql, params) {
    const auth = sessionFixture(sql, params, { 7: { role: 'tecnico' }, 8: { role: 'tecnico' }, 9: { role: 'cliente', empleado_id: 42 }, 10: { role: 'admin' } }); if (auth) return auth;
    const q = sql.replace(/\s+/g, ' ').trim().toLowerCase();
    if (q.startsWith('select to_jsonb(t)')) return {rows:[{workflow_version:1}]};
    if (q === 'begin') { snapshot = { ...ticket }; return { rows: [] }; }
    if (q === 'commit') { snapshot = null; return { rows: [] }; }
    if (q === 'rollback') { if (snapshot) ticket = snapshot; snapshot = null; return { rows: [] }; }
    if (q.startsWith('select e.id from empleados e join tickets_mantenimiento')) return { rows: [] };
    if (q.startsWith('select t.*, e.hostname as equipo_hostname')) return { rows: [{ ...ticket }] };
    if (q.startsWith('insert into reportes_tickets')) { if (failReport) throw new Error('fallo de almacenamiento'); report = params[1]; return { rows: [] }; }
    if (q.startsWith('select ticket_id from reportes_tickets')) return { rows: report && ticket.id === params[0] ? [{ ticket_id: params[0] }] : [] };
    if (q.startsWith('update reportes_tickets set pdf')) { if (failReport) throw new Error('fallo de almacenamiento'); report = params[1]; return { rows: [] }; }
    if (q.startsWith('select pdf from reportes_tickets')) return { rows: report ? [{ pdf: report }] : [] };
    if (q.includes('from reportes_tickets r join tickets_mantenimiento')) return { rows: report ? [{ id: ticket.id, folio: ticket.folio }] : [] };
    if (q.startsWith('select id from tickets_mantenimiento')) return { rows: ticket.id === params[0] && ticket.tecnico_id === params[1] ? [ticket] : [] };
    if (q.startsWith('select id from usuarios')) return { rows: [] };
    if (q.startsWith('update tickets_mantenimiento')) {
      let allowed = false;
      if (q.includes("set estado = 'abierto'")) allowed = ticket.id === params[2] && ticket.estado === 'nuevo';
      else if (q.includes("set estado = 'en_proceso'")) allowed = ticket.id === params[0] && ['abierto', 'asignado'].includes(ticket.estado);
      else if (q.includes("set estado = 'cerrado'")) allowed = ticket.id === params[2] && ticket.estado === 'en_proceso';
      else if (q.includes('calificacion_servicio = $1')) {
        const owner = q.includes('empleado_id = $4') ? params[3] === ticket.empleado_id : params[3] === ticket.cliente_token_hash;
        allowed = ticket.id === params[2] && owner && ticket.estado === 'cerrado' && ticket.calificacion_servicio == null;
      } else throw new Error('Unexpected UPDATE: ' + q);
      if (!allowed) return { rows: [] };
      if (q.includes("estado = 'abierto'")) { ticket.estado = 'abierto'; ticket.tecnico_id = params[0]; }
      else if (q.includes("set estado = 'en_proceso'")) ticket.estado = 'en_proceso';
      else if (q.includes("set estado = 'cerrado'")) ticket.estado = 'cerrado';
      else ticket.calificacion_servicio = params[0];
      return { rows: [{ ...ticket }] };
    }
    throw new Error('Unexpected query: ' + q);
  }
} };
const app = express();
app.use(express.json());
app.use('/api/tickets', require('../src/routes/tickets.routes'));
const server = app.listen(0, '127.0.0.1');
after(() => server.close());
const token = (role, id, empleado_id) => jwt.sign({ role, id, empleado_id, nombre: role, session_version: 1 }, process.env.JWT_SECRET, { issuer: 'sistema-qr', audience: 'sistema-qr-web' });
const tecnico = token('tecnico', 7);
const other = token('tecnico', 8);
const cliente = token('cliente', 9, 42);
const admin = token('admin', 10);
async function request(path, method, auth, body) {
  if (!server.listening) await new Promise(resolve => server.once('listening', resolve));
  return fetch(`http://127.0.0.1:${server.address().port}/api/tickets${path}`, { method, headers: { ...(auth ? { authorization: `Bearer ${auth}` } : {}), 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
function reset(estado = 'nuevo') { report = null; failReport = false; ticket = { id: 1, folio: 'QA-1', estado, empleado_id: 42, tecnico_id: 7, cliente_token_hash: crypto.createHash('sha256').update(accessToken).digest('hex') }; }

test('pool asigna una sola vez y bloquea otro técnico', async () => {
  reset();
  assert.equal((await request('/1/tomar', 'PUT', tecnico)).status, 200);
  assert.equal((await request('/1/tomar', 'PUT', other)).status, 409);
  assert.equal((await request('/1/iniciar', 'PUT', other)).status, 403);
  assert.equal((await request('/1/iniciar', 'PUT', tecnico)).status, 200);
});
test('finalización exige diagnóstico, solución y estado en proceso', async () => {
  reset('abierto');
  assert.equal((await request('/1/finalizar', 'POST', tecnico, {})).status, 400);
  assert.equal((await request('/1/finalizar', 'POST', tecnico, { diagnostico: 'D', solucion: 'S' })).status, 409);
  ticket.estado = 'en_proceso';
  assert.equal((await request('/1/finalizar', 'POST', tecnico, { diagnostico: 'D', solucion: 'S' })).status, 200);
});
test('cliente sólo puede calificar una vez tickets cerrados propios', async () => {
  reset('nuevo');
  assert.notEqual((await request('/cliente/1/calificar', 'POST', cliente, { calificacion: 5 })).status, 200);
  ticket.estado = 'cerrado';
  assert.equal((await request('/cliente/1/calificar', 'POST', cliente, { calificacion: 5 })).status, 200);
  assert.equal(report.subarray(0, 5).toString(), '%PDF-');
  assert.notEqual((await request('/cliente/1/calificar', 'POST', cliente, { calificacion: 5 })).status, 200);
});
test('código privado sólo permite calificar tickets cerrados', async () => {
  reset('en_proceso');
  assert.notEqual((await request('/1/calificar', 'POST', null, { calificacion: 4, access_token: accessToken })).status, 200);
  ticket.estado = 'cerrado';
  assert.equal((await request('/1/calificar', 'POST', null, { calificacion: 4, access_token: accessToken })).status, 200);
  assert.equal(report.subarray(0, 5).toString(), '%PDF-');
});
test('la calificación se revierte si falla guardar el PDF', async () => {
  reset('cerrado'); failReport = true;
  assert.equal((await request('/cliente/1/calificar', 'POST', cliente, { calificacion: 4 })).status, 500);
  assert.equal(ticket.calificacion_servicio, undefined);
  failReport = false;
  assert.equal((await request('/cliente/1/calificar', 'POST', cliente, { calificacion: 4 })).status, 200);
});
test('sólo TI autorizado consulta y descarga los reportes', async () => {
  reset('cerrado');
  assert.equal((await request('/cliente/1/calificar', 'POST', cliente, { calificacion: 4 })).status, 200);
  assert.equal((await request('/reportes', 'GET', cliente)).status, 403);
  assert.equal((await request('/reportes/1/pdf', 'GET', tecnico)).status, 403);
  assert.equal((await request('/reportes', 'GET', admin)).status, 200);
  const response = await request('/reportes/1/pdf', 'GET', admin);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /application\/pdf/);
  assert.equal(Buffer.from(await response.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
});
test('conserva el PDF histórico e impide sobrescribirlo', async () => {
  reset('cerrado');
  assert.equal((await request('/reportes/1/regenerar', 'POST', admin)).status, 404);
  assert.equal((await request('/cliente/1/calificar', 'POST', cliente, { calificacion: 4 })).status, 200);
  assert.equal((await request('/reportes/1/regenerar', 'POST', tecnico)).status, 403);
  const historical = Buffer.from(report);
  assert.equal((await request('/reportes/1/regenerar', 'POST', admin)).status, 409);
  assert.deepEqual(report, historical);
  assert.equal(ticket.calificacion_servicio, 4);
  assert.equal(ticket.estado, 'cerrado');
  assert.equal(report.subarray(0, 5).toString(), '%PDF-');
});
