const { sessionFixture } = require('./helpers/session-fixture');
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
process.env.JWT_SECRET = 'test-avisos-secret';
const dbPath = require.resolve('../src/config/db');
const messages = [{ id: 1, autor_id: 20, autor_rol: 'cliente', empleado_id: 10 }, { id: 2, autor_id: 21, autor_rol: 'tecnico', empleado_id: 11 }];
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: {
  async query(sql, params) {
    const auth = sessionFixture(sql, params, { 1: { role: 'cliente', empleado_id: 10 }, 2: { role: 'admin' }, 3: { role: 'tecnico', empleado_id: 10 } }); if (auth) return auth;
    assert.match(sql, /t\.empleado_id = \$2/);
    const visible = messages.filter(m => params[0] !== 'cliente' || m.empleado_id === params[1]);
    if (sql.includes('MAX(m.id)')) return { rows: [{ cursor: Math.max(0, ...visible.map(m => m.id)) }] };
    assert.match(sql, /m\.autor_rol/);
    return { rows: visible.filter(m => m.id > params[2]).map(m => ({ id: m.id, autor_id: m.autor_id, autor_rol: m.autor_rol, ticket_id: m.id, folio: `QA-${m.id}` })) };
  }
} };
const app = express(); app.use('/api/tickets', require('../src/routes/tickets.routes'));
const server = app.listen(0, '127.0.0.1'); after(() => server.close());
const token = (role, empleado_id) => jwt.sign({ id: role === 'cliente' ? 1 : role === 'admin' ? 2 : 3, role, empleado_id, session_version: 1 }, process.env.JWT_SECRET, { issuer: 'sistema-qr', audience: 'sistema-qr-web' });
async function get(auth, query = '') {
  if (!server.listening) await new Promise(resolve => server.once('listening', resolve));
  return fetch(`http://127.0.0.1:${server.address().port}/api/tickets/mensajes/avisos${query}`, { headers: { authorization: `Bearer ${auth}` } });
}
test('los avisos respetan la identidad y comienzan sin reproducir historial', async () => {
  const client = token('cliente', 10);
  assert.deepEqual(await (await get(client)).json(), { cursor: 1, mensajes: [] });
  const result = await (await get(client, '?after=0')).json();
  assert.deepEqual(result.mensajes.map(m => m.id), [1]);
  assert.equal(result.mensajes[0].autor_rol, 'cliente');
  assert.deepEqual((await (await get(token('admin'), '?after=0')).json()).mensajes.map(m => m.id), [1, 2]);
  assert.equal((await get(client, '?after=-1')).status, 400);
  assert.equal((await get(token('tecnico', 10))).status, 403);
});
