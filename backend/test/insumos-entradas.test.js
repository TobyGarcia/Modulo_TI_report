const { sessionFixture } = require('./helpers/session-fixture');
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('../src/config/db');
const { JWT_SECRET } = require('../src/middleware/auth.middleware');

test('entrada por presentación crea lote y aumenta unidades del centro', async () => {
  const calls = [];
  const client = { query: async (sql, values) => {
    calls.push({ sql, values });
    if (sql.includes('SELECT unidad_medida')) return { rows: [{ unidad_medida: 'Pza', presentacion: '12' }] };
    if (sql.includes('INSERT INTO lotes_insumos')) return { rows: [{ id: 3 }] };
    if (sql.includes('INSERT INTO stock_insumos_centros')) return { rows: [{ stock_actual: 24 }] };
    return { rows: [] };
  }, release() {} };
  const oldQuery = pool.query;
  pool.query = async (sql, params) => { const auth = sessionFixture(sql, params, { 1: { role: 'admin' } }); if (auth) return auth; throw new Error('Unexpected query: ' + sql); };
  const old = pool.connect;
  pool.connect = async () => client;
  const app = express(); app.use(express.json()); app.use('/insumos', require('../src/routes/insumos.routes'));
  const server = app.listen(0);
  const token = jwt.sign({ id: 1, role: 'admin', session_version: 1 }, JWT_SECRET, { algorithm: 'HS256', issuer: 'sistema-qr', audience: 'sistema-qr-web' });
  try {
    const result = await fetch(`http://127.0.0.1:${server.address().port}/insumos/1/reabastecer`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ centro_stock_id: 'YL', cantidad: 2, modo_cantidad: 'presentaciones' })
    });
    assert.equal(result.status, 200);
    const lote = calls.find(x => x.sql.includes('INSERT INTO lotes_insumos'));
    assert.equal(lote.values[1], 'YL'); assert.equal(lote.values[3], 24); assert.equal(lote.values[4], null);
    assert.ok(calls.some(x => x.sql === 'COMMIT'));
  } finally { pool.query = oldQuery; pool.connect = old; await new Promise(resolve => server.close(resolve)); }
});
