const { sessionFixture } = require('./helpers/session-fixture');
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('../src/config/db');
const { JWT_SECRET } = require('../src/middleware/auth.middleware');
const router = require('../src/routes/equipos.routes');

test('el endpoint QR utiliza el origen público configurado y conserva compatibilidad con Render', async () => {
  const previous = Object.fromEntries(['NODE_ENV', 'PUBLIC_QR_BASE_URL', 'CORS_ORIGINS'].map(key => [key, process.env[key]]));
  const originalQuery = pool.query;
  pool.query = async (sql, params) => sessionFixture(sql, params, { 1: { role: 'tecnico' } }) || ({ rows: [{ id: 42, serial: 'PRUEBA', hostname: 'ITZCAMACHA', tipo_equipo_id: 1 }] });
  const app = express();
  app.use('/api/equipos', router);
  const server = app.listen(0);
  try {
    await new Promise(resolve => server.once('listening', resolve));
    const endpoint = `http://127.0.0.1:${server.address().port}/api/equipos/42/qr?host=host-no-confiable.example`;
    const token = jwt.sign({ id: 1, role: 'tecnico', session_version: 1 }, JWT_SECRET, { algorithm: 'HS256', issuer: 'sistema-qr', audience: 'sistema-qr-web' });
    const headers = { Authorization: `Bearer ${token}` };
    assert.equal((await fetch(endpoint)).status, 401);

    process.env.NODE_ENV = 'production';
    process.env.PUBLIC_QR_BASE_URL = 'https://inventario.ejemplo.com/';
    process.env.CORS_ORIGINS = 'https://pruebas.onrender.com';
    let response = await fetch(endpoint, { headers: { ...headers, Host: 'host-no-confiable.example', 'X-Forwarded-Host': 'host-no-confiable.example' } });
    assert.equal(response.status, 200);
    let body = await response.json();
    assert.equal(body.targetUrl, 'https://inventario.ejemplo.com/scan/ITZCAMACHA');
    assert.match(body.qrDataUrl, /^data:image\/png;base64,/);

    delete process.env.PUBLIC_QR_BASE_URL;
    response = await fetch(endpoint, { headers });
    assert.equal(response.status, 200);
    body = await response.json();
    assert.equal(body.targetUrl, 'https://pruebas.onrender.com/scan/ITZCAMACHA');

    process.env.PUBLIC_QR_BASE_URL = 'http://inseguro.example';
    assert.equal((await fetch(endpoint, { headers })).status, 503);
    delete process.env.PUBLIC_QR_BASE_URL;
    process.env.CORS_ORIGINS = '*';
    assert.equal((await fetch(endpoint, { headers })).status, 503);

    process.env.NODE_ENV = 'development';
    response = await fetch(`http://127.0.0.1:${server.address().port}/api/equipos/42/qr?host=192.168.1.20`, { headers });
    assert.equal((await response.json()).targetUrl, 'http://192.168.1.20:5173/scan/ITZCAMACHA');
  } finally {
    pool.query = originalQuery;
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await new Promise(resolve => server.close(resolve));
  }
});
