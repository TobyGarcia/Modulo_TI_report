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

test('dashboard filtra por base PERU/YL y devuelve KPIs del flujo v2 de Mesa de Ayuda e Insumos', async () => {
  const app = express();
  app.use('/dashboard', require('../src/routes/dashboard.routes'));
  const server = app.listen(0);
  const original = pool.query;
  const capturedParams = [];
  pool.query = async (sql, params = []) => {
    const auth = sessionFixture(sql, params, { 2: { role: 'admin' } }); if (auth) return auth;
    capturedParams.push({ sql, params });
    if (sql.includes('AS preventivos_completados')) {
      return { rows: [{ preventivos: 6, correctivos: 2, realizados: 5, programados: 2, en_proceso: 1, preventivos_completados: 4, preventivos_evaluados: 6 }] };
    }
    if (sql.includes('as resguardo') && sql.includes('FROM tipos_equipo')) {
      return {
        rows: [
          { tipo_id: 1, tipo_nombre: 'Equipo de Cómputo', cantidad: 92, asignados: 74, resguardo: 18, mantenimiento: 0, bajas: 5, por_validar: 0 },
          { tipo_id: 2, tipo_nombre: 'Redes y Comunicaciones', cantidad: 74, asignados: 48, resguardo: 26, mantenimiento: 0, bajas: 2, por_validar: 0 },
        ],
      };
    }
    if (sql.includes('AS sin_asignar')) {
      return { rows: [{ total: 14, recibidos: 3, sin_asignar: 2, asignados: 2, en_proceso: 3, activos: 8, finalizados: 6, rechazados: 0, prioritarios_activos: 2, finalizados_mes: 4, con_reporte_pdf: 6, total_calificados: 5, promedio_satisfaccion: '4.8' }] };
    }
    if (sql.includes('AS base_clave')) {
      return { rows: [{ id: 101, folio: 'ITZ-20261221-000101', estado: 'nuevo', prioridad: 'urgente', motivo_grupo: 'Soporte Técnico', motivo_opcion: 'Internet', solicitante_nombre: 'Ana', tecnico_nombre: null, base_clave: 'PERU' }] };
    }
    if (sql.includes('AS stock_bajo')) {
      return { rows: [{ total_activos: 18, sin_stock: 1, stock_bajo: 3 }] };
    }
    if (sql.includes('s.centro_stock_id AS centro')) {
      return { rows: [{ id: 5, codigo: 'INS-05', nombre: 'Pasta térmica', unidad_medida: 'g', centro: 'PERU', stock_actual: 0, stock_minimo: 4 }] };
    }
    if (/SELECT COUNT\(\*\)\s+FROM/i.test(sql)) return { rows: [{ count: '12' }] };
    return { rows: [] };
  };
  const token = jwt.sign({ id: 2, role: 'admin', session_version: 1 }, JWT_SECRET, { algorithm: 'HS256', issuer: 'sistema-qr', audience: 'sistema-qr-web' });
  const baseUrl = `http://127.0.0.1:${server.address().port}/dashboard/stats`;
  try {
    const resPeru = await fetch(`${baseUrl}?base=Base%20Peru`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(resPeru.status, 200);
    const bodyPeru = await resPeru.json();
    assert.equal(bodyPeru.baseActiva, 'PERU');
    assert.equal(bodyPeru.porCategoria.length, 2);
    assert.equal(bodyPeru.porCategoria[0].tipo_nombre, 'Equipo de Cómputo');
    assert.equal(bodyPeru.porCategoria[0].asignados, 74);
    assert.equal(bodyPeru.porCategoria[0].resguardo, 18);
    assert.equal(bodyPeru.porCategoria[1].resguardo, 26);
    assert.equal(bodyPeru.mesaTickets.resumen.activos, 8);
    assert.equal(bodyPeru.mesaTickets.resumen.sin_asignar, 2);
    assert.equal(bodyPeru.mesaTickets.resumen.en_proceso, 3);
    assert.equal(bodyPeru.mesaTickets.resumen.finalizados, 6);
    assert.equal(bodyPeru.mesaTickets.resumen.promedio_satisfaccion, 4.8);
    assert.equal(bodyPeru.mesaTickets.tickets.length, 1);
    assert.equal(bodyPeru.insumosResumen.sin_stock, 1);
    assert.equal(bodyPeru.insumosResumen.stock_bajo, 3);
    assert.equal(bodyPeru.insumosResumen.alertas[0].centro, 'PERU');
    assert.ok(capturedParams.every((entry) => entry.params[0] === 'PERU'));

    capturedParams.length = 0;
    const resYl = await fetch(`${baseUrl}?base=YL`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(resYl.status, 200);
    const bodyYl = await resYl.json();
    assert.equal(bodyYl.baseActiva, 'YL');
    assert.ok(capturedParams.every((entry) => entry.params[0] === 'YL'));
  } finally {
    pool.query = original;
    await new Promise(resolve => server.close(resolve));
  }
});
