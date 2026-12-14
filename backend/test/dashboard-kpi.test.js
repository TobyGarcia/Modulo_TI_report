const { sessionFixture } = require('./helpers/session-fixture');
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../src/middleware/auth.middleware');
const pool = require('../src/config/db');

test('dashboard limita acceso y muestra consumo por insumo, unidad y centro', async () => {
  const app = express();
  app.use('/dashboard', require('../src/routes/dashboard.routes'));
  const server = app.listen(0);
  const original = pool.query;
  let calls = 0;
  pool.query = async (sql, params) => {
    const auth = sessionFixture(sql, params, { 1: { role: 'cliente' }, 2: { role: 'supervisor' } }); if (auth) return auth;
    calls++;
    if (sql.includes('AS preventivos_completados')) return { rows: [{ preventivos: 4, correctivos: 30, realizados: 32, programados: 2, en_proceso: 0, preventivos_completados: 2, preventivos_evaluados: 4 }] };
    if (sql.includes('AS insumo_id')) return { rows: [{ area: 'TI', responsable: 'Ana', centro: 'YL', insumo_id: 1, insumo: 'Pasta', unidad_medida: 'Pza', cantidad: '2' }, { area: 'TI', responsable: 'Ana', centro: 'PERU', insumo_id: 2, insumo: 'Alcohol', unidad_medida: 'Litro', cantidad: '1' }] };
    if (/SELECT COUNT\(\*\)\s+FROM/i.test(sql)) return { rows: [{ count: '1' }] };
    return { rows: [] };
  };
  const token = role => jwt.sign({ id: role === 'cliente' ? 1 : 2, role, session_version: 1 }, JWT_SECRET, { algorithm: 'HS256', issuer: 'sistema-qr', audience: 'sistema-qr-web' });
  const url = `http://127.0.0.1:${server.address().port}/dashboard/stats`;
  try {
    const denied = await fetch(url, { headers: { Authorization: `Bearer ${token('cliente')}` } });
    assert.equal(denied.status, 403);
    assert.equal(calls, 0);
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token('supervisor')}` } });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.kpisMantenimiento.cumplimientoPreventivo, 50);
    assert.equal(data.consumoMateriales.length, 2);
    assert.equal(data.consumoMateriales[0].centro, 'YL');
    assert.equal(data.consumoMateriales[1].unidad_medida, 'Litro');
    assert.equal(data.gastoMateriales, undefined);
  } finally {
    pool.query = original;
    await new Promise(resolve => server.close(resolve));
  }
});
