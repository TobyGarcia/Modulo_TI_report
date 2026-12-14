const { sessionFixture } = require('./helpers/session-fixture');
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../src/middleware/auth.middleware');
const pool = require('../src/config/db');

test('inventario y M365 rechazan clientes antes de consultar datos', async () => {
  const app = express();
  app.use(express.json());
  app.use('/insumos', require('../src/routes/insumos.routes'));
  app.use('/m365', require('../src/routes/m365.routes'));
  const server = app.listen(0);
  const originalQuery = pool.query;
  let queries = 0;
  pool.query = async (sql, params) => { const auth = sessionFixture(sql, params, { 1: { role: 'cliente' } }); if (auth) return auth; queries++; throw new Error('No debe consultar la base'); };
  try {
    const token = jwt.sign({ id: 1, role: 'cliente', session_version: 1 }, JWT_SECRET, { algorithm: 'HS256', issuer: 'sistema-qr', audience: 'sistema-qr-web' });
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const [method, path] of [
      ['GET', '/insumos'], ['POST', '/insumos'], ['PUT', '/insumos/1'],
      ['DELETE', '/insumos/1'], ['POST', '/insumos/1/reabastecer'],
      ['GET', '/insumos/historial/movimientos'], ['POST', '/insumos/recetas/list'],
      ['GET', '/m365'], ['GET', '/m365/1'], ['POST', '/m365'],
      ['PUT', '/m365/1'], ['DELETE', '/m365/1'],
    ]) {
      const response = await fetch(base + path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(method === 'POST' || method === 'PUT' ? { body: '{}' } : {}) });
      assert.equal(response.status, 403, `${method} ${path}`);
    }
    assert.equal(queries, 0);
  } finally {
    pool.query = originalQuery;
    await new Promise(resolve => server.close(resolve));
  }
});
