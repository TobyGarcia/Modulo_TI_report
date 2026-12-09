const pool = require('../config/db');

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
      adjunto_nombre VARCHAR(255),
      error_detalle TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);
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

async function sendViaBrevo({ to, subject, htmlContent, textContent, attachments = [] }) {
  const apiKey = String(process.env.BREVO_API_KEY || '').trim();
  const sender = getSenderConfig();
  if (!apiKey || !sender.email) {
    return { skipped: true, reason: 'Falta BREVO_API_KEY o EMAIL_FROM' };
  }

  const payload = {
    sender: { name: sender.name, email: sender.email },
    to: [{ email: to.email, name: to.name || to.email }],
    subject,
    htmlContent,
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

async function sendViaMicrosoftGraph({ to, subject, htmlContent, attachments = [] }) {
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

  const message = {
    subject,
    body: { contentType: 'HTML', content: htmlContent },
    toRecipients: [{ emailAddress: { address: to.email, name: to.name || to.email } }]
  };

  if (sender.bcc && sender.bcc.toLowerCase() !== to.email.toLowerCase()) {
    message.bccRecipients = [{ emailAddress: { address: sender.bcc } }];
  }

  if (attachments.length > 0) {
    message.attachments = attachments.map((item) => ({
      '@odata.type': '#microsoft.graph.fileAttachment',
      name: item.name,
      contentType: item.contentType || 'application/pdf',
      contentBytes: item.contentBase64
    }));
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
  adjuntoNombre = null,
  errorDetalle = null
}) {
  try {
    await ensureEmailLogsTable();
    await pool.query(
      `INSERT INTO ticket_email_logs
       (ticket_id, evento, destinatario, asunto, proveedor, estado, provider_message_id, adjunto_nombre, error_detalle)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [ticketId, evento, destinatario, asunto, proveedor, estado, providerMessageId, adjuntoNombre, errorDetalle]
    );
  } catch (err) {
    console.warn('No se pudo guardar el log de correo en BD:', err.message);
  }
}

async function sendTransactionalEmail({ ticketId = null, evento = 'general', to, subject, htmlContent, textContent, attachments = [] }) {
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
    if (provider === 'brevo') {
      result = await sendViaBrevo({ to, subject, htmlContent, textContent, attachments });
    } else if (provider === 'microsoft_graph') {
      result = await sendViaMicrosoftGraph({ to, subject, htmlContent, attachments });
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

  const subject = isReschedule
    ? `[TI] Reprogramación de mantenimiento preventivo — ${hostname} (${fecha} ${hora})`
    : `[TI] Mantenimiento preventivo agendado — ${hostname} (${fecha} ${hora})`;

  const htmlContent = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#1c1917;border:1px solid #e7e5e4;border-radius:12px;overflow:hidden;background:#ffffff">
      <div style="background:#1c1917;color:#ffffff;padding:18px 22px;border-bottom:3px solid #e6b520">
        <h2 style="margin:0;font-size:18px;color:#e6b520">${isReschedule ? 'Mantenimiento Preventivo Reprogramado' : 'Mantenimiento Preventivo Agendado'}</h2>
        <p style="margin:4px 0 0;font-size:13px;color:#fef3c7">Equipo: <strong>${escapeHtml(hostname)}</strong></p>
      </div>
      <div style="padding:20px 22px;font-size:14px;line-height:1.5">
        <p style="margin-top:0">Hola <strong>${escapeHtml(recipientName)}</strong>,</p>
        <p>Te informamos que se ha ${isReschedule ? 'reprogramado' : 'agendado'} un mantenimiento preventivo para tu equipo asignado. Por favor confirma tu disponibilidad o solicita un cambio de horario con un clic:</p>
        <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:13px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px">
          <tr><td style="padding:8px 12px;color:#78350f;width:150px;font-weight:bold">Equipo:</td><td style="padding:8px 12px;font-weight:bold">${escapeHtml(hostname)}</td></tr>
          <tr><td style="padding:8px 12px;color:#78350f;font-weight:bold">Marca / Modelo:</td><td style="padding:8px 12px">${escapeHtml(marcaModelo)}</td></tr>
          <tr><td style="padding:8px 12px;color:#78350f;font-weight:bold">No. de Serie:</td><td style="padding:8px 12px">${escapeHtml(serial)}</td></tr>
          <tr><td style="padding:8px 12px;color:#78350f;font-weight:bold">Fecha:</td><td style="padding:8px 12px;font-weight:bold">${escapeHtml(fecha)}</td></tr>
          <tr><td style="padding:8px 12px;color:#78350f;font-weight:bold">Hora:</td><td style="padding:8px 12px;font-weight:bold">${escapeHtml(hora)}</td></tr>
          <tr><td style="padding:8px 12px;color:#78350f;font-weight:bold">Técnico asignado:</td><td style="padding:8px 12px">${escapeHtml(tecnico)}</td></tr>
          <tr><td style="padding:8px 12px;color:#78350f;font-weight:bold;vertical-align:top">Notas:</td><td style="padding:8px 12px">${escapeHtml(notas)}</td></tr>
        </table>
        <div style="margin:22px 0;text-align:center">
          <a href="${escapeHtml(confirmUrl)}" style="display:inline-block;background:#1c1917;color:#e6b520;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px;margin:6px 6px">Confirmar cita</a>
          <a href="${escapeHtml(rescheduleUrl)}" style="display:inline-block;background:#fef3c7;color:#78350f;border:1px solid #d97706;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px;margin:6px 6px">Solicitar cambio de horario</a>
        </div>
        <p style="font-size:12px;color:#78716c;margin-bottom:0">Si los botones no funcionan, copia y pega el enlace correspondiente en tu navegador:<br>
        Confirmar: ${escapeHtml(confirmUrl)}<br>
        Cambiar horario: ${escapeHtml(rescheduleUrl)}</p>
      </div>
    </div>`;

  const textContent = [
    `Hola ${recipientName},`,
    `Se ha ${isReschedule ? 'reprogramado' : 'agendado'} un mantenimiento preventivo para tu equipo:`,
    `- Equipo: ${hostname} (${marcaModelo}, Serie: ${serial})`,
    `- Fecha: ${fecha} a las ${hora}`,
    `- Técnico asignado: ${tecnico}`,
    `- Notas: ${notas}`,
    ``,
    `Confirmar cita: ${confirmUrl}`,
    `Solicitar cambio de horario: ${rescheduleUrl}`
  ].join('\n');

  return sendTransactionalEmail({
    ticketId: null,
    evento: isReschedule ? 'mantenimiento_reprogramado' : 'mantenimiento_agendado',
    to,
    subject,
    htmlContent,
    textContent
  });
}

module.exports = {
  sendTransactionalEmail,
  getTicketEmailLogs,
  sendScheduledMaintenanceEmail
};
