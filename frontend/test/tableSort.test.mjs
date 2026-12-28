import test from 'node:test';
import assert from 'node:assert/strict';
import { nextSort, sortRows } from '../src/utils/tableSort.js';

const columns = { marca: { values: (r) => [r.marca, r.modelo] } };
const rows = [
  { marca: 'TENDA' }, { marca: '' }, { marca: 'Huawei', modelo: 'B311-10' }, { marca: 'HUAWEI', modelo: 'B311-9' },
];
const names = (list) => list.map((r) => `${r.marca} ${r.modelo || ''}`.trim());

test('ordena sin distinguir mayúsculas, con números naturales y vacíos al final', () => {
  assert.deepEqual(names(sortRows(rows, columns, { key: 'marca', direction: 'asc' })), ['HUAWEI B311-9', 'Huawei B311-10', 'TENDA', '']);
  assert.deepEqual(names(sortRows(rows, columns, { key: 'marca', direction: 'desc' })), ['TENDA', 'Huawei B311-10', 'HUAWEI B311-9', '']);
});

test('sin orden conserva la lista original y no la modifica al ordenar', () => {
  assert.equal(sortRows(rows, columns, null), rows);
  sortRows(rows, columns, { key: 'marca', direction: 'asc' });
  assert.equal(rows[0].marca, 'TENDA');
});

test('el clic alterna ascendente, descendente y original', () => {
  const asc = nextSort(null, 'marca');
  const desc = nextSort(asc, 'marca');
  assert.deepEqual([asc.direction, desc.direction, nextSort(desc, 'marca')], ['asc', 'desc', null]);
});
