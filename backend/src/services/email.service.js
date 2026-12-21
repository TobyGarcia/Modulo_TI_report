const pool = require('../config/db');
const crypto = require('node:crypto');
const { buildScheduledMaintenanceEmail } = require('../utils/ticketEmailTemplates');

let emailLogsTableReady = false;

async function ensureEmailLogsTable() {
  if (emailLogsTableReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ticket_email_logs (
      id SERIAL PRIMARY KEY,
      ticket_id INTEGER REFERENCES tickets_mantenimiento(id) ON DELETE CASCADE,
      evento VARCHAR(50) NOT NULL,
      destinatario VARCHAR(255) NOT NULL,
      asunto VARCHAR(255) NOT NULL,
      proveedor VARCHAR(50) NOT NULL,
      estado VARCHAR(30) NOT NULL,
      provider_message_id VARCHAR(255),
      thread_message_id VARCHAR(255),
      adjunto_nombre VARCHAR(255),
      error_detalle TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);
  await pool.query('ALTER TABLE ticket_email_logs ADD COLUMN IF NOT EXISTS thread_message_id VARCHAR(255)');
  emailLogsTableReady = true;
}

function getEmailProvider() {
  const configured = String(process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
  if (configured) return configured;
  if (process.env.BREVO_API_KEY) return 'brevo';
  if (process.env.M365_TENANT_ID && process.env.M365_CLIENT_ID && process.env.M365_CLIENT_SECRET) {
    return 'microsoft_graph';
  }
  return '';
}

function getSenderConfig() {
  return {
    email: String(process.env.EMAIL_FROM || '').trim(),
    name: String(process.env.EMAIL_FROM_NAME || 'Mesa de Ayuda TI').trim(),
    bcc: String(process.env.EMAIL_EVIDENCE_BCC || '').trim()
  };
}

function replaceCidWithDataUri(htmlContent, inlineAttachments = []) {
  if (!htmlContent || !inlineAttachments.length) return htmlContent;
  let resolved = String(htmlContent);
  for (const item of inlineAttachments) {
    if (!item?.contentId || !item?.contentBase64) continue;
    const mime = item.contentType || 'image/png';
    resolved = resolved.split(`cid:${item.contentId}`).join(`data:${mime};base64,${item.contentBase64}`);
  }
  return resolved;
}

async function sendViaBrevo({ to, subject, htmlContent, textContent, attachments = [], inlineAttachments = [] }) {
  const apiKey = String(process.env.BREVO_API_KEY || '').trim();
  const sender = getSenderConfig();
  if (!apiKey || !sender.email) {
    return { skipped: true, reason: 'Falta BREVO_API_KEY o EMAIL_FROM' };
  }

  const payload = {
    sender: { name: sender.name, email: sender.email },
    to: [{ email: to.email, name: to.name || to.email }],
    subject,
    htmlContent: replaceCidWithDataUri(htmlContent, inlineAttachments),
    textContent
  };

  if (sender.bcc && sender.bcc.toLowerCase() !== to.email.toLowerCase()) {
    payload.bcc = [{ email: sender.bcc }];
  }

  if (attachments.length > 0) {
    payload.attachment = attachments.map((item) => ({
      name: item.name,
      content: item.contentBase64
    }));
  }

  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': apiKey
    },
    body: JSON.stringify(payload)
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || `Brevo HTTP ${response.status}`);
  }

  return {
    skipped: false,
    messageId: data.messageId || null
  };
}

function mimeHeader(value) {
  return String(value || '').replace(/[\r\n]+/g, ' ').trim();
}

function buildTicketMime({ to, subject, htmlContent, attachments = [], inlineAttachments = [], messageId, replyToId }) {
  const sender = getSenderConfig();
  const domain = sender.email.split('@')[1] || 'localhost';
  const id = messageId || `<${crypto.randomUUID()}@${domain}>`;
  const boundary = `ticket_${crypto.randomBytes(16).toString('hex')}`;
  const replyHeaders = replyToId ? [`In-Reply-To: ${mimeHeader(replyToId)}`, `References: ${mimeHeader(replyToId)}`] : [];
  const parts = [
    `From: ${mimeHeader(sender.email)}`,
    `To: ${mimeHeader(to.email)}`,
    `Subject: =?UTF-8?B?${Buffer.from(mimeHeader(subject)).toString('base64')}?=`,
    `Message-ID: ${id}`,
    ...replyHeaders,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(replaceCidWithDataUri(htmlContent, inlineAttachments)).toString('base64')
  ];
  for (const item of attachments) {
    const name = mimeHeader(item.name).replace(/["\\]/g, '_');
    parts.push(`--${boundary}`, `Content-Type: ${mimeHeader(item.contentType || 'application/pdf')}; name="${name}"`,
      'Content-Transfer-Encoding: base64', `Content-Disposition: attachment; filename="${name}"`, '', item.contentBase64);
  }
  parts.push(`--${boundary}--`, '');
  return { id, raw: Buffer.from(parts.join('\r\n')).toString('base64') };
}

async function sendViaMicrosoftGraph({ to, subject, htmlContent, attachments = [], inlineAttachments = [], messageId, replyToId }) {
  const tenantId = String(process.env.M365_TENANT_ID || '').trim();
  const clientId = String(process.env.M365_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.M365_CLIENT_SECRET || '').trim();
  const sender = getSenderConfig();

  if (!tenantId || !clientId || !clientSecret || !sender.email) {
    return { skipped: true, reason: 'Faltan credenciales M365_TENANT_ID/CLIENT_ID/CLIENT_SECRET o EMAIL_FROM' };
  }

  const tokenRes = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials'
    })
  });

  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(tokenData.error_description || tokenData.error || `Error OAuth M365 HTTP ${tokenRes.status}`);
  }

  if (messageId) {
    const mime = buildTicketMime({ to, subject, htmlContent, attachments, inlineAttachments, messageId, replyToId });
    const mailRes = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(sender.email)}/sendMail`, {
      method: 'POST', headers: { Authorization: `Bearer ${tokenData.access_token}`, 'content-type': 'text/plain' }, body: mime.raw
    });
    if (!mailRes.ok) {
      const body = await mailRes.text().catch(() => '');
      throw new Error(`Microsoft Graph HTTP ${mailRes.status}: ${body.slice(0, 500)}`);
    }
    return { skipped: false, messageId: mime.id };
  }
  const message = {
    subject,
    body: { contentType: 'HTML', content: htmlContent },
    toRecipients: [{ emailAddress: { address: to.email, name: to.name || to.email } }]
  };

  if (sender.bcc && sender.bcc.toLowerCase() !== to.email.toLowerCase()) {
    message.bccRecipients = [{ emailAddress: { address: sender.bcc } }];
  }

  const fileAttachments = attachments.map((item) => ({
    '@odata.type': '#microsoft.graph.fileAttachment',
    name: item.name,
    contentType: item.contentType || 'application/pdf',
    contentBytes: item.contentBase64
  }));

  const cidAttachments = inlineAttachments
    .filter((item) => item && item.contentId && item.contentBase64)
    .map((item) => ({
      '@odata.type': '#microsoft.graph.fileAttachment',
      name: item.name || `${item.contentId}.png`,
      contentType: item.contentType || 'image/png',
      contentBytes: item.contentBase64,
      isInline: true,
      contentId: item.contentId
    }));

  const allAttachments = [...cidAttachments, ...fileAttachments];
  if (allAttachments.length > 0) {
    message.attachments = allAttachments;
  }

  const mailRes = await fetch(
    `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(sender.email)}/sendMail`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ message, saveToSentItems: true })
    }
  );

  if (!mailRes.ok) {
    const errData = await mailRes.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `Microsoft Graph HTTP ${mailRes.status}`);
  }

  return {
    skipped: false,
    messageId: mailRes.headers.get('request-id') || null
  };
}

async function logEmailAttempt({
  ticketId,
  evento,
  destinatario,
  asunto,
  proveedor,
  estado,
  providerMessageId = null,
  threadMessageId = null,
  adjuntoNombre = null,
  errorDetalle = null
}) {
  try {
    await ensureEmailLogsTable();
    await pool.query(
      `INSERT INTO ticket_email_logs
       (ticket_id, evento, destinatario, asunto, proveedor, estado, provider_message_id, thread_message_id, adjunto_nombre, error_detalle)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [ticketId, evento, destinatario, asunto, proveedor, estado, providerMessageId, threadMessageId, adjuntoNombre, errorDetalle]
    );
  } catch (err) {
    console.warn('No se pudo guardar el log de correo en BD:', err.message);
  }
}

async function sendTransactionalEmail({ ticketId = null, evento = 'general', to, subject, htmlContent, textContent, attachments = [], inlineAttachments = [] }) {
  const provider = getEmailProvider();
  const attachmentName = attachments[0]?.name || null;

  if (!to?.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(to.email).trim())) {
    if (ticketId) {
      await logEmailAttempt({
        ticketId,
        evento,
        destinatario: String(to?.email || 'sin_correo'),
        asunto: subject,
        proveedor: provider || 'ninguno',
        estado: 'omitido',
        adjuntoNombre: attachmentName,
        errorDetalle: 'El solicitante no tiene un correo electrónico válido'
      });
    }
    return { skipped: true, reason: 'Destinatario sin correo válido' };
  }

  if (!provider) {
    if (ticketId) {
      await logEmailAttempt({
        ticketId,
        evento,
        destinatario: to.email,
        asunto: subject,
        proveedor: 'ninguno',
        estado: 'omitido',
        adjuntoNombre: attachmentName,
        errorDetalle: 'No hay proveedor de correo configurado'
      });
    }
    return { skipped: true, reason: 'Proveedor no configurado' };
  }

  try {
    let result;
    let threadMessageId = null;
    if (provider === 'brevo') {
      result = await sendViaBrevo({ to, subject, htmlContent, textContent, attachments, inlineAttachments });
    } else if (provider === 'microsoft_graph') {
      if (ticketId && ['ticket_recibido', 'ticket_en_proceso', 'ticket_finalizado'].includes(evento)) {
        await ensureEmailLogsTable();
        const prior = await pool.query(`SELECT thread_message_id, asunto FROM ticket_email_logs
          WHERE ticket_id=$1 AND evento='ticket_recibido' AND estado='enviado' AND destinatario=$2
          AND thread_message_id IS NOT NULL ORDER BY id DESC LIMIT 1`, [ticketId, to.email]);
        threadMessageId = prior.rows[0]?.thread_message_id || null;
        if (threadMessageId) subject = `Re: ${prior.rows[0].asunto.replace(/^(Re:\s*)*/i, '')}`;
      }
      const domain = getSenderConfig().email.split('@')[1] || 'localhost';
      const messageId = ticketId && ['ticket_recibido', 'ticket_en_proceso', 'ticket_finalizado'].includes(evento)
        ? `<${crypto.randomUUID()}@${domain}>` : null;
      result = await sendViaMicrosoftGraph({ to, subject,
        htmlContent, attachments, inlineAttachments, messageId, replyToId: threadMessageId });
      if (evento === 'ticket_recibido' && !result.skipped) threadMessageId = result.messageId;
    } else {
      throw new Error(`Proveedor de correo no soportado: ${provider}`);
    }

    if (ticketId) {
      await logEmailAttempt({
        ticketId,
        evento,
        destinatario: to.email,
        asunto: subject,
        proveedor: provider,
        estado: result.skipped ? 'omitido' : 'enviado',
        providerMessageId: result.messageId || null,
        threadMessageId,
        adjuntoNombre: attachmentName,
        errorDetalle: result.skipped ? result.reason : null
      });
    }
    return result;
  } catch (err) {
    console.warn(`Error enviando correo (${provider}) para ticket ${ticketId || '-'}:`, err.message);
    if (ticketId) {
      await logEmailAttempt({
        ticketId,
        evento,
        destinatario: to.email,
        asunto: subject,
        proveedor: provider,
        estado: 'error',
        adjuntoNombre: attachmentName,
        errorDetalle: err.message
      });
    }
    return { skipped: false, error: err.message };
  }
}

async function getTicketEmailLogs(ticketId) {
  await ensureEmailLogsTable();
  const result = await pool.query(
    `SELECT id, ticket_id, evento, destinatario, asunto, proveedor, estado, provider_message_id, adjunto_nombre, error_detalle, created_at
     FROM ticket_email_logs
     WHERE ticket_id = $1
     ORDER BY created_at DESC, id DESC`,
    [ticketId]
  );
  return result.rows;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatSpanishScheduleDate(rawDate) {
  if (!rawDate) return 'Por definir';
  let year;
  let month;
  let day;
  if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
    year = rawDate.getUTCFullYear();
    month = rawDate.getUTCMonth() + 1;
    day = rawDate.getUTCDate();
  } else {
    const match = String(rawDate).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      year = Number(match[1]);
      month = Number(match[2]);
      day = Number(match[3]);
    } else {
      const parsed = new Date(rawDate);
      if (Number.isNaN(parsed.getTime())) return String(rawDate);
      year = parsed.getUTCFullYear();
      month = parsed.getUTCMonth() + 1;
      day = parsed.getUTCDate();
    }
  }
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  const formatted = new Intl.DateTimeFormat('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(utcDate);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

function formatShortTime(rawTime) {
  const val = String(rawTime || '').trim();
  if (!val) return 'Por definir';
  const match = val.match(/^(\d{1,2}:\d{2})/);
  return match ? `${match[1].padStart(5, '0')} h` : val;
}

async function sendScheduledMaintenanceEmail({
  to,
  equipment = {},
  schedule = {},
  confirmUrl,
  rescheduleUrl,
  isReschedule = false
}) {
  const hostname = equipment.hostname || 'Equipo sin hostname';
  const marcaModelo = [equipment.marca, equipment.modelo].filter(Boolean).join(' ') || 'No especificado';
  const serial = equipment.serial || 'N/A';
  const fecha = formatSpanishScheduleDate(schedule.fecha_programada);
  const hora = formatShortTime(schedule.hora_programada);
  const tecnico = schedule.tecnico_nombre || 'Equipo de TI';
  const notas = schedule.observaciones_equipo || 'Mantenimiento preventivo programado.';
  const recipientName = to?.name || 'Usuario';

  const { subject, htmlContent, textContent, inlineAttachments } = buildScheduledMaintenanceEmail({
    recipientName,
    hostname,
    marcaModelo,
    serial,
    empresa: equipment.empresa || '',
    fecha,
    hora,
    tecnico,
    notas,
    confirmUrl,
    rescheduleUrl,
    isReschedule
  });

  return sendTransactionalEmail({
    ticketId: null,
    evento: isReschedule ? 'mantenimiento_reprogramado' : 'mantenimiento_agendado',
    to,
    subject,
    htmlContent,
    textContent,
    inlineAttachments
  });
}

module.exports = {
  sendTransactionalEmail,
  getTicketEmailLogs,
  sendScheduledMaintenanceEmail
};
