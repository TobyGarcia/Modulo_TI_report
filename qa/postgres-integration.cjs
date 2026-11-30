// Runs only against an explicitly provisioned, disposable local database.
const assert = require('node:assert/strict');
process.env.DATABASE_URL = 'postgresql://qrqa@127.0.0.1:55439/qa_sistema_qr';
process.env.DB_SSL = 'false';
process.env.JWT_SECRET = 'isolated-qa-secret';
const express = require('../backend/node_modules/express');
const jwt = require('../backend/node_modules/jsonwebtoken');
const db = require('../backend/src/config/db');
const app = express();
app.use(express.json());
app.use('/api/mantenimientos', require('../backend/src/routes/mantenimientos.routes'));
app.use('/api/tickets', require('../backend/src/routes/tickets.routes'));
const token = (role, id, empleado_id) => jwt.sign({ role, id, empleado_id, nombre: 'QA' }, process.env.JWT_SECRET, { issuer: 'sistema-qr', audience: 'sistema-qr-web' });
async function main() {
  await db.query(`
    CREATE TABLE equipos (id integer primary key, ciudad text);
    CREATE TABLE mantenimientos (id serial primary key, equipo_id integer, tipo_mantenimiento text, estado text, fecha_realizado timestamp, fecha_programada timestamp, hora_programada text, turno text, empleado_responsable text, area_responsable text, tecnico_nombre text, tecnico_no_empleado text, obs_procesador text, obs_ram text, obs_storage text, obs_cargador text, observaciones_equipo text, trabajo_realizado text, material_utilizado text, imagenes_evidencia jsonb, firma_responsable text, firma_tecnico text, checklist_estado jsonb, updated_at timestamp default now());
    CREATE TABLE tickets_mantenimiento (id integer primary key, folio text, equipo_id integer, tecnico_id integer, tecnico_nombre text, empleado_id integer, estado text, mantenimiento_id integer, fecha_abierto timestamp, fecha_inicio_atencion timestamp, fecha_resolucion timestamp, diagnostico_tecnico text, solucion_tecnico text, calificacion_servicio integer, comentarios_cierre text, updated_at timestamp default now());
    CREATE TABLE mantenimiento_insumos (mantenimiento_id integer, insumo_id integer, cantidad numeric);
    CREATE TABLE stock_insumos_centros (insumo_id integer, centro_stock_id text, stock_actual numeric, updated_at timestamp);
    CREATE TABLE movimientos_insumos (insumo_id integer, centro_stock_id text, tipo_movimiento text, cantidad numeric, mantenimiento_id integer, usuario_id integer, motivo text);
    CREATE TABLE usuarios (id integer, empleado_id integer);
    CREATE TABLE notificaciones_tickets (usuario_id integer, ticket_id integer, tipo text);
    INSERT INTO equipos VALUES (1, 'PERU');
    INSERT INTO tickets_mantenimiento (id,folio,equipo_id,empleado_id,estado) VALUES (1,'QA-1',1,42,'nuevo'),(2,'QA-2',1,42,'en_proceso');
    UPDATE tickets_mantenimiento SET tecnico_id=7 WHERE id=2;
    INSERT INTO stock_insumos_centros (insumo_id,centro_stock_id,stock_actual) VALUES (1,'PERU',1);
  `);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const request = async (path, method, auth, body) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers: { authorization: `Bearer ${auth}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, body: await res.json() };
  };
  try {
    const tech = token('tecnico', 7); const other = token('tecnico', 8); const client = token('cliente', 9, 42);
    assert.equal((await request('/api/tickets/1/tomar', 'PUT', tech)).status, 200);
    assert.equal((await request('/api/tickets/1/tomar', 'PUT', other)).status, 409);
    assert.equal((await request('/api/tickets/1/iniciar', 'PUT', tech)).status, 200);
    const body = { ticket_id: 1, equipo_id: 1, tipo_mantenimiento: 'correctivo', trabajo_realizado: 'Prueba', auto_programar_siguiente: false };
    assert.equal((await request('/api/mantenimientos/reporte', 'POST', other, body)).status, 403);
    const success = await request('/api/mantenimientos/reporte', 'POST', tech, body);
    assert.equal(success.status, 201, JSON.stringify(success.body));
    assert.equal((await db.query('SELECT mantenimiento_id FROM tickets_mantenimiento WHERE id=1')).rows[0].mantenimiento_id, success.body.reporte.id);
    assert.equal((await request('/api/mantenimientos/reporte', 'POST', tech, body)).status, 409);
    const fail = await request('/api/mantenimientos/reporte', 'POST', tech, { ...body, ticket_id: 2, insumos_usados: [{ insumo_id: 1, cantidad: 2 }] });
    assert.equal(fail.status, 409, JSON.stringify(fail.body));
    assert.equal((await db.query('SELECT mantenimiento_id FROM tickets_mantenimiento WHERE id=2')).rows[0].mantenimiento_id, null);
    assert.equal(Number((await db.query('SELECT count(*) FROM mantenimientos')).rows[0].count), 1);
    assert.equal(Number((await db.query('SELECT stock_actual FROM stock_insumos_centros')).rows[0].stock_actual), 1);
    assert.equal(Number((await db.query('SELECT count(*) FROM mantenimiento_insumos')).rows[0].count), 0);
    assert.equal((await request('/api/tickets/1/finalizar', 'POST', tech, { diagnostico: 'D', solucion: 'S' })).status, 200);
    assert.equal((await request('/api/tickets/cliente/1/calificar', 'POST', client, { calificacion: 5 })).status, 200);
    console.log('PostgreSQL: flujo completo, autorización, duplicado y rollback por stock insuficiente: OK');
  } finally { await new Promise(resolve => server.close(resolve)); await db.end(); }
}
main().catch(async error => { console.error(error); await db.end(); process.exitCode = 1; });
