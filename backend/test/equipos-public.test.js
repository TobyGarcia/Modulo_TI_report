const { sessionFixture } = require('./helpers/session-fixture');
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('../src/config/db');
const { JWT_SECRET } = require('../src/middleware/auth.middleware');
const router = require('../src/routes/equipos.routes');

test('la consulta de equipos exige personal de TI', async () => {
  const originalQuery = pool.query;
  let queries = 0;
  pool.query = async (sql, params) => { const auth = sessionFixture(sql, params, { 1: { role: 'cliente' }, 2: { role: 'tecnico' } }); if (auth) return auth; queries++; return { rows: [{ id: 1, serial: 'privado' }] }; };
  const app = express();
  app.use('/api/equipos', router);
  const server = app.listen(0);
  try {
    await new Promise(resolve => server.once('listening', resolve));
    const url = `http://127.0.0.1:${server.address().port}/api/equipos/public/1`;
    const token = role => jwt.sign({ id: role === 'cliente' ? 1 : 2, role, session_version: 1 }, JWT_SECRET, { algorithm: 'HS256', issuer: 'sistema-qr', audience: 'sistema-qr-web' });
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await fetch(url, { headers: { Authorization: `Bearer ${token('cliente')}` } })).status, 403);
    assert.equal(queries, 0);
    assert.equal((await fetch(url, { headers: { Authorization: `Bearer ${token('tecnico')}` } })).status, 200);
    assert.equal(queries, 1);
  } finally {
    pool.query = originalQuery;
    await new Promise(resolve => server.close(resolve));
  }
});
