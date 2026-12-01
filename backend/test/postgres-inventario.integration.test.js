// Ejecutar solo con una base de pruebas local dedicada: QR_TEST_DATABASE_URL=postgres://.../sistema_qr_test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Pool } = require('pg');
const { consumir, devolver } = require('../src/services/stock-consumo.service');

const url = process.env.QR_TEST_DATABASE_URL;
test('PostgreSQL: migraciones y movimientos de inventario', { skip: !url && 'Configura QR_TEST_DATABASE_URL para una base local de pruebas' }, async () => {
  const parsed = new URL(url);
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsed.hostname) || parsed.pathname !== '/sistema_qr_test') {
    throw new Error('Se requiere una base local dedicada llamada sistema_qr_test');
  }
  const schema = 'qrtest_' + crypto.randomBytes(10).toString('hex');
  const pool = new Pool({ connectionString: url, options: `-c search_path=${schema}` });
  const client = await pool.connect();
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`
      CREATE TABLE insumos (id serial PRIMARY KEY, unidad_medida text);
      CREATE TABLE centros_stock (id varchar(10) PRIMARY KEY);
      CREATE TABLE mantenimientos (id serial PRIMARY KEY);
      CREATE TABLE mantenimiento_insumos (id serial PRIMARY KEY, mantenimiento_id int REFERENCES mantenimientos(id), insumo_id int REFERENCES insumos(id), cantidad numeric(10,2));
      CREATE TABLE movimientos_insumos (id serial PRIMARY KEY, insumo_id int, centro_stock_id varchar(10), tipo_movimiento text, cantidad numeric(10,2), mantenimiento_id int, usuario_id int, motivo text);
      CREATE TABLE stock_insumos_centros (insumo_id int REFERENCES insumos(id), centro_stock_id varchar(10) REFERENCES centros_stock(id), stock_actual numeric(10,2), updated_at timestamp DEFAULT now(), PRIMARY KEY(insumo_id, centro_stock_id));
      CREATE TABLE recetas_mantenimiento (id serial PRIMARY KEY, nombre varchar(150), tipo_mantenimiento varchar(50), descripcion text);
      CREATE TABLE receta_insumos (id serial PRIMARY KEY, receta_id int REFERENCES recetas_mantenimiento(id), insumo_id int REFERENCES insumos(id), cantidad numeric(10,2));
      INSERT INTO centros_stock VALUES ('PERU'), ('YL');
      INSERT INTO insumos (unidad_medida) VALUES ('Pza');
      INSERT INTO mantenimientos DEFAULT VALUES; INSERT INTO mantenimientos DEFAULT VALUES;
      INSERT INTO stock_insumos_centros(insumo_id, centro_stock_id, stock_actual) VALUES (1, 'PERU', 3), (1, 'YL', 2);
      INSERT INTO recetas_mantenimiento(nombre, tipo_mantenimiento) VALUES ('Prueba', 'preventivo');
      INSERT INTO receta_insumos(receta_id, insumo_id, cantidad) VALUES (1, 1, 1);
    `);
    const lotes = fs.readFileSync(path.join(__dirname, '../migrations/20261201_lotes_insumos.sql'), 'utf8');
    const recetas = fs.readFileSync(path.join(__dirname, '../migrations/20261201_recetas_versiones.sql'), 'utf8');
    await client.query(lotes); await client.query(lotes);
    await client.query(recetas); await client.query(recetas);
    assert.equal(Number((await client.query('SELECT count(*) AS n FROM lotes_insumos')).rows[0].n), 2);
    assert.equal(Number((await client.query('SELECT count(*) AS n FROM recetas_versiones')).rows[0].n), 1);
    await client.query("INSERT INTO lotes_insumos(insumo_id, centro_stock_id, cantidad_inicial, cantidad_disponible, created_at) VALUES (1, 'PERU', 4, 4, now()+interval '1 second')");
    await client.query("UPDATE stock_insumos_centros SET stock_actual = 7 WHERE centro_stock_id = 'PERU'");
    await client.query('BEGIN'); await consumir(client, 1, 1, 'PERU', 5, null); await client.query('COMMIT');
    const remaining = (await client.query("SELECT cantidad_disponible FROM lotes_insumos WHERE centro_stock_id = 'PERU' ORDER BY id")).rows.map(r => Number(r.cantidad_disponible));
    assert.deepEqual(remaining, [0, 2]);
    assert.equal(Number((await client.query("SELECT stock_actual FROM stock_insumos_centros WHERE centro_stock_id = 'YL'")).rows[0].stock_actual), 2);
    await client.query('BEGIN'); await assert.rejects(consumir(client, 1, 1, 'YL', 3, null), /Stock insuficiente/); await client.query('ROLLBACK');
    await client.query('BEGIN'); await devolver(client, 1, 1, 'PERU', 2, null); await client.query('COMMIT');
    assert.deepEqual((await client.query("SELECT cantidad_disponible FROM lotes_insumos WHERE centro_stock_id = 'PERU' ORDER BY id")).rows.map(r => Number(r.cantidad_disponible)), [0, 4]);
    const consumeConcurrent = async () => {
      const c = await pool.connect();
      try { await c.query('BEGIN'); await consumir(c, 2, 1, 'YL', 2, null); await c.query('COMMIT'); return true; }
      catch (error) { await c.query('ROLLBACK'); if (error.status === 409) return false; throw error; }
      finally { c.release(); }
    };
    const outcomes = await Promise.all([consumeConcurrent(), consumeConcurrent()]);
    assert.deepEqual(outcomes.sort(), [false, true]);
    assert.equal(Number((await client.query("SELECT stock_actual FROM stock_insumos_centros WHERE centro_stock_id = 'YL'")).rows[0].stock_actual), 0);
  } finally {
    // El nombre se genera aquí y no contiene datos proporcionados por el usuario.
    await client.query('ROLLBACK').catch(() => {});
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    client.release();
    await pool.end();
  }
});
