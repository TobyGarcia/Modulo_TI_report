const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const { sessionFixture } = require('./helpers/session-fixture');
const pool = require('../src/config/db');
const { JWT_SECRET } = require('../src/middleware/auth.middleware');

// Call HTTP routes directly: hiding a button in React does not enforce access.
const tiOnly = [
  ['GET', '/dashboard/stats'],
  ['GET', '/equipos'], ['GET', '/equipos/public/1'], ['GET', '/equipos/1'],
  ['GET', '/equipos/computo'], ['GET', '/equipos/miscelaneos'],
  ['GET', '/equipos/tecnico/mi-base'], ['GET', '/equipos/1/qr'], ['GET', '/equipos/info/network-ip'],
  ['GET', '/auditorias/equipo/1'], ['GET', '/empleados'], ['GET', '/catalogos'],
  ['GET', '/asignaciones/historial'], ['GET', '/asignaciones/equipos/1/historial-asignaciones'],
  ['POST', '/asignaciones/equipos/1/asignar'], ['POST', '/asignaciones/equipos/1/desasignar'],
  ['POST', '/asignaciones/equipos/1/reasignar'],
  ['GET', '/mantenimientos'], ['GET', '/mantenimientos/equipo/1'], ['GET', '/mantenimientos/1'],
  ['GET', '/mantenimientos/programa-anual'], ['GET', '/mantenimientos/programa-anual/excel'],
  ['PUT', '/mantenimientos/programa-anual/celda'], ['PUT', '/mantenimientos/programa-anual/notas'],
  ['POST', '/mantenimientos/programar'], ['POST', '/mantenimientos/reporte'],
  ['PUT', '/mantenimientos/1'], ['DELETE', '/mantenimientos/1'],
  ['GET', '/insumos'], ['GET', '/insumos/centros'], ['GET', '/insumos/item/1'],
  ['POST', '/insumos'], ['PUT', '/insumos/1'], ['DELETE', '/insumos/1'],
  ['POST', '/insumos/1/reabastecer'], ['GET', '/insumos/historial/movimientos'],
  ['GET', '/insumos/servicios/list'], ['POST', '/insumos/servicios/list'],
  ['GET', '/insumos/recetas/list'], ['POST', '/insumos/recetas/list'],
  ['PUT', '/insumos/recetas/list/1'], ['DELETE', '/insumos/recetas/list/1'], ['GET', '/insumos/reportes/consumo'],
  ['GET', '/tickets/tecnico/pool'], ['GET', '/tickets/tecnico/mis-tickets'], ['GET', '/tickets/1'],
  ['GET', '/tickets/1/emails'], ['PUT', '/tickets/1/tomar'], ['PUT', '/tickets/1/iniciar'],
  ['PUT', '/tickets/1/vincular-reporte'], ['PUT', '/tickets/1/vincular-equipo'],
  ['POST', '/tickets/1/finalizar'], ['POST', '/tickets/1/resolver']
];
const managementOnly = [
  ['GET', '/bajas'], ['GET', '/bajas/equipo/1'], ['POST', '/bajas/equipos/1/baja'], ['POST', '/bajas/equipos/1/restaurar'],
  ['GET', '/salidas'], ['GET', '/salidas/1'], ['POST', '/salidas'], ['PUT', '/salidas/1'], ['DELETE', '/salidas/1'],
  ['POST', '/auditorias/importar'], ['GET', '/equipos/export'], ['POST', '/equipos'],
  ['POST', '/equipos/import'], ['PUT', '/equipos/1'], ['DELETE', '/equipos/1'],
  ['GET', '/usuarios/tecnicos'], ['GET', '/m365'], ['GET', '/m365/1'], ['POST', '/m365'], ['PUT', '/m365/1'], ['DELETE', '/m365/1'],
  ['GET', '/tickets'], ['GET', '/tickets/reportes'], ['GET', '/tickets/reportes/1/pdf'],
  ['GET', '/tickets/stats/resumen'], ['GET', '/tickets/supervisor/pendientes'],
  ['PUT', '/tickets/1/aprobar-asignar'], ['PUT', '/tickets/1/rechazar']
];
const adminOnly = [
  ['GET', '/usuarios'], ['POST', '/usuarios'], ['PUT', '/usuarios/1'], ['DELETE', '/usuarios/1'], ['POST', '/usuarios/1/generar-pin'],
  ['GET', '/empleados/1'], ['POST', '/empleados'], ['PUT', '/empleados/1'], ['DELETE', '/empleados/1'],
  ['POST', '/empleados/1/generar-pin'], ['POST', '/empleados/import-csv'],
  ...['tipos-equipo', 'empresas', 'bases', 'areas'].flatMap(name => [
    ['POST', '/catalogos/' + name], ['PUT', '/catalogos/' + name + '/1'], ['DELETE', '/catalogos/' + name + '/1']
  ]),
  ['POST', '/catalogos/procedimientos-mantenimiento'], ['PUT', '/catalogos/procedimientos-mantenimiento/1'],
  ['GET', '/remote/status'], ['PUT', '/tickets/1/reasignar'],
  ['POST', '/tickets/reportes/1/regenerar'], ['POST', '/tickets/test-email']
];
const clientOnly = [
  ['GET', '/equipos/mis-asignados'], ['GET', '/equipos/recursos-soporte?recurso=impresora'],
  ['POST', '/tickets'], ['GET', '/tickets/cliente/mis-tickets'], ['POST', '/tickets/cliente/1/calificar']
];

test('matriz de permisos: anónimo y roles ajenos no leen ni modifican datos de ningún módulo', async t => {
  const accounts = { 1: { role: 'cliente' }, 2: { role: 'tecnico' }, 3: { role: 'supervisor' }, 4: { role: 'admin' } };
  const app = express();
  app.use(express.json());
  for (const name of ['asignaciones', 'auditorias', 'bajas', 'catalogos', 'dashboard', 'empleados', 'equipos',
    'insumos', 'm365', 'mantenimientos', 'remote', 'salidas', 'tickets', 'usuarios']) {
    app.use('/' + name, require('../src/routes/' + name + '.routes'));
  }
  const originalQuery = pool.query, originalConnect = pool.connect;
  let businessQueries = 0, checks = 0;
  pool.query = async (sql, params) => {
    const session = sessionFixture(sql, params, accounts);
    if (session) return session;
    businessQueries++;
    throw new Error('Una petición denegada no debe consultar datos del módulo');
  };
  pool.connect = async () => { businessQueries++; throw new Error('Una petición denegada no debe iniciar transacciones'); };
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const tokens = Object.fromEntries(Object.entries(accounts).map(([id, account]) => [id,
    jwt.sign({ id: Number(id), empleado_id: Number(id), role: account.role, session_version: 1 }, JWT_SECRET,
      { algorithm: 'HS256', issuer: 'sistema-qr', audience: 'sistema-qr-web', expiresIn: '5m' })]));
  const denied = async (routes, ids) => {
    for (const id of ids) for (const [method, route] of routes) {
      const response = await fetch(base + route, { method, headers: { 'Content-Type': 'application/json',
        ...(id ? { Authorization: 'Bearer ' + tokens[id] } : {}) },
        ...(['POST', 'PUT'].includes(method) ? { body: '{}' } : {}) });
      assert.equal(response.status, id ? 403 : 401, `${id ? accounts[id].role : 'anónimo'} ${method} ${route}`);
      await response.arrayBuffer();
      checks++;
    }
  };
  try {
    await denied([...tiOnly, ...managementOnly, ...adminOnly, ...clientOnly], [0]);
    await denied(tiOnly, [1]);
    await denied(managementOnly, [1, 2]);
    await denied(adminOnly, [1, 2, 3]);
    await denied(clientOnly, [2, 3, 4]);
    await denied([['GET', '/tickets/tecnico/notificaciones'], ['PUT', '/tickets/tecnico/notificaciones/leidas']], [1, 3, 4]);
    assert.equal(businessQueries, 0);
    t.diagnostic(`${checks} peticiones denegadas correctamente; 0 consultas de negocio y 0 transacciones`);
  } finally {
    pool.query = originalQuery;
    pool.connect = originalConnect;
    await new Promise(resolve => server.close(resolve));
  }
});
