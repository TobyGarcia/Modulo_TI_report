const fs = require('node:fs');
const path = require('node:path');
async function applyTicketWorkflowMigration(pool) {
  const client = await pool.connect();
  try {
    await client.query(fs.readFileSync(path.join(__dirname, '../../migrations/20261215_ticket_workflow.sql'), 'utf8'));
    await client.query(fs.readFileSync(path.join(__dirname, '../../migrations/20261229_entra_personas.sql'), 'utf8'));
    await client.query(fs.readFileSync(path.join(__dirname, '../../migrations/20261230_acceso_provisional_entra.sql'), 'utf8'));
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}
module.exports = { applyTicketWorkflowMigration };
