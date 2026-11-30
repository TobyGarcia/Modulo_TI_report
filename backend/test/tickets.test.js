const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'qa-test-secret-only';
const dbPath = require.resolve('../src/config/db');
let ticket = {};
const accessToken = 'test-private-token';
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: {
  async query(sql, params) {
    const q = sql.replace(/\s+/g, ' ').trim().toLowerCase();
    if (q.startsWith('select id from tickets_mantenimiento')) return { rows: ticket.id === params[0] && ticket.tecnico_id === params[1] ? [ticket] : [] };
    if (q.startsWith('select id from usuarios')) return { rows: [] };
    if (q.startsWith('update tickets_mantenimiento')) {
      let allowed = false;
      if (q.includes("set estado = 'abierto'")) allowed = ticket.id === params[2] && ticket.estado === 'nuevo';
      else if (q.includes("set estado = 'en_proceso'")) allowed = ticket.id === params[0] && ['abierto', 'asignado'].includes(ticket.estado);
      else if (q.includes("set estado = 'resuelto'")) allowed = ticket.id === params[2] && ticket.estado === 'en_proceso';
      else if (q.includes('calificacion_servicio = $1')) {
        const owner = q.includes('empleado_id = $4') ? params[3] === ticket.empleado_id : params[3] === ticket.cliente_token_hash;
        allowed = ticket.id === params[2] && owner && (!q.includes("estado = 'resuelto'") || ticket.estado === 'resuelto');
      } else throw new Error('Unexpected UPDATE: ' + q);
      if (!allowed) return { rows: [] };
      if (q.includes("estado = 'abierto'")) { ticket.estado = 'abierto'; ticket.tecnico_id = params[0]; }
      else if (q.includes("set estado = 'en_proceso'")) ticket.estado = 'en_proceso';
      else if (q.includes("set estado = 'resuelto'")) ticket.estado = 'resuelto';
      else ticket.estado = 'cerrado';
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
const token = (role, id, empleado_id) => jwt.sign({ role, id, empleado_id, nombre: role }, process.env.JWT_SECRET, { issuer: 'sistema-qr', audience: 'sistema-qr-web' });
const tecnico = token('tecnico', 7);
const other = token('tecnico', 8);
const cliente = token('cliente', 9, 42);
async function request(path, method, auth, body) {
  if (!server.listening) await new Promise(resolve => server.once('listening', resolve));
  return fetch(`http://127.0.0.1:${server.address().port}/api/tickets${path}`, { method, headers: { ...(auth ? { authorization: `Bearer ${auth}` } : {}), 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
function reset(estado = 'nuevo') { ticket = { id: 1, folio: 'QA-1', estado, empleado_id: 42, tecnico_id: 7, cliente_token_hash: crypto.createHash('sha256').update(accessToken).digest('hex') }; }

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
test('cliente sólo puede calificar tickets resueltos propios', async () => {
  reset('nuevo');
  assert.notEqual((await request('/cliente/1/calificar', 'POST', cliente, { calificacion: 5 })).status, 200);
  ticket.estado = 'resuelto';
  assert.equal((await request('/cliente/1/calificar', 'POST', cliente, { calificacion: 5 })).status, 200);
  assert.notEqual((await request('/cliente/1/calificar', 'POST', cliente, { calificacion: 5 })).status, 200);
});
test('código privado sólo permite calificar tickets resueltos', async () => {
  reset('en_proceso');
  assert.notEqual((await request('/1/calificar', 'POST', null, { calificacion: 4, access_token: accessToken })).status, 200);
  ticket.estado = 'resuelto';
  assert.equal((await request('/1/calificar', 'POST', null, { calificacion: 4, access_token: accessToken })).status, 200);
});
