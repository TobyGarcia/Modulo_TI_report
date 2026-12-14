const { test } = require('node:test');
const assert = require('node:assert/strict');
const { initializeDatabaseForStartup } = require('../src/services/startup-database.service');

test('un modo de arranque desconocido no ejecuta bootstrap ni consulta datos', async () => {
  const unexpected = () => { throw new Error('No debe ejecutar inicialización ni SQL'); };
  await assert.rejects(initializeDatabaseForStartup({ connect: unexpected }, unexpected, 'security-typo'), /DATABASE_INIT_MODE/);
});

test('un fallo de migración cancela el arranque sin recurrir a rutinas de limpieza', async () => {
  let released = false;
  const failure = new Error('simulated DDL failure');
  const pool = { connect: async () => ({ query: async sql => { if (sql !== 'ROLLBACK') throw failure; }, release: () => { released = true; } }) };
  await assert.rejects(initializeDatabaseForStartup(pool, () => { throw new Error('No debe ejecutar bootstrap'); }, 'security-only'), error => error === failure);
  assert.ok(released);
});
