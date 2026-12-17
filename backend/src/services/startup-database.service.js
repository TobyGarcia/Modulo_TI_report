const fs = require('node:fs');
const path = require('node:path');

const SECURITY_MIGRATIONS = [
  '20261214_session_revocation.sql',
  '20261214_session_access_revocation.sql'
];

async function applySecurityMigrations(pool) {
  const client = await pool.connect();
  try {
    for (const file of SECURITY_MIGRATIONS) {
      await client.query(fs.readFileSync(path.join(__dirname, '../../migrations', file), 'utf8'));
    }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}

async function bootstrapEmptyDatabase(pool, bootstrap) {
  const client = await pool.connect();
  let locked = false;
  try {
    const lock = await client.query("SELECT pg_try_advisory_lock(hashtext('inventario:bootstrap:v1:' || current_schema())) AS locked");
    locked = lock.rows[0].locked;
    if (!locked) throw new Error('Otra instancia está inicializando la base de datos. No se ejecutó bootstrap.');
    const existing = await client.query(`
      SELECT EXISTS (
        SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = ANY(current_schemas(false))
          AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
      ) AS initialized
    `);
    if (existing.rows[0].initialized) {
      throw new Error('Bootstrap sólo se permite sobre un esquema vacío. Usa DATABASE_INIT_MODE=security-only para una instalación existente.');
    }
    // La conexión conserva el bloqueo mientras el inicializador usa el pool.
    // Otro arranque no puede superar la comprobación de esquema vacío a la vez.
    return await bootstrap();
  } finally {
    try {
      if (locked) await client.query("SELECT pg_advisory_unlock(hashtext('inventario:bootstrap:v1:' || current_schema()))");
    } finally { client.release(); }
  }
}

async function initializeDatabaseForStartup(pool, bootstrap, mode = process.env.DATABASE_INIT_MODE || 'security-only') {
  if (mode === 'bootstrap') return bootstrapEmptyDatabase(pool, bootstrap);
  if (mode === 'security-only') return applySecurityMigrations(pool);
  throw new Error('DATABASE_INIT_MODE debe ser bootstrap o security-only');
}

module.exports = { applySecurityMigrations, initializeDatabaseForStartup };
