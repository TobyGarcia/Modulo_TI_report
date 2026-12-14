// Explicit active accounts for unit tests that mock business queries.
// Authentication itself is exercised against PostgreSQL by security-import.integration.test.js.
function sessionFixture(sql, params, accounts) {
  if (!String(sql).includes('/* auth:active-account */')) return null;
  const id = Number(params[0]), account = accounts[id];
  return { rows: account ? [{ id, username: `test-${id}`, empleado_id: id, nombre: 'Prueba TI', estado: 'activo', session_version: 1, ...account }] : [] };
}
module.exports = { sessionFixture };
