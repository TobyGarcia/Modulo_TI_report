const { sessionFixture } = require('./helpers/session-fixture');
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const xlsx = require('xlsx');
const pool = require('../src/config/db');
const { JWT_SECRET } = require('../src/middleware/auth.middleware');
const router = require('../src/routes/mantenimientos.routes');
const { buildProgramaAnualWorkbook } = require('../src/services/excel.service');
const {
  getWeekOfMonth,
  getMonthWeeks,
  buildPlanPorCelda,
  buildRealPorCelda,
  computeProgramaSummary
} = require('../src/services/programa-anual.service');

function invokeRouter(method, url, { body = {}, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const [pathname, queryString = ''] = url.split('?');
    const query = Object.fromEntries(new URLSearchParams(queryString).entries());
    const normalizedHeaders = Object.fromEntries(
      Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])
    );

    const req = {
      method: method.toUpperCase(),
      url,
      originalUrl: url,
      path: pathname,
      query,
      body,
      headers: normalizedHeaders,
      protocol: 'https',
      get(name) {
        return normalizedHeaders[name.toLowerCase()] || (name.toLowerCase() === 'host' ? 'sistema-qr.test' : undefined);
      }
    };

    const res = {
      statusCode: 200,
      headers: {},
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      type(contentType) {
        this.headers['content-type'] = contentType;
        return this;
      },
      set(name, value) {
        this.headers[name.toLowerCase()] = value;
        return this;
      },
      json(payload) {
        this.body = payload;
        resolve(this);
        return this;
      },
      send(payload) {
        this.body = payload;
        resolve(this);
        return this;
      }
    };

    router.handle(req, res, (err) => {
      if (err) reject(err);
      else resolve(res);
    });
  });
}

function makeAuthHeader(role = 'tecnico') {
  const token = jwt.sign(
    { id: role === 'cliente' ? 8 : 7, username: 'carlos', nombre: 'Carlos TI', role, session_version: 1 },
    JWT_SECRET,
    { expiresIn: '1h', issuer: 'sistema-qr', audience: 'sistema-qr-web' }
  );
  return { authorization: `Bearer ${token}` };
}

test('getMonthWeeks y getWeekOfMonth calculan semanas lun-dom entre 4 y 5 semanas', () => {
  // Febrero 2027 empieza en lunes (28 días) => 4 semanas exactas
  const feb2027 = getMonthWeeks(2027, 2);
  assert.equal(feb2027.length, 4);
  assert.deepEqual(feb2027[0], { semana: 1, startDay: 1, endDay: 7, startDate: '2027-02-01', endDate: '2027-02-07' });
  assert.deepEqual(feb2027[3], { semana: 4, startDay: 22, endDay: 28, startDate: '2027-02-22', endDate: '2027-02-28' });

  // Enero 2026 empieza en jueves (31 días) => 5 semanas
  const ene2026 = getMonthWeeks(2026, 1);
  assert.equal(ene2026.length, 5);
  assert.equal(ene2026[0].startDay, 1);
  assert.equal(ene2026[0].endDay, 4); // Jue 1 a Dom 4
  assert.equal(ene2026[1].startDay, 5); // Lun 5
  assert.equal(getWeekOfMonth('2026-01-04'), 1);
  assert.equal(getWeekOfMonth('2026-01-05'), 2);
  assert.equal(getWeekOfMonth('2026-01-31'), 5);

  // Noviembre 2026 empieza en domingo (30 días) => tope 5 semanas
  const nov2026 = getMonthWeeks(2026, 11);
  assert.equal(nov2026.length, 5);
  assert.equal(getWeekOfMonth('2026-11-01'), 1);
  assert.equal(getWeekOfMonth('2026-11-30'), 5);
});

test('buildRealPorCelda y computeProgramaSummary calculan totales y cumplimiento anual', () => {
  const categorias = [
    { id: 1, nombre: 'Equipo de Cómputo', codigo_r1pti1: 'TI-01', frecuencia: 'Semestral' },
    { id: 4, nombre: 'Redes y Comunicaciones', codigo_r1pti1: 'TI-04', frecuencia: 'Anual' }
  ];
  const celdas = [
    { tipo_equipo_id: 1, mes: 1, semana: 2, plan_tarea: '2', real_tarea_manual: null },
    { tipo_equipo_id: 4, mes: 1, semana: 2, plan_tarea: '1', real_tarea_manual: null },
    { tipo_equipo_id: 1, mes: 3, semana: 1, plan_tarea: '4', real_tarea_manual: 'OK' }
  ];
  const realPorCelda = buildRealPorCelda([
    { id: 10, equipo_id: 100, tipo_equipo_id: 1, estado: 'completado', fecha_realizado: '2026-01-07', hostname: 'PC-01', tecnico_nombre: 'Ana' },
    { id: 11, equipo_id: 101, tipo_equipo_id: 1, estado: 'completado', fecha_realizado: '2026-01-08', hostname: 'PC-02', tecnico_nombre: 'Ana' }
  ], 2026);

  assert.equal(realPorCelda['1-1-2'].count, 2);

  const summary = computeProgramaSummary({ anio: 2026, categorias, celdas, realPorCelda });
  assert.equal(summary.weeklyStats['1-2'].plan, 2);
  assert.equal(summary.weeklyStats['1-2'].real, 2); // 2 equipos ejecutados en S2
  assert.equal(summary.monthlyStats[1].plan, 2);
  assert.equal(summary.monthlyStats[1].real, 2);
  assert.equal(summary.monthlyStats[1].cumplido, 1); // Tope 1 por plan en celda 1-1-2
  assert.equal(summary.monthlyStats[1].cumplimiento, 50);
  assert.equal(summary.monthlyStats[3].plan, 1);
  assert.equal(summary.monthlyStats[3].real, 1); // Override manual 'OK'
  assert.equal(summary.annualPlan, 3);
  assert.equal(summary.annualReal, 3);
  assert.equal(summary.annualCumplido, 2);
  assert.equal(summary.cumplimientoAnual, 67);
});

test('Sincronización P -> R: programado (0%), completado (100%) y conteo múltiple por celda', () => {
  const categorias = [
    { id: 1, nombre: 'Equipo de Cómputo', codigo_r1pti1: 'TI-01', frecuencia: 'Semestral' }
  ];

  // 1) Programado -> P = 1, R = 0 -> 0%
  const mantProgramado = [
    {
      id: 201,
      equipo_id: 10,
      tipo_equipo_id: 1,
      estado: 'programado',
      fecha_programada: '2026-04-08',
      hora_programada: '10:00',
      hostname: 'PC-10',
      tarea_r1pti1: 2
    }
  ];
  const plan1 = buildPlanPorCelda(mantProgramado, 2026);
  const real1 = buildRealPorCelda(mantProgramado, 2026);
  assert.equal(plan1['1-4-2'].count, 1);
  assert.equal(real1['1-4-2'], undefined);

  const sum1 = computeProgramaSummary({ anio: 2026, categorias, celdas: [], planPorCelda: plan1, realPorCelda: real1 });
  assert.equal(sum1.annualPlan, 1);
  assert.equal(sum1.annualReal, 0);
  assert.equal(sum1.monthlyStats[4].cumplimiento, 0);
  assert.equal(sum1.cumplimientoAnual, 0);

  // 2) Completado -> P = 1, R = 1 -> 100%
  const mantCompletado = [
    {
      ...mantProgramado[0],
      estado: 'completado',
      fecha_realizado: '2026-04-09'
    }
  ];
  const plan2 = buildPlanPorCelda(mantCompletado, 2026);
  const real2 = buildRealPorCelda(mantCompletado, 2026);
  const sum2 = computeProgramaSummary({ anio: 2026, categorias, celdas: [], planPorCelda: plan2, realPorCelda: real2 });
  assert.equal(sum2.annualPlan, 1);
  assert.equal(sum2.annualReal, 1);
  assert.equal(sum2.monthlyStats[4].cumplimiento, 100);
  assert.equal(sum2.cumplimientoAnual, 100);

  // 3) Conteo múltiple por celda: 3 citas en misma semana (1 completada, 2 pendientes) -> 33%
  const mantMultiple = [
    { id: 301, equipo_id: 11, tipo_equipo_id: 1, estado: 'completado', fecha_programada: '2026-05-05', fecha_realizado: '2026-05-05', hostname: 'PC-11', tarea_r1pti1: 2 },
    { id: 302, equipo_id: 12, tipo_equipo_id: 1, estado: 'programado', fecha_programada: '2026-05-06', hostname: 'PC-12', tarea_r1pti1: 2 },
    { id: 303, equipo_id: 13, tipo_equipo_id: 1, estado: 'programado', fecha_programada: '2026-05-07', hostname: 'PC-13', tarea_r1pti1: 2 }
  ];
  const plan3 = buildPlanPorCelda(mantMultiple, 2026);
  const real3 = buildRealPorCelda(mantMultiple, 2026);
  assert.equal(plan3['1-5-2'].count, 3);
  assert.equal(real3['1-5-2'].count, 1);

  const sum3 = computeProgramaSummary({ anio: 2026, categorias, celdas: [], planPorCelda: plan3, realPorCelda: real3 });
  assert.equal(sum3.weeklyStats['5-2'].plan, 3);
  assert.equal(sum3.weeklyStats['5-2'].real, 1);
  assert.equal(sum3.monthlyStats[5].cumplimiento, 33);
  assert.equal(sum3.cumplimientoAnual, 33);

  // Verificar que Excel refleja '2×3' en fila P
  const buffer = buildProgramaAnualWorkbook({
    anio: 2026,
    categorias,
    celdas: [],
    planPorCelda: plan3,
    realPorCelda: real3
  });
  const wb = xlsx.read(buffer, { type: 'buffer' });
  const rows = xlsx.utils.sheet_to_json(wb.Sheets['R1PTI1_2026'], { header: 1 });
  const rowP = rows.find((r) => r[3] === 'P');
  assert.ok(rowP.includes('2×3'));
});

test('buildProgramaAnualWorkbook genera Excel válido con estructura SGI R1PTI1', () => {
  const buffer = buildProgramaAnualWorkbook({
    anio: 2026,
    categorias: [{ id: 1, nombre: 'Equipo de Cómputo', codigo_r1pti1: 'TI-01', frecuencia: 'Semestral' }],
    celdas: [{ tipo_equipo_id: 1, mes: 1, semana: 1, plan_tarea: '2', real_tarea_manual: null }],
    realPorCelda: { '1-1-1': { count: 1, mantenimientos: [] } },
    notas: 'Notas de prueba R1PTI1'
  });

  assert.ok(Buffer.isBuffer(buffer));
  const wb = xlsx.read(buffer, { type: 'buffer' });
  assert.ok(wb.SheetNames.includes('R1PTI1_2026'));
  const rows = xlsx.utils.sheet_to_json(wb.Sheets['R1PTI1_2026'], { header: 1 });
  assert.equal(rows[0][2], 'PROGRAMA DE MANTENIMIENTO TI — BASE PERU');
  assert.equal(rows[0][5], 'R1PTI1');
  assert.ok(rows.some((r) => r[1] === 'CUMPLIMIENTO (%)'));
  assert.ok(rows.some((r) => r[0] === 'NOTAS:' && r[1] === 'Notas de prueba R1PTI1'));
});

test('Endpoints de programa anual responden correctamente con mock de pool', async () => {
  const originalQuery = pool.query;
  const executedSql = [];

  pool.query = async (sql, params) => {
    const auth = sessionFixture(sql, params, { 7: { role: 'tecnico', nombre: 'Carlos TI' }, 8: { role: 'cliente' } }); if (auth) return auth;
    executedSql.push(String(sql));
    if (String(sql).includes('FROM tipos_equipo')) {
      return { rows: [{ id: 1, nombre: 'Equipo de Cómputo', codigo_r1pti1: 'TI-01', frecuencia: 'Semestral', orden_programa: 1 }] };
    }
    if (String(sql).includes('FROM programa_mantenimiento_anual')) {
      return { rows: [{ id: 1, anio: 2026, tipo_equipo_id: 1, mes: 2, semana: 1, plan_tarea: '2', real_tarea_manual: null }] };
    }
    if (String(sql).includes('FROM mantenimientos m')) {
      return { rows: [{ id: 50, equipo_id: 9, tipo_equipo_id: 1, estado: 'completado', fecha_programada: '2026-02-03', fecha_realizado: '2026-02-03', hostname: 'LAP-01', serial: 'SN1', tipo_mantenimiento: 'preventivo', tarea_r1pti1: 2 }] };
    }
    if (String(sql).includes('FROM programa_mantenimiento_meta')) {
      return { rows: [{ anio: 2026, notas: 'Nota anual' }] };
    }
    if (String(sql).includes('INSERT INTO programa_mantenimiento_anual')) {
      return { rows: [{ id: 99, anio: params[0], base: params[1], tipo_equipo_id: params[2], mes: params[3], semana: params[4], plan_tarea: params[5], real_tarea_manual: params[6], notas: params[7] }] };
    }
    if (String(sql).includes('INSERT INTO programa_mantenimiento_meta')) {
      return { rows: [{ anio: params[0], base: params[1], notas: params[2] }] };
    }
    return { rows: [] };
  };

  try {
    const unauth = await invokeRouter('GET', '/programa-anual?anio=2026');
    assert.equal(unauth.statusCode, 401);

    const headers = makeAuthHeader('tecnico');

    const getRes = await invokeRouter('GET', '/programa-anual?anio=2026', { headers });
    assert.equal(getRes.statusCode, 200);
    assert.equal(getRes.body.anio, 2026);
    assert.equal(getRes.body.categorias.length, 1);
    assert.equal(getRes.body.celdas.length, 1);
    assert.equal(getRes.body.planPorCelda['1-2-2'].count, 1);
    assert.equal(getRes.body.realPorCelda['1-2-2'].count, 1);
    assert.equal(getRes.body.notas, 'Nota anual');

    const badCell = await invokeRouter('PUT', '/programa-anual/celda', {
      headers,
      body: { anio: 2026, tipo_equipo_id: 1, mes: 13, semana: 1 }
    });
    assert.equal(badCell.statusCode, 400);

    const putCell = await invokeRouter('PUT', '/programa-anual/celda', {
      headers,
      body: { anio: 2026, base: 'YL', tipo_equipo_id: 1, mes: 4, semana: 2, plan_tarea: '2', real_tarea_manual: '1', notas: 'Ok' }
    });
    assert.equal(putCell.statusCode, 200);
    assert.equal(putCell.body.celda.base, 'YL');
    assert.equal(putCell.body.celda.plan_tarea, '2');

    const putNotas = await invokeRouter('PUT', '/programa-anual/notas', {
      headers,
      body: { anio: 2026, base: 'YL', notas: 'Actualizado' }
    });
    assert.equal(putNotas.statusCode, 200);
    assert.equal(putNotas.body.meta.base, 'YL');
    assert.equal(putNotas.body.meta.notas, 'Actualizado');

    const excelRes = await invokeRouter('GET', '/programa-anual/excel?anio=2026', { headers });
    assert.equal(excelRes.statusCode, 200);
    assert.equal(excelRes.headers['content-type'], 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    assert.ok(Buffer.isBuffer(excelRes.body));

    const listRes = await invokeRouter('GET', '/', { headers });
    assert.equal(listRes.statusCode, 200);
    assert.ok(executedSql.some((s) => s.includes('e.tipo_equipo_id')));
  } finally {
    pool.query = originalQuery;
  }
});
