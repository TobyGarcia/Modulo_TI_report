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

async function initializeDatabaseForStartup(pool, bootstrap, mode = process.env.DATABASE_INIT_MODE || 'bootstrap') {
  if (mode === 'bootstrap') return bootstrap();
  if (mode === 'security-only') return applySecurityMigrations(pool);
  throw new Error('DATABASE_INIT_MODE debe ser bootstrap o security-only');
}

module.exports = { applySecurityMigrations, initializeDatabaseForStartup };
