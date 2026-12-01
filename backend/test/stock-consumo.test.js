const test = require('node:test');
const assert = require('node:assert/strict');
const { consumir, devolver } = require('../src/services/stock-consumo.service');

test('rechaza salida sin stock antes de registrar consumo', async () => {
  const queries = [];
  const client = { query: async (sql) => {
    queries.push(sql);
    if (sql.startsWith('SELECT unidad_medida')) return { rowCount: 1, rows: [{ unidad_medida: 'Pza' }] };
    if (sql.startsWith('UPDATE stock_insumos_centros')) return { rowCount: 0, rows: [] };
    throw new Error('consulta inesperada');
  } };
  await assert.rejects(consumir(client, 10, 2, 'YL', 5, 1), { status: 409 });
  assert.equal(queries.length, 2);
});

test('distribuye salida FIFO y conserva costos de cada lote', async () => {
  const allocations = [];
  const client = { query: async (sql, params) => {
    if (sql.startsWith('SELECT unidad_medida')) return { rowCount: 1, rows: [{ unidad_medida: 'Pza' }] };
    if (sql.startsWith('UPDATE stock_insumos_centros')) return { rowCount: 1, rows: [{}] };
    if (sql.startsWith('SELECT id, cantidad_disponible')) return { rows: [{ id: 1, cantidad_disponible: '2', costo_unitario: '10', moneda: 'MXN' }, { id: 2, cantidad_disponible: '5', costo_unitario: '12', moneda: 'MXN' }] };
    if (sql.startsWith('INSERT INTO mantenimiento_insumos')) return { rows: [{ id: 99 }] };
    if (sql.startsWith('INSERT INTO consumo_lotes')) allocations.push(params);
    return { rowCount: 1, rows: [] };
  } };
  await consumir(client, 10, 2, 'YL', 4, 1);
  assert.deepEqual(allocations, [[99, 1, 2, '10', 'MXN'], [99, 2, 2, '12', 'MXN']]);
});

test('impide devolución histórica que no tiene lotes trazables', async () => {
  const client = { query: async (sql) => {
    if (sql.startsWith('UPDATE stock_insumos_centros')) return { rowCount: 1, rows: [{}] };
    if (sql.startsWith('SELECT id, cantidad FROM mantenimiento_insumos')) return { rows: [{ id: 1, cantidad: '2' }] };
    if (sql.startsWith('SELECT id, lote_id')) return { rows: [] };
    throw new Error('consulta inesperada');
  } };
  await assert.rejects(devolver(client, 1, 2, 'PERU', 2, 1), { status: 409 });
});
