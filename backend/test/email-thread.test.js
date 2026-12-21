const { test } = require('node:test');
const assert = require('node:assert/strict');
const pool = require('../src/config/db');
const { sendTransactionalEmail } = require('../src/services/email.service');

test('Graph encadena los tres estados y adjunta PDF al final', async () => {
  const originalQuery = pool.query;
  const originalFetch = global.fetch;
  const keys = ['EMAIL_PROVIDER', 'EMAIL_FROM', 'EMAIL_EVIDENCE_BCC', 'M365_TENANT_ID', 'M365_CLIENT_ID', 'M365_CLIENT_SECRET'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const logs = [];
  const mime = [];
  try {
    Object.assign(process.env, { EMAIL_PROVIDER: 'microsoft_graph', EMAIL_FROM: 'soporteti@example.com', EMAIL_EVIDENCE_BCC: '', M365_TENANT_ID: 'tenant', M365_CLIENT_ID: 'client', M365_CLIENT_SECRET: 'secret' });
    pool.query = async (sql, params) => {
      if (sql.includes('SELECT thread_message_id')) return { rows: logs.filter(row => row[1] === 'ticket_recibido' && row[5] === 'enviado').map(row => ({ thread_message_id: row[7], asunto: row[3] })).reverse().slice(0, 1) };
      if (sql.includes('INSERT INTO ticket_email_logs')) logs.push(params);
      return { rows: [] };
    };
    global.fetch = async (url, options) => {
      if (url.includes('/token')) return { ok: true, json: async () => ({ access_token: 'mock' }) };
      mime.push(Buffer.from(options.body, 'base64').toString());
      return { ok: true, headers: { get: () => null } };
    };
    const common = { ticketId: 42, to: { email: 'cliente@example.com' }, htmlContent: '<p>Estado</p>' };
    for (const [evento, subject] of [['ticket_recibido', 'Recibido 42'], ['ticket_en_proceso', 'En proceso 42'], ['ticket_finalizado', 'Finalizado 42']]) {
      const result = await sendTransactionalEmail({ ...common, evento, subject, attachments: evento === 'ticket_finalizado' ? [{ name: 'Reporte-42.pdf', contentType: 'application/pdf', contentBase64: Buffer.from('%PDF').toString('base64') }] : [] });
      assert.equal(result.skipped, false);
    }
    assert.equal(mime.length, 3);
    const initialId = mime[0].match(/^Message-ID: (.+)$/m)[1].trim();
    assert.match(initialId, /^<.+@example\.com>$/);
    assert.doesNotMatch(mime[0], /^In-Reply-To:/m);
    for (const reply of mime.slice(1)) {
      assert.match(reply, new RegExp(`^In-Reply-To: ${initialId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'));
      assert.match(reply, /^References: <.+@example\.com>$/m);
      assert.match(reply, new RegExp(`^Subject: =\\?UTF-8\\?B\\?${Buffer.from('Re: Recibido 42').toString('base64')}\\?=$`, 'm'));
    }
    assert.doesNotMatch(mime[1], /Reporte-42\.pdf/);
    assert.match(mime[2], /Reporte-42\.pdf/);
    assert.ok(logs.every(row => row[7] === initialId));
  } finally {
    pool.query = originalQuery;
    global.fetch = originalFetch;
    for (const key of keys) previous[key] === undefined ? delete process.env[key] : process.env[key] = previous[key];
  }
});
