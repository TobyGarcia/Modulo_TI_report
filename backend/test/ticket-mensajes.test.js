const { sessionFixture } = require('./helpers/session-fixture');
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'test-mensajes-secret';
const dbPath = require.resolve('../src/config/db');
const messages = [];
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: {
  async query(sql, params) {
    const auth = sessionFixture(sql, params, { 1: { role: 'cliente', empleado_id: 10 }, 2: { role: 'cliente', empleado_id: 11 }, 20: { role: 'tecnico', empleado_id: 30 } }); if (auth) return auth;
    const q = sql.replace(/\s+/g, ' ').toLowerCase();
    if (q.includes('select t.id from tickets_mantenimiento t')) {
      const [id, userId, role, employeeId] = params;
      const authorized = id === 1 && ((role === 'cliente' && employeeId === 10) || (role === 'tecnico' && userId === 20));
      return { rows: authorized ? [{ id: 1 }] : [] };
    }
    if (q.startsWith('insert into mensajes_tickets')) {
      const message = { id: messages.length + 1, contenido: params[4], autor_nombre: params[2], autor_rol: params[3] };
      messages.push(message);
      return { rows: [message] };
    }
    if (q.startsWith('select id, contenido')) return { rows: messages };
    throw new Error('Unexpected query: ' + q);
  }
} };
const app = express();
app.use(express.json());
app.use('/api/tickets', require('../src/routes/tickets.routes'));
const server = app.listen(0, '127.0.0.1');
after(() => server.close());
const token = (id, role, empleado_id) => jwt.sign({ id, role, empleado_id, nombre: role, session_version: 1 }, process.env.JWT_SECRET, { issuer: 'sistema-qr', audience: 'sistema-qr-web' });
async function request(auth, method = 'GET', body) {
  if (!server.listening) await new Promise(resolve => server.once('listening', resolve));
  return fetch(`http://127.0.0.1:${server.address().port}/api/tickets/1/mensajes`, { method, headers: { authorization: `Bearer ${auth}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
}

test('el cliente y técnico autorizados comparten mensajes sin acceso a terceros', async () => {
  const client = token(1, 'cliente', 10);
  const technician = token(20, 'tecnico', 30);
  const stranger = token(2, 'cliente', 11);
  assert.equal((await request(client, 'POST', { contenido: '  Ya estoy disponible  ' })).status, 201);
  const response = await request(technician);
  assert.equal(response.status, 200);
  assert.equal((await response.json())[0].contenido, 'Ya estoy disponible');
  assert.equal((await request(stranger)).status, 403);
  assert.equal((await request(technician, 'POST', { contenido: '  ' })).status, 400);
});
