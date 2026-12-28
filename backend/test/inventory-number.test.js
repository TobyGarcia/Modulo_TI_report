const test = require('node:test');
const assert = require('node:assert/strict');
const { formatInventoryNumber, parseInventoryNumber } = require('../src/utils/inventoryNumber');

test('formato y lectura del número de inventario', () => {
  assert.equal(formatInventoryNumber(123), 'ITZ-000123');
  assert.equal(formatInventoryNumber(null), '');
  assert.equal(parseInventoryNumber('itz-000123'), 123);
  assert.equal(parseInventoryNumber('000123'), 123);
  assert.equal(parseInventoryNumber('CNB1R6J48R'), null);
  assert.equal(parseInventoryNumber(''), null);
});
