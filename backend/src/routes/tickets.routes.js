const express = require('express');
const { consumir } = require('../services/stock-consumo.service');
const { centroPorEquipo } = require('../services/centro-stock.service');
const crypto = require('crypto');
const pool = require('../config/db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');
const { createRateLimiter } = require('../middleware/security.middleware');
const { createTicketReportPdf } = require('../utils/ticketReportPdf');
const { archivePdfSafely } = require('../services/sharepoint-archive.service');
const { sendTransactionalEmail, getTicketEmailLogs } = require('../services/email.service');

const router = express.Router();

// New tickets have one transactional workflow. Legacy endpoints cannot bypass
// QR validation, assignment rules, closure snapshots or optional surveys.
router.use(async (req,res,next) => {
  if (req.method === 'POST' && req.path === '/') return authenticateToken(req,res,()=>authorizeRoles('cliente')(req,res,()=>res.status(409).json({ error: 'Crea la solicitud mediante /api/mesa/tickets.' })));
  if (!['POST','PUT','PATCH','DELETE'].includes(req.method)) return next();
  const match = req.path.match(/^\/(?:cliente\/|reportes\/)?(\d+)\//);
  if (!match || req.path.endsWith('/mensajes')) return next();
  const guard = async () => {
    if (req.user?.role === 'cliente' && !req.path.endsWith('/calificar')) return res.status(403).json({error:'No tienes permisos para realizar esta acción'});
    if (/\/(aprobar-asignar|rechazar)$/.test(req.path) && !['admin','supervisor'].includes(req.user?.role)) return res.status(403).json({error:'No tienes permisos para realizar esta acción'});
    if (/\/(reasignar|regenerar)$/.test(req.path) && req.user?.role !== 'admin') return res.status(403).json({error:'No tienes permisos para realizar esta acción'});
    if (/^\/cliente\//.test(req.path) && req.user?.role !== 'cliente') return res.status(403).json({error:'No tienes permisos para realizar esta acción'});
    try {
      const result = await pool.query("SELECT to_jsonb(t)->>'workflow_version' AS workflow_version FROM tickets_mantenimiento t WHERE id=$1", [Number(match[1])]);
      if (Number(result.rows[0]?.workflow_version) === 2) return res.status(409).json({ error: 'Usa el flujo actualizado de Mesa de tickets.' });
      next();
    } catch (error) { res.status(503).json({ error: 'No fue posible validar el flujo del ticket.' }); }
  };
  if (/^\/\d+\/calificar$/.test(req.path) && !req.headers.authorization) return guard();
  return authenticateToken(req,res,guard);
});

async function saveRatedTicketReport(client, ticketId, replace = false) {
  if (replace) throw Object.assign(new Error('Los PDF históricos se conservan sin sobrescribir.'), { status: 409 });
  const result = await client.query(`
    SELECT t.*, e.hostname AS equipo_hostname, e.marca AS equipo_marca,
      e.modelo AS equipo_modelo, e.serial AS equipo_serial, b.nombre AS base_nombre
    FROM tickets_mantenimiento t
    LEFT JOIN equipos e ON e.id = t.equipo_id
    LEFT JOIN catalogos_bases b ON b.id = t.base_id
    WHERE t.id = $1
  `, [ticketId]);
  const pdf = await createTicketReportPdf(result.rows[0]);
  if (replace) {
    await client.query('UPDATE reportes_tickets SET pdf = $2 WHERE ticket_id = $1', [ticketId, pdf]);
  } else {
    await client.query('INSERT INTO reportes_tickets (ticket_id, pdf) VALUES ($1, $2)', [ticketId, pdf]);
  }
  const row = result.rows[0];
  const safeFolio = String(row.folio || `TCK-${ticketId}`).replace(/[^A-Za-z0-9_-]/g, '');
  await archivePdfSafely({
    category: '02_Reportes_Mantenimiento',
    date: row.fecha_resolucion || row.fecha_calificacion || new Date(),
    filename: `${safeFolio}.pdf`,
    pdfBuffer: pdf,
    metadata: { folio: row.folio, empresa: row.empresa, base: row.base_nombre }
  });
}

router.get('/reportes', authenticateToken, authorizeRoles('admin', 'supervisor'), async (_req, res) => {
  try {
    const result = await pool.query(`
      SELECT t.id, t.folio, t.solicitante_nombre, t.tecnico_nombre, t.categoria_falla,
             t.fecha_calificacion, r.created_at
      FROM reportes_tickets r JOIN tickets_mantenimiento t ON t.id = r.ticket_id
      ORDER BY r.created_at DESC, t.id DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error('Error al listar reportes de tickets:', err);
    res.status(500).json({ error: 'No fue posible consultar los reportes de tickets' });
  }
});

router.get('/reportes/:id/pdf', authenticateToken, authorizeRoles('admin', 'supervisor'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: 'Ticket inválido' });
    const result = await pool.query('SELECT pdf FROM reportes_tickets WHERE ticket_id = $1', [id]);
    if (!result.rows.length) return res.status(404).json({ error: 'Reporte no encontrado' });
    res.set('Content-Type', 'application/pdf');
    res.set('Content-Disposition', `inline; filename="reporte-ticket-${id}.pdf"`);
    res.set('Cache-Control', 'private, no-store');
    res.send(result.rows[0].pdf);
  } catch (err) {
    console.error('Error al descargar reporte de ticket:', err);
    res.status(500).json({ error: 'No fue posible descargar el reporte' });
  }
});

// Rebuild an existing report from its rated ticket; never change its rating or closure.
router.post('/reportes/:id/regenerar', authenticateToken, authorizeRoles('admin'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: 'Ticket inválido' });
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    const existing = await client.query('SELECT ticket_id FROM reportes_tickets WHERE ticket_id = $1 FOR UPDATE', [id]);
    if (!existing.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Reporte no encontrado' });
    }
    await saveRatedTicketReport(client, id, true);
    await client.query('COMMIT');
    res.json({ message: 'Reporte actualizado correctamente' });
  } catch (err) {
    if (client) await client.query('ROLLBACK');
    console.error('Error al regenerar reporte de ticket:', err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'No fue posible actualizar el reporte' });
  } finally {
    if (client) client.release();
  }
});

const publicTicketCreateRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: 'Se alcanzó el límite de solicitudes. Intenta nuevamente en unos minutos.'
});
const publicTicketReadRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'Se alcanzó el límite de consultas. Intenta nuevamente en unos minutos.'
});

function hashClientToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function createClientToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function buildTeamsWebhookBody(webhookUrl, payload) {
  const title = payload.event === 'ticket_resuelto'
    ? 'Orden resuelta · Mesa de Ayuda TI'
    : payload.event === 'ticket_nuevo'
      ? 'Nuevo ticket · Mesa de Ayuda TI'
      : 'Actualización de ticket · Mesa de Ayuda TI';
  const text = payload.message || `Ticket ${payload.ticket?.folio || ''} (${payload.ticket?.estado || ''})`.trim();
  const facts = [
    payload.ticket?.folio && { name: 'Folio', value: String(payload.ticket.folio) },
    payload.ticket?.estado && { name: 'Estado', value: String(payload.ticket.estado) },
    payload.ticket?.categoria && { name: 'Categoría', value: String(payload.ticket.categoria) },
    payload.ticket?.tecnico_nombre && { name: 'Técnico', value: String(payload.ticket.tecnico_nombre) },
    payload.recipient?.solicitante_nombre && { name: 'Solicitante', value: String(payload.recipient.solicitante_nombre) }
  ].filter(Boolean);

  // Conectores heredados de Teams (webhook.office.com) requieren MessageCard.
  if (webhookUrl.includes('webhook.office.com')) {
    return {
      '@type': 'MessageCard',
      '@context': 'https://schema.org/extensions',
      summary: text,
      themeColor: payload.event === 'ticket_resuelto' ? '10B981' : '1D4ED8',
      title,
      text,
      sections: facts.length ? [{ facts }] : undefined
    };
  }

  // Workflows de Power Automate / Teams aceptan Adaptive Cards junto con los datos estructurados.
  return {
    ...payload,
    title,
    text,
    type: 'message',
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        contentUrl: null,
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          type: 'AdaptiveCard',
          version: '1.4',
          body: [
            { type: 'TextBlock', text: title, weight: 'Bolder', size: 'Medium', wrap: true },
            { type: 'TextBlock', text, wrap: true },
            ...(facts.length
              ? [{
                  type: 'FactSet',
                  facts: facts.map((f) => ({ title: `${f.name}:`, value: f.value }))
                }]
              : [])
          ]
        }
      }
    ]
  };
}

// Un flujo de Power Automate o un bot de Teams puede recibir este webhook y
// entregar la alerta al canal técnico o al usuario destinatario. No se envían
// secretos ni se bloquea la creación/cierre si Teams no está configurado.
async function sendTeamsNotification(payload) {
  const webhookUrl = process.env.TEAMS_NOTIFICATION_WEBHOOK_URL;
  if (!webhookUrl) return;
  try {
    const body = buildTeamsWebhookBody(webhookUrl, payload);
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.warn(`Teams webhook respondió con estado ${res.status}:`, detail.slice(0, 200));
    }
  } catch (err) {
    console.warn('No fue posible enviar la notificación a Teams:', err.message);
  }
}

function notifyTeamsTicketStatus(ticket, { event, message, recipient = {}, extraTicket = {} }) {
  if (!ticket) return;
  const details = [ticket.folio, ticket.categoria_falla].filter(Boolean).join(' · ');
  void sendTeamsNotification({
    event,
    audience: 'cliente',
    message: details ? `${message} (${details})` : message,
    recipient: {
      empleado_id: ticket.empleado_id || null,
      solicitante_nombre: ticket.solicitante_nombre || null,
      solicitante_email: ticket.solicitante_email || null,
      ...recipient
    },
    ticket: {
      id: ticket.id,
      folio: ticket.folio,
      estado: ticket.estado,
      equipo_id: ticket.equipo_id || null,
      categoria: ticket.categoria_falla || null,
      tecnico_nombre: ticket.tecnico_nombre || null,
      ...extraTicket
    }
  });
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatMxDateTime(value) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(date);
}

async function resolveTicketRecipient(ticket) {
  let email = String(ticket?.solicitante_email || '').trim();
  let name = String(ticket?.solicitante_nombre || '').trim();
  if ((!email || !name) && ticket?.empleado_id) {
    try {
      const empRes = await pool.query('SELECT nombre, email FROM empleados WHERE id = $1 LIMIT 1', [ticket.empleado_id]);
      if (empRes.rows[0]) {
        if (!email && empRes.rows[0].email) email = String(empRes.rows[0].email).trim();
        if (!name && empRes.rows[0].nombre) name = String(empRes.rows[0].nombre).trim();
      }
    } catch (err) {
      console.warn('No se pudo consultar correo del empleado:', err.message);
    }
  }
  return { email, name: name || 'Usuario' };
}

function notifyTicketEmail(ticket, { event, extra = {} }) {
  if (!ticket?.id) return;
  void (async () => {
    try {
      const to = await resolveTicketRecipient(ticket);
      const folio = ticket.folio || `#${ticket.id}`;
      const tecnico = ticket.tecnico_nombre || 'Equipo de TI';
      const categoria = ticket.categoria_falla || 'Soporte Técnico';
      const descripcion = ticket.descripcion_problema || '';

      if (event === 'ticket_aceptado') {
        const subject = `[Mesa de Ayuda TI] Ticket ${folio} aceptado y asignado`;
        const fecha = formatMxDateTime(ticket.fecha_programada_atencion || ticket.fecha_asignado || ticket.fecha_abierto);
        const htmlContent = `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#1e293b;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
            <div style="background:#17365d;color:#ffffff;padding:16px 20px">
              <h2 style="margin:0;font-size:18px">Tu solicitud ha sido aceptada</h2>
              <p style="margin:4px 0 0;font-size:13px;opacity:0.9">Folio: <strong>${escapeHtml(folio)}</strong></p>
            </div>
            <div style="padding:20px;font-size:14px;line-height:1.5">
              <p>Hola <strong>${escapeHtml(to.name)}</strong>,</p>
              <p>Te confirmamos que tu ticket de soporte ha sido aceptado y asignado para su atención.</p>
              <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:13px">
                <tr><td style="padding:6px 0;color:#64748b;width:150px">Folio:</td><td style="padding:6px 0;font-weight:bold">${escapeHtml(folio)}</td></tr>
                <tr><td style="padding:6px 0;color:#64748b">Técnico asignado:</td><td style="padding:6px 0;font-weight:bold">${escapeHtml(tecnico)}</td></tr>
                <tr><td style="padding:6px 0;color:#64748b">Categoría:</td><td style="padding:6px 0">${escapeHtml(categoria)}</td></tr>
                <tr><td style="padding:6px 0;color:#64748b">Fecha de atención:</td><td style="padding:6px 0">${escapeHtml(fecha)}</td></tr>
                <tr><td style="padding:6px 0;color:#64748b;vertical-align:top">Descripción:</td><td style="padding:6px 0">${escapeHtml(descripcion)}</td></tr>
              </table>
              <p style="font-size:12px;color:#64748b;margin-top:20px">Este correo sirve como comprobante automático de seguimiento de Mesa de Ayuda TI.</p>
            </div>
          </div>`;
        const textContent = `Hola ${to.name}, tu ticket ${folio} ha sido aceptado y asignado a ${tecnico}. Categoría: ${categoria}. Fecha: ${fecha}.`;
        await sendTransactionalEmail({ ticketId: ticket.id, evento: event, to, subject, htmlContent, textContent });
        return;
      }

      if (event === 'ticket_en_proceso') {
        const subject = `[Mesa de Ayuda TI] Ticket ${folio} en proceso de atención`;
        const fechaInicio = formatMxDateTime(ticket.fecha_inicio_atencion || new Date());
        const htmlContent = `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#1e293b;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
            <div style="background:#1d4ed8;color:#ffffff;padding:16px 20px">
              <h2 style="margin:0;font-size:18px">Tu ticket está en proceso</h2>
              <p style="margin:4px 0 0;font-size:13px;opacity:0.9">Folio: <strong>${escapeHtml(folio)}</strong></p>
            </div>
            <div style="padding:20px;font-size:14px;line-height:1.5">
              <p>Hola <strong>${escapeHtml(to.name)}</strong>,</p>
              <p>Te informamos que el técnico asignado ya inició la atención de tu solicitud.</p>
              <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:13px">
                <tr><td style="padding:6px 0;color:#64748b;width:150px">Folio:</td><td style="padding:6px 0;font-weight:bold">${escapeHtml(folio)}</td></tr>
                <tr><td style="padding:6px 0;color:#64748b">Técnico:</td><td style="padding:6px 0;font-weight:bold">${escapeHtml(tecnico)}</td></tr>
                <tr><td style="padding:6px 0;color:#64748b">Categoría:</td><td style="padding:6px 0">${escapeHtml(categoria)}</td></tr>
                <tr><td style="padding:6px 0;color:#64748b">Inicio de atención:</td><td style="padding:6px 0">${escapeHtml(fechaInicio)}</td></tr>
                <tr><td style="padding:6px 0;color:#64748b;vertical-align:top">Descripción:</td><td style="padding:6px 0">${escapeHtml(descripcion)}</td></tr>
              </table>
              <p style="font-size:12px;color:#64748b;margin-top:20px">Este correo queda registrado como seguimiento automático de Mesa de Ayuda TI.</p>
            </div>
          </div>`;
        const textContent = `Hola ${to.name}, tu ticket ${folio} ya está en proceso de atención con ${tecnico} (inicio: ${fechaInicio}). Categoría: ${categoria}.`;
        await sendTransactionalEmail({ ticketId: ticket.id, evento: event, to, subject, htmlContent, textContent });
        return;
      }

      if (event === 'ticket_finalizado') {
        const fullRes = await pool.query(`
          SELECT t.*, e.hostname AS equipo_hostname, e.marca AS equipo_marca,
                 e.modelo AS equipo_modelo, e.serial AS equipo_serial, b.nombre AS base_nombre,
                 r.pdf AS reporte_pdf
          FROM tickets_mantenimiento t
          LEFT JOIN equipos e ON e.id = t.equipo_id
          LEFT JOIN catalogos_bases b ON b.id = t.base_id
          LEFT JOIN reportes_tickets r ON r.ticket_id = t.id
          WHERE t.id = $1
        `, [ticket.id]);
        const fullTicket = fullRes.rows[0] || ticket;
        const diagnostico = extra.diagnostico || fullTicket.diagnostico_tecnico || 'Atendido';
        const solucion = extra.solucion || fullTicket.solucion_tecnico || 'Servicio completado';
        const fechaCierre = formatMxDateTime(fullTicket.fecha_calificacion || fullTicket.fecha_resolucion || new Date());
        const calificacion = fullTicket.calificacion_servicio ? `${fullTicket.calificacion_servicio} / 5` : 'Registrada';
        const comentarios = fullTicket.comentarios_cierre || 'Sin comentarios adicionales';

        let attachments = [];
        try {
          const pdfBuffer = fullTicket.reporte_pdf
            ? Buffer.from(fullTicket.reporte_pdf)
            : createTicketReportPdf(fullTicket, { allowUnrated: true });
          const safeFolio = String(folio).replace(/[^a-zA-Z0-9_-]/g, '_');
          attachments = [{
            name: `Reporte-Ticket-${safeFolio}.pdf`,
            contentType: 'application/pdf',
            contentBase64: pdfBuffer.toString('base64')
          }];
        } catch (pdfErr) {
          console.warn(`No se pudo generar el PDF adjunto para ticket ${folio}:`, pdfErr.message);
        }

        const subject = `[Mesa de Ayuda TI] Ticket ${folio} finalizado y calificado — Documento R4PTI1 adjunto`;
        const htmlContent = `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#1e293b;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
            <div style="background:#0f766e;color:#ffffff;padding:16px 20px">
              <h2 style="margin:0;font-size:18px">Ticket finalizado y documentado</h2>
              <p style="margin:4px 0 0;font-size:13px;opacity:0.9">Folio: <strong>${escapeHtml(folio)}</strong></p>
            </div>
            <div style="padding:20px;font-size:14px;line-height:1.5">
              <p>Hola <strong>${escapeHtml(to.name)}</strong>,</p>
              <p>Gracias por confirmar y calificar la atención. Adjuntamos el documento oficial completo (<strong>R4PTI1</strong>) en PDF, listo para imprimir y recabar firmas, como evidencia de cierre del ticket.</p>
              <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:13px">
                <tr><td style="padding:6px 0;color:#64748b;width:150px">Folio:</td><td style="padding:6px 0;font-weight:bold">${escapeHtml(folio)}</td></tr>
                <tr><td style="padding:6px 0;color:#64748b">Técnico:</td><td style="padding:6px 0">${escapeHtml(tecnico)}</td></tr>
                <tr><td style="padding:6px 0;color:#64748b">Fecha de cierre:</td><td style="padding:6px 0">${escapeHtml(fechaCierre)}</td></tr>
                <tr><td style="padding:6px 0;color:#64748b;vertical-align:top">Diagnóstico:</td><td style="padding:6px 0">${escapeHtml(diagnostico)}</td></tr>
                <tr><td style="padding:6px 0;color:#64748b;vertical-align:top">Solución:</td><td style="padding:6px 0">${escapeHtml(solucion)}</td></tr>
                <tr><td style="padding:6px 0;color:#64748b">Calificación:</td><td style="padding:6px 0;font-weight:bold">${escapeHtml(calificacion)}</td></tr>
                <tr><td style="padding:6px 0;color:#64748b;vertical-align:top">Comentarios:</td><td style="padding:6px 0">${escapeHtml(comentarios)}</td></tr>
              </table>
              <p style="font-size:12px;color:#64748b;margin-top:20px">Este correo y el PDF adjunto quedan registrados como evidencia oficial de finalización de Mesa de Ayuda TI.</p>
            </div>
          </div>`;
        const textContent = `Hola ${to.name}, tu ticket ${folio} fue finalizado y calificado (${calificacion}) el ${fechaCierre}. Técnico: ${tecnico}. Diagnóstico: ${diagnostico}. Solución: ${solucion}. Comentarios: ${comentarios}. Se adjunta el PDF oficial R4PTI1 listo para imprimir y recabar firmas.`;
        await sendTransactionalEmail({ ticketId: ticket.id, evento: event, to, subject, htmlContent, textContent, attachments });
      }
    } catch (err) {
      console.warn('Error en notifyTicketEmail:', err.message);
    }
  })();
}

function validatePublicTicket({ solicitante_nombre, solicitante_email, descripcion_problema, fotos_evidencia }) {
  if (!solicitante_nombre || solicitante_nombre.trim().length > 150) return 'El nombre del solicitante es obligatorio y debe tener máximo 150 caracteres';
  if (!descripcion_problema || descripcion_problema.trim().length > 4000) return 'La descripción es obligatoria y debe tener máximo 4,000 caracteres';
  if (solicitante_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(solicitante_email.trim())) return 'El correo electrónico no es válido';
  if (!Array.isArray(fotos_evidencia)) return 'Las evidencias deben enviarse como una lista';
  if (fotos_evidencia.length > 3 || fotos_evidencia.some((photo) => typeof photo !== 'string' || photo.length > 2_800_000)) {
    return 'Puedes adjuntar hasta 3 imágenes de máximo 2 MB cada una';
  }
  return null;
}

async function requireAssignedTechnician(req, res, next) {
  if (req.user.role === 'admin' || req.user.role === 'supervisor') return next();
  try {
    const result = await pool.query(
      'SELECT id FROM tickets_mantenimiento WHERE id = $1 AND tecnico_id = $2',
      [parseInt(req.params.id, 10), req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(403).json({ error: 'Sólo el técnico asignado puede modificar este ticket' });
    }
    next();
  } catch (err) {
    next(err);
  }
}

// El número de ticket incorpora fecha, hora y orden correlativo del día.
async function generarSiguienteFolio() {
  const now = new Date();
  const day = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const time = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
  const res = await pool.query(
    "SELECT COUNT(*)::int AS total FROM tickets_mantenimiento WHERE folio LIKE $1",
    [`TCK-${day}-%`]
  );
  const correlativo = String((res.rows[0]?.total || 0) + 1).padStart(4, '0');
  return `TCK-${day}-${time}-${correlativo}`;
}

// 1. Cualquier persona puede levantar un ticket. El equipo personal no es requisito.
router.post('/', publicTicketCreateRateLimit, authenticateToken, authorizeRoles('cliente'), async (req, res) => {
  try {
    const {
      equipo_id,
      empleado_id,
      solicitante_nombre,
      solicitante_email,
      solicitante_telefono,
      solicitante_puesto,
      proyecto_nombre,
      numero_orden,
      area_solicitante,
      area_afectada_id,
      tipo_recurso,
      empresa,
      tipo_servicio,
      categoria_falla,
      descripcion_problema,
      fotos_evidencia,
      prioridad
    } = req.body;

    const validationError = validatePublicTicket({
      solicitante_nombre,
      solicitante_email,
      descripcion_problema,
      fotos_evidencia
    });
    if (validationError) return res.status(400).json({ error: validationError });

    // El QR es opcional para clientes: permite identificar el equipo exacto.
    // Sin QR se crea un reporte general ligado a la persona; si sólo tiene un
    // equipo asignado, se asocia automáticamente para ayudar al técnico.
    let eqArea = area_solicitante;
    let eqEmpresa = empresa;
    // El PIN vincula el ticket al empleado real; los datos visibles pueden
    // corregirse para reflejar la solicitud sin permitir suplantación.
    let eqEmpId = parseInt(req.user.empleado_id, 10);
    let resolvedEquipmentId = equipo_id ? parseInt(equipo_id, 10) : null;
    let areaAfectada = null;
    const clientAreaResult = await pool.query('SELECT area FROM empleados WHERE id = $1', [eqEmpId]);
    const clientArea = clientAreaResult.rows[0]?.area || null;

    if (tipo_recurso === 'red_internet') {
      if (resolvedEquipmentId) return res.status(400).json({ error: 'Para reportar red o internet selecciona un área, no un equipo' });
      const areaId = Number(area_afectada_id);
      if (!Number.isInteger(areaId) || areaId <= 0) return res.status(400).json({ error: 'Selecciona el área donde ocurre la falla de red o internet' });
      const areaResult = await pool.query('SELECT nombre FROM catalogos_areas WHERE id = $1', [areaId]);
      if (!areaResult.rows.length) return res.status(400).json({ error: 'El área seleccionada no está registrada en el catálogo' });
      areaAfectada = areaResult.rows[0].nombre;
    } else if (area_afectada_id) {
      return res.status(400).json({ error: 'El área afectada sólo aplica a reportes de red o internet' });
    }

    if (resolvedEquipmentId) {
      const eqCheck = await pool.query(`
        SELECT e.area, e.empresa, e.empleado_id, e.estado_id, te.nombre AS tipo_equipo_nombre,
               COALESCE(ec2.disponible_soporte, TRUE) AS disponible_soporte
        FROM equipos e
        LEFT JOIN tipos_equipo te ON te.id = e.tipo_equipo_id
        LEFT JOIN equipos_categoria_2 ec2 ON ec2.equipo_id = e.id
        WHERE e.id = $1
      `, [resolvedEquipmentId]);
      if (eqCheck.rows.length > 0) {
        const equipment = eqCheck.rows[0];
        const isPrinter = /impres/i.test(equipment.tipo_equipo_nombre || '');
        const printerAvailable = equipment.disponible_soporte !== false && ![3, 4].includes(Number(equipment.estado_id));
        if (isPrinter && !printerAvailable) {
          return res.status(400).json({ error: 'La impresora seleccionada no está disponible para reportes' });
        }
        const sameArea = clientArea && equipment.area && String(equipment.area).trim().toUpperCase() === String(clientArea).trim().toUpperCase();
        if (!isPrinter && equipment.empleado_id !== eqEmpId && !sameArea) {
          return res.status(403).json({ error: 'Sólo puedes reportar tus equipos asignados o recursos de tu área' });
        }
        if (!isPrinter && [3, 4].includes(Number(equipment.estado_id))) {
          return res.status(400).json({ error: 'El equipo seleccionado no está disponible para reportes' });
        }
        if (!eqArea) eqArea = eqCheck.rows[0].area;
        if (!eqEmpresa) eqEmpresa = eqCheck.rows[0].empresa;
      } else {
        return res.status(404).json({ error: 'Equipo no encontrado' });
      }
    }

    const folio = await generarSiguienteFolio();
    const clientAccessToken = createClientToken();

    const query = `
      INSERT INTO tickets_mantenimiento (
        folio,
        equipo_id,
        empleado_id,
        solicitante_nombre,
        solicitante_email,
        solicitante_telefono,
        solicitante_puesto,
        proyecto_nombre,
        numero_orden,
        area_solicitante,
        area_afectada,
        empresa,
        tipo_servicio,
        categoria_falla,
        descripcion_problema,
        fotos_evidencia,
        prioridad,
        cliente_token_hash,
        base_id,
        estado
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, 'nuevo')
      RETURNING *;
    `;

    const values = [
      folio,
      resolvedEquipmentId,
      eqEmpId ? parseInt(eqEmpId, 10) : null,
      solicitante_nombre.trim(),
      solicitante_email ? solicitante_email.trim() : null,
      solicitante_telefono ? solicitante_telefono.trim() : null,
      solicitante_puesto ? solicitante_puesto.trim() : null,
      proyecto_nombre ? proyecto_nombre.trim() : null,
      numero_orden ? numero_orden.trim() : null,
      eqArea || 'General',
      areaAfectada,
      eqEmpresa || 'ITZ OIL & GAS',
      tipo_servicio || 'correctivo',
      categoria_falla || 'General',
      descripcion_problema.trim(),
      JSON.stringify(fotos_evidencia || []),
      prioridad || 'media',
      hashClientToken(clientAccessToken)
    ];

    const client = await pool.connect();
    let ticket;
    try {
      await client.query('BEGIN');
      const owner = await client.query('SELECT base_id FROM empleados WHERE id = $1 FOR UPDATE', [eqEmpId]);
      if (!owner.rows[0]?.base_id) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Tu cuenta no tiene una base asignada. Solicita al administrador que la registre.' });
      }
      const pending = await client.query("SELECT id, folio, calificacion_pendiente FROM tickets_mantenimiento WHERE empleado_id = $1 AND (calificacion_pendiente OR estado IN ('nuevo', 'pendiente_aprobacion', 'abierto', 'asignado', 'en_proceso', 'resuelto')) ORDER BY created_at DESC LIMIT 1", [eqEmpId]);
      if (pending.rows.length) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: pending.rows[0].calificacion_pendiente ? 'Califica tu ticket finalizado antes de crear otro.' : 'Ya tienes un ticket en atención. Espera a que finalice y califícalo antes de crear otro.', ticket_pendiente: pending.rows[0] });
      }
      const result = await client.query(query, [...values, owner.rows[0].base_id]);
      ticket = result.rows[0];
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
    try {
      const technicians = await pool.query(`
        SELECT u.id FROM usuarios u JOIN empleados e ON e.id = u.empleado_id
        WHERE e.role = 'tecnico' AND e.estado = 'activo' AND e.base_id = $1
      `, [ticket.base_id]);
      await Promise.all(technicians.rows.map(({ id }) => pool.query(
        `INSERT INTO notificaciones_tickets (usuario_id, ticket_id, tipo) VALUES ($1, $2, 'nuevo_ticket')`, [id, ticket.id]
      )));
    } catch (notificationError) {
      console.error('Ticket creado, pero no se pudieron generar notificaciones:', notificationError);
    }
    void sendTeamsNotification({
      event: 'ticket_nuevo',
      audience: 'tecnicos',
      message: `Nuevo ticket recibido (${ticket.folio}${ticket.categoria_falla ? ` · ${ticket.categoria_falla}` : ''})`,
      recipient: {
        empleado_id: ticket.empleado_id || null,
        solicitante_nombre: ticket.solicitante_nombre || null,
        solicitante_email: ticket.solicitante_email || null
      },
      ticket: { id: ticket.id, folio: ticket.folio, estado: ticket.estado, prioridad: ticket.prioridad, categoria: ticket.categoria_falla, solicitante: ticket.solicitante_nombre }
    });
    delete ticket.cliente_token_hash;
    res.status(201).json({
      message: 'Ticket creado exitosamente',
      ticket,
      access_token: clientAccessToken
    });
  } catch (err) {
    console.error('Error al crear ticket:', err);
    res.status(500).json({ error: 'Error al registrar el ticket' });
  }
});

// Avisos internos para la PWA técnica. El cliente no expone datos a técnicos no asignados.
router.get('/tecnico/notificaciones', authenticateToken, authorizeRoles('tecnico'), async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT n.id, n.ticket_id, n.tipo, n.leida, n.created_at, t.folio, t.prioridad
      FROM notificaciones_tickets n
      JOIN tickets_mantenimiento t ON t.id = n.ticket_id
      JOIN usuarios u ON u.id = n.usuario_id
      JOIN empleados emp ON emp.id = u.empleado_id
      WHERE n.usuario_id = $1 AND (n.tipo <> 'nuevo_ticket' OR (t.estado = 'nuevo' AND t.base_id = emp.base_id))
      ORDER BY n.leida ASC, n.created_at DESC
      LIMIT 20
    `, [req.user.id]);
    res.json(result.rows);
  } catch (err) {
    console.error('Error al consultar notificaciones:', err);
    res.status(500).json({ error: 'Error al consultar notificaciones' });
  }
});

router.put('/tecnico/notificaciones/leidas', authenticateToken, authorizeRoles('tecnico'), async (req, res) => {
  try {
    await pool.query('UPDATE notificaciones_tickets SET leida = TRUE WHERE usuario_id = $1 AND leida = FALSE', [req.user.id]);
    res.json({ message: 'Notificaciones marcadas como leídas' });
  } catch (err) {
    console.error('Error al actualizar notificaciones:', err);
    res.status(500).json({ error: 'Error al actualizar notificaciones' });
  }
});

// 2. Métricas y resumen estadístico de tickets
router.get('/stats/resumen', authenticateToken, authorizeRoles('admin', 'supervisor'), async (req, res) => {
  try {
    const statsQuery = `
      SELECT
        COUNT(*) as total,
        COUNT(*) FILTER (WHERE estado = 'abierto') as abiertos,
        COUNT(*) FILTER (WHERE estado = 'asignado') as asignados,
        COUNT(*) FILTER (WHERE estado = 'en_proceso') as en_proceso,
        COUNT(*) FILTER (WHERE estado = 'resuelto') as resueltos,
        COUNT(*) FILTER (WHERE estado = 'cerrado') as cerrados,
        COUNT(*) FILTER (WHERE estado = 'rechazado') as rechazados,
        COUNT(*) FILTER (WHERE prioridad IN ('critica','urgente') AND estado NOT IN ('resuelto', 'cerrado', 'rechazado')) as criticos_pendientes,
        ROUND(AVG(calificacion_servicio) FILTER (WHERE calificacion_servicio IS NOT NULL), 1) as promedio_satisfaccion
      FROM tickets_mantenimiento;
    `;
    const result = await pool.query(statsQuery);
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Error al obtener estadísticas de tickets:', err);
    res.status(500).json({ error: 'Error al consultar estadísticas' });
  }
});

// 3. Listar tickets del cliente (sin requerir token de TI, buscando por email, folio o equipo)
// La PWA consulta por la identidad de la sesión, no por los datos guardados en
// un teléfono. Así el cliente ve sus solicitudes desde cualquier dispositivo.
router.get('/cliente/mis-tickets', authenticateToken, authorizeRoles('cliente'), async (req, res) => {
  try {
    const employeeId = parseInt(req.user.empleado_id, 10);
    if (!employeeId) return res.status(403).json({ error: 'La cuenta de cliente no está vinculada a un empleado' });

    const result = await pool.query(`
      SELECT
        t.id, t.folio, t.solicitante_nombre, t.tipo_servicio, t.categoria_falla, t.descripcion_problema, t.area_afectada,
        t.prioridad, t.estado, t.tecnico_nombre, t.fecha_programada_atencion,
        t.fecha_abierto, t.fecha_inicio_atencion, t.fecha_resolucion, t.motivo_rechazo,
        t.diagnostico_tecnico, t.solucion_tecnico, t.calificacion_servicio, t.calificacion_pendiente, t.comentarios_cierre, t.created_at,
        e.hostname, e.serial, e.marca, e.modelo
      FROM tickets_mantenimiento t
      LEFT JOIN equipos e ON t.equipo_id = e.id
      WHERE t.empleado_id = $1
      ORDER BY t.created_at DESC
    `, [employeeId]);
    res.json(result.rows);
  } catch (err) {
    console.error('Error al consultar los tickets del cliente:', err);
    res.status(500).json({ error: 'Error al consultar tus tickets' });
  }
});

router.get('/cliente', publicTicketReadRateLimit, async (req, res) => {
  try {
    const { folio, access_token: accessToken } = req.query;
    if (!folio || !accessToken) {
      return res.status(400).json({ error: 'Se requiere el folio y el código privado del ticket' });
    }

    const query = `
      SELECT 
        t.id, t.folio, t.solicitante_nombre, t.tipo_servicio, t.categoria_falla, t.descripcion_problema,
        t.prioridad, t.estado, t.tecnico_nombre, t.fecha_programada_atencion,
        t.fecha_abierto, t.fecha_inicio_atencion, t.fecha_resolucion, t.motivo_rechazo,
        t.diagnostico_tecnico, t.solucion_tecnico, t.calificacion_servicio, t.calificacion_pendiente, t.comentarios_cierre, t.created_at,
        e.hostname,
        e.serial,
        e.marca,
        e.modelo
      FROM tickets_mantenimiento t
      LEFT JOIN equipos e ON t.equipo_id = e.id
      WHERE UPPER(t.folio) = UPPER($1) AND t.cliente_token_hash = $2
    `;
    const result = await pool.query(query, [folio.trim(), hashClientToken(accessToken)]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Ticket no encontrado o código privado inválido' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Error al consultar tickets de cliente:', err);
    res.status(500).json({ error: 'Error al buscar tickets' });
  }
});

// El cliente autenticado puede calificar solicitudes propias aun si las creó
// desde otro teléfono y no conserva el código privado local.
router.post('/cliente/:id/calificar', authenticateToken, authorizeRoles('cliente'), async (req, res) => {
  let client;
  try {
    const employeeId = parseInt(req.user.empleado_id, 10);
    const califNum = parseInt(req.body.calificacion, 10);
    if (!employeeId) return res.status(403).json({ error: 'La cuenta de cliente no está vinculada a un empleado' });
    if (isNaN(califNum) || califNum < 1 || califNum > 5) {
      return res.status(400).json({ error: 'La calificación debe ser un valor del 1 al 5' });
    }

    client = await pool.connect();
    await client.query('BEGIN');
    const result = await client.query(`
      UPDATE tickets_mantenimiento
      SET calificacion_servicio = $1, comentarios_cierre = $2, fecha_calificacion = CURRENT_TIMESTAMP, calificacion_pendiente = FALSE, updated_at = CURRENT_TIMESTAMP
      WHERE id = $3 AND empleado_id = $4 AND estado = 'cerrado' AND calificacion_pendiente
      RETURNING *
    `, [califNum, req.body.comentarios_cierre ? req.body.comentarios_cierre.trim() : null, parseInt(req.params.id, 10), employeeId]);

    if (!result.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Ticket no encontrado' });
    }
    await saveRatedTicketReport(client, result.rows[0].id);
    await client.query('COMMIT');
    notifyTicketEmail(result.rows[0], { event: 'ticket_finalizado' });
    res.json({ message: '¡Muchas gracias! Tu calificación y comentarios han sido registrados.', ticket: result.rows[0] });
  } catch (err) {
    if (client) await client.query('ROLLBACK');
    console.error('Error al calificar ticket de cliente:', err);
    res.status(500).json({ error: 'Error al registrar calificación' });
  } finally {
    if (client) client.release();
  }
});

// Pool compartido: un técnico toma el siguiente ticket disponible. La operación
// es atómica para que dos técnicos no puedan apropiarse del mismo ticket.
router.get('/tecnico/pool', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT t.*, e.hostname, e.serial, e.marca, e.modelo
      FROM tickets_mantenimiento t
      LEFT JOIN equipos e ON e.id = t.equipo_id
      WHERE t.estado = 'nuevo' AND ($2 <> 'tecnico' OR t.base_id = (SELECT emp.base_id FROM usuarios u JOIN empleados emp ON emp.id = u.empleado_id WHERE u.id = $1))
      ORDER BY CASE t.prioridad WHEN 'critica' THEN 1 WHEN 'alta' THEN 2 WHEN 'media' THEN 3 ELSE 4 END, t.created_at ASC
    `, [req.user.id, req.user.role]);
    res.json(result.rows);
  } catch (err) {
    console.error('Error al consultar pool de tickets:', err);
    res.status(500).json({ error: 'No fue posible obtener el pool de tickets' });
  }
});

router.put('/:id/tomar', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    const result = await pool.query(`
      UPDATE tickets_mantenimiento
      SET estado = 'abierto', tecnico_id = $1, tecnico_nombre = $2,
          fecha_abierto = COALESCE(fecha_abierto, CURRENT_TIMESTAMP), updated_at = CURRENT_TIMESTAMP
      WHERE id = $3 AND estado = 'nuevo' AND ($4 <> 'tecnico' OR base_id = (SELECT emp.base_id FROM usuarios u JOIN empleados emp ON emp.id = u.empleado_id WHERE u.id = $1))
      RETURNING *
    `, [req.user.id, req.user.nombre, parseInt(req.params.id, 10), req.user.role]);
    if (!result.rows.length) return res.status(409).json({ error: 'Este ticket ya fue tomado por otro técnico' });
    const ticket = result.rows[0];
    notifyTeamsTicketStatus(ticket, {
      event: 'ticket_aceptado',
      message: 'Tu orden ha sido aceptada'
    });
    notifyTicketEmail(ticket, { event: 'ticket_aceptado' });
    res.json({ message: 'Ticket abierto y asignado a tu bandeja', ticket });
  } catch (err) {
    console.error('Error al tomar ticket:', err);
    res.status(500).json({ error: 'No fue posible tomar el ticket' });
  }
});

// 4. Bandeja del supervisor: tickets pendientes de revisión y asignación
router.get('/supervisor/pendientes', authenticateToken, authorizeRoles('admin', 'supervisor'), async (req, res) => {
  try {
    const query = `
      SELECT 
        t.*,
        e.hostname,
        e.serial,
        e.marca,
        e.modelo,
        e.personal_asignado as equipo_asignado
      FROM tickets_mantenimiento t
      LEFT JOIN equipos e ON t.equipo_id = e.id
      WHERE t.estado = 'abierto'
      ORDER BY 
        CASE t.prioridad
          WHEN 'critica' THEN 1
          WHEN 'alta' THEN 2
          WHEN 'media' THEN 3
          WHEN 'baja' THEN 4
          ELSE 5
        END,
        t.created_at ASC;
    `;
    const result = await pool.query(query);
    res.json(result.rows);
  } catch (err) {
    console.error('Error al listar tickets pendientes:', err);
    res.status(500).json({ error: 'Error al obtener tickets pendientes' });
  }
});

// 5. Bandeja del técnico: tickets asignados al técnico en sesión
router.get('/tecnico/mis-tickets', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    const userId = req.user.id;
    const userNombre = req.user.nombre;

    const query = `
      SELECT 
        t.*,
        e.hostname,
        e.serial,
        e.marca,
        e.modelo,
        e.so as equipo_so,
        e.cpu as equipo_cpu,
        e.ram_capacidad as equipo_ram,
        e.disco_capacidad as equipo_disco,
        e.personal_asignado as equipo_asignado
      FROM tickets_mantenimiento t
      LEFT JOIN equipos e ON t.equipo_id = e.id
      WHERE t.tecnico_id = $1
        AND t.estado IN ('abierto', 'asignado', 'en_proceso', 'resuelto')
      ORDER BY 
        CASE t.estado
          WHEN 'en_proceso' THEN 1
          WHEN 'abierto' THEN 2
          WHEN 'asignado' THEN 3
          WHEN 'resuelto' THEN 4
          ELSE 4
        END,
        t.fecha_programada_atencion ASC NULLS LAST,
        t.created_at DESC;
    `;
    const result = await pool.query(query, [userId]);
    res.json(result.rows);
  } catch (err) {
    console.error('Error al obtener tickets del técnico:', err);
    res.status(500).json({ error: 'Error al obtener tickets del técnico' });
  }
});

// Vincula un ticket al equipo seleccionado por el técnico antes de atenderlo.
// Si el reporte pertenece a un empleado, el equipo debe estar bajo su resguardo.
router.put('/:id/vincular-reporte', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), requireAssignedTechnician, async (req, res) => {
  try {
    const reportId = Number(req.body?.mantenimiento_id);
    if (!Number.isInteger(reportId) || reportId <= 0) return res.status(400).json({ error: 'Reporte inválido' });
    const result = await pool.query(`
      UPDATE tickets_mantenimiento t SET mantenimiento_id = m.id, updated_at = CURRENT_TIMESTAMP
      FROM mantenimientos m
      WHERE t.id = $1 AND m.id = $2 AND t.equipo_id = m.equipo_id
        AND t.estado = 'en_proceso' AND m.estado = 'completado'
        AND (t.mantenimiento_id IS NULL OR t.mantenimiento_id = m.id)
      RETURNING t.id, t.mantenimiento_id
    `, [parseInt(req.params.id, 10), reportId]);
    if (!result.rowCount) return res.status(409).json({ error: 'El reporte no corresponde al equipo, el ticket no está en proceso o ya tiene un reporte vinculado' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Error al vincular reporte:', err);
    res.status(500).json({ error: 'No fue posible vincular el reporte' });
  }
});

router.put('/:id/vincular-equipo', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), requireAssignedTechnician, async (req, res) => {
  try {
    const ticketId = parseInt(req.params.id, 10);
    const equipmentId = parseInt(req.body?.equipo_id, 10);
    if (!ticketId || !equipmentId) return res.status(400).json({ error: 'Selecciona un equipo válido' });

    const ticketResult = await pool.query('SELECT id, empleado_id FROM tickets_mantenimiento WHERE id = $1', [ticketId]);
    const equipmentResult = await pool.query('SELECT id, empleado_id FROM equipos WHERE id = $1 AND (estado_id IS NULL OR estado_id != 4)', [equipmentId]);
    if (!ticketResult.rows.length || !equipmentResult.rows.length) return res.status(404).json({ error: 'Ticket o equipo no encontrado' });

    const ticket = ticketResult.rows[0];
    const equipment = equipmentResult.rows[0];
    if (ticket.empleado_id && ticket.empleado_id !== equipment.empleado_id) {
      return res.status(403).json({ error: 'El equipo seleccionado no está asignado al solicitante del ticket' });
    }

    const result = await pool.query(
      'UPDATE tickets_mantenimiento SET equipo_id = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *',
      [equipmentId, ticketId]
    );
    res.json({ message: 'Equipo vinculado al ticket', ticket: result.rows[0] });
  } catch (err) {
    console.error('Error al vincular equipo al ticket:', err);
    res.status(500).json({ error: 'No fue posible vincular el equipo al ticket' });
  }
});

// 6. Listado general de tickets con filtros (Consola Supervisor / Admin)
router.get('/', authenticateToken, authorizeRoles('admin', 'supervisor'), async (req, res) => {
  try {
    const { estado, prioridad, tecnico_id, equipo_id, q } = req.query;

    let query = `
      SELECT 
        t.*,
        e.hostname,
        e.serial,
        e.marca,
        e.modelo,
        e.personal_asignado as equipo_asignado, b.nombre AS base_nombre
      FROM tickets_mantenimiento t
      LEFT JOIN equipos e ON t.equipo_id = e.id
      LEFT JOIN catalogos_bases b ON b.id = t.base_id
      WHERE 1=1
    `;
    const params = [];
    let idx = 1;

    if (estado) {
      query += ` AND t.estado = $${idx++}`;
      params.push(estado);
    }
    if (prioridad) {
      query += ` AND t.prioridad = $${idx++}`;
      params.push(prioridad);
    }
    if (tecnico_id) {
      query += ` AND t.tecnico_id = $${idx++}`;
      params.push(parseInt(tecnico_id, 10));
    }
    if (equipo_id) {
      query += ` AND t.equipo_id = $${idx++}`;
      params.push(parseInt(equipo_id, 10));
    }
    if (q) {
      query += ` AND (
        t.folio ILIKE $${idx} OR 
        t.solicitante_nombre ILIKE $${idx} OR 
        t.solicitante_email ILIKE $${idx} OR 
        t.descripcion_problema ILIKE $${idx} OR
        e.serial ILIKE $${idx} OR
        e.hostname ILIKE $${idx}
      )`;
      params.push(`%${q.trim()}%`);
      idx++;
    }

    query += ' ORDER BY t.created_at DESC';
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error('Error al listar tickets:', err);
    res.status(500).json({ error: 'Error al consultar tickets' });
  }
});

// Cursor de mensajes visibles para avisos, incluso con el chat cerrado.
router.get('/mensajes/avisos', authenticateToken, authorizeRoles('admin', 'supervisor', 'cliente'), async (req, res) => {
  const raw = req.query.after;
  const after = raw === undefined ? null : Number(raw);
  if (after !== null && (!Number.isSafeInteger(after) || after < 0)) return res.status(400).json({ error: 'Cursor inválido' });
  if (req.user.role === 'cliente' && !req.user.empleado_id) return res.status(403).json({ error: 'Cuenta sin empleado vinculado' });
  try {
    const scope = "($1 <> 'cliente' OR t.empleado_id = $2 OR to_jsonb(t)->'creador_snapshot'->>'empleado_id' = $2::int::text)";
    if (after === null) {
      const result = await pool.query(`SELECT COALESCE(MAX(m.id), 0) AS cursor FROM mensajes_tickets m JOIN tickets_mantenimiento t ON t.id = m.ticket_id WHERE ${scope}`, [req.user.role, req.user.empleado_id || null]);
      return res.json({ cursor: Number(result.rows[0].cursor), mensajes: [] });
    }
    const result = await pool.query(`SELECT m.id, m.autor_id, m.autor_rol, m.ticket_id, t.folio FROM mensajes_tickets m JOIN tickets_mantenimiento t ON t.id = m.ticket_id WHERE ${scope} AND m.id > $3 ORDER BY m.id ASC LIMIT 100`, [req.user.role, req.user.empleado_id || null, after]);
    res.json({ cursor: result.rows.length ? Number(result.rows[result.rows.length - 1].id) : after, mensajes: result.rows });
  } catch (err) {
    console.error('Error al consultar avisos de mensajes:', err);
    res.status(500).json({ error: 'No fue posible consultar avisos de mensajes' });
  }
});

async function canAccessMessages(user, ticketId) {
  if (['admin', 'supervisor'].includes(user.role)) {
    const result = await pool.query('SELECT id FROM tickets_mantenimiento WHERE id = $1', [ticketId]);
    return result.rows.length > 0;
  }
  const result = await pool.query(`SELECT t.id FROM tickets_mantenimiento t
    LEFT JOIN usuarios u ON u.id = $2 LEFT JOIN empleados emp ON emp.id = u.empleado_id
    WHERE t.id = $1 AND (($3 = 'cliente' AND (t.empleado_id = $4 OR (to_jsonb(t)->>'creador_id' = $2::int::text AND to_jsonb(t)->'creador_snapshot'->>'empleado_id' = $4::int::text)))
      OR ($3 = 'tecnico' AND (t.tecnico_id = $2 OR (t.estado = 'nuevo' AND ((to_jsonb(t)->>'workflow_version')::int=2 OR (t.base_id IS NOT NULL AND t.base_id = emp.base_id))))))`,
    [ticketId, user.id, user.role, user.empleado_id || null]);
  return result.rows.length > 0;
}

router.get('/:id/mensajes', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico', 'cliente'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0 || !(await canAccessMessages(req.user, id))) return res.status(403).json({ error: 'No tienes acceso a esta conversación' });
    const result = await pool.query('SELECT id, contenido, autor_nombre, autor_rol, created_at FROM mensajes_tickets WHERE ticket_id = $1 ORDER BY id', [id]);
    res.json(result.rows);
  } catch (err) { console.error('Error al consultar mensajes:', err); res.status(500).json({ error: 'No fue posible consultar los mensajes' }); }
});

router.post('/:id/mensajes', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico', 'cliente'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const contenido = typeof req.body?.contenido === 'string' ? req.body.contenido.trim() : '';
    if (!contenido || contenido.length > 4000) return res.status(400).json({ error: 'Escribe un mensaje de hasta 4000 caracteres' });
    if (!Number.isInteger(id) || id <= 0 || !(await canAccessMessages(req.user, id))) return res.status(403).json({ error: 'No tienes acceso a esta conversación' });
    const result = await pool.query('INSERT INTO mensajes_tickets (ticket_id, autor_id, autor_nombre, autor_rol, contenido) VALUES ($1, $2, $3, $4, $5) RETURNING id, contenido, autor_nombre, autor_rol, created_at', [id, req.user.id, req.user.nombre || 'Usuario', req.user.role, contenido]);
    res.status(201).json(result.rows[0]);
  } catch (err) { console.error('Error al enviar mensaje:', err); res.status(500).json({ error: 'No fue posible enviar el mensaje' }); }
});

router.put('/:id/reasignar', authenticateToken, authorizeRoles('admin'), async (req, res) => {
  const ticketId = Number(req.params.id), tecnicoId = Number(req.body?.tecnico_id);
  if (!Number.isInteger(ticketId) || ticketId <= 0 || !Number.isInteger(tecnicoId) || tecnicoId <= 0) return res.status(400).json({ error: 'Selecciona un técnico válido' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ticket = await client.query('SELECT * FROM tickets_mantenimiento WHERE id = $1 FOR UPDATE', [ticketId]);
    if (!ticket.rows.length || !['abierto', 'asignado', 'en_proceso'].includes(ticket.rows[0].estado)) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'El ticket no está disponible para reasignación' }); }
    const technician = await client.query("SELECT u.id, e.nombre FROM usuarios u JOIN empleados e ON e.id = u.empleado_id WHERE u.id = $1 AND e.role = 'tecnico' AND e.estado = 'activo'", [tecnicoId]);
    if (!technician.rows.length) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'El técnico seleccionado no está activo' }); }
    if (Number(ticket.rows[0].tecnico_id) === tecnicoId) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'El técnico ya tiene asignado este ticket' }); }
    const result = await client.query("UPDATE tickets_mantenimiento SET tecnico_id = $1, tecnico_nombre = $2, fecha_asignado = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = $3 RETURNING *", [tecnicoId, technician.rows[0].nombre, ticketId]);
    await client.query('INSERT INTO reasignaciones_tickets (ticket_id, tecnico_anterior_id, tecnico_nuevo_id, autor_id) VALUES ($1, $2, $3, $4)', [ticketId, ticket.rows[0].tecnico_id, tecnicoId, req.user.id]);
    await client.query("INSERT INTO notificaciones_tickets (usuario_id, ticket_id, tipo) VALUES ($1, $2, 'ticket_asignado')", [tecnicoId, ticketId]);
    await client.query('COMMIT');
    res.json({ message: 'Ticket reasignado', ticket: result.rows[0] });
  } catch (err) { await client.query('ROLLBACK'); console.error('Error al reasignar:', err); res.status(500).json({ error: 'No fue posible reasignar el ticket' }); }
  finally { client.release(); }
});

// 7. Obtener detalle de un ticket por ID o Folio
router.get('/:id', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    const { id } = req.params;
    const isNumber = /^\d+$/.test(id) && Number.isSafeInteger(Number(id)) && Number(id) <= 2147483647;

    const query = `
      SELECT 
        t.*,
        e.hostname,
        e.serial,
        e.marca,
        e.modelo,
        e.so as equipo_so,
        e.cpu as equipo_cpu,
        e.ram_capacidad as equipo_ram,
        e.disco_capacidad as equipo_disco,
        e.personal_asignado as equipo_asignado,
        e.area as equipo_area,
        e.empresa as equipo_empresa,
        m.fecha_realizado as mantenimiento_fecha,
        m.trabajo_realizado as mantenimiento_trabajo,
        m.material_utilizado as mantenimiento_materiales
      FROM tickets_mantenimiento t
      LEFT JOIN equipos e ON t.equipo_id = e.id
      LEFT JOIN mantenimientos m ON t.mantenimiento_id = m.id
      WHERE ${isNumber ? 't.id = $1 OR UPPER(t.folio) = UPPER($1::text)' : 'UPPER(t.folio) = UPPER($1)'}
    `;

    const result = await pool.query(query, [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Ticket no encontrado' });
    }
    if (req.user.role === 'tecnico' && !(await canAccessMessages(req.user, result.rows[0].id))) {
      return res.status(403).json({ error: 'No tienes acceso a este ticket' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Error al obtener detalle del ticket:', err);
    res.status(500).json({ error: 'Error al consultar ticket' });
  }
});

// 8. Supervisor aprueba y asigna técnico + fecha/hora
router.put('/:id/aprobar-asignar', authenticateToken, authorizeRoles('admin', 'supervisor'), async (req, res) => {
  try {
    const { id } = req.params;
    const {
      tecnico_id,
      tecnico_nombre,
      prioridad,
      tipo_servicio,
      fecha_programada_atencion
    } = req.body;

    if (!tecnico_id) {
      return res.status(400).json({ error: 'Debes seleccionar un técnico responsable' });
    }

    const finalTecnicoId = parseInt(tecnico_id, 10);
    const uRes = await pool.query(`SELECT e.nombre FROM usuarios u
      JOIN empleados e ON e.id = u.empleado_id
      WHERE u.id = $1 AND e.role = 'tecnico' AND e.estado = 'activo'`, [finalTecnicoId]);
    if (uRes.rows.length === 0) {
      return res.status(400).json({ error: 'El usuario seleccionado no es un técnico activo' });
    }
    const finalTecnicoNombre = uRes.rows[0].nombre;

    const query = `
      UPDATE tickets_mantenimiento
      SET 
        estado = 'asignado',
        supervisor_id = $1,
        supervisor_nombre = $2,
        tecnico_id = $3,
        tecnico_nombre = $4,
        fecha_asignado = CURRENT_TIMESTAMP,
        prioridad = COALESCE($5, prioridad),
        tipo_servicio = COALESCE($6, tipo_servicio),
        fecha_programada_atencion = COALESCE($7, fecha_programada_atencion, CURRENT_TIMESTAMP),
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $8 AND estado = 'nuevo'
      RETURNING *;
    `;

    const values = [
      req.user.id,
      req.user.nombre,
      finalTecnicoId,
      finalTecnicoNombre,
      prioridad,
      tipo_servicio,
      fecha_programada_atencion ? new Date(fecha_programada_atencion) : null,
      parseInt(id, 10)
    ];

    const result = await pool.query(query, values);
    if (result.rows.length === 0) {
      return res.status(409).json({ error: 'El ticket ya no está disponible para asignación' });
    }

    // El técnico recibe el aviso cuando la tarea ya le fue asignada. Avisar a
    // todos al crear el reporte provocaba notificaciones sin una tarea visible
    // en "Mis tareas", porque el ticket seguía en estado abierto.
    await pool.query(
      `INSERT INTO notificaciones_tickets (usuario_id, ticket_id, tipo)
       VALUES ($1, $2, 'ticket_asignado')`,
      [finalTecnicoId, result.rows[0].id]
    );

    notifyTeamsTicketStatus(result.rows[0], {
      event: 'ticket_aceptado',
      message: 'Tu orden ha sido aceptada'
    });
    notifyTicketEmail(result.rows[0], { event: 'ticket_aceptado' });

    res.json({
      message: 'Ticket aprobado y asignado correctamente',
      ticket: result.rows[0]
    });
  } catch (err) {
    console.error('Error al aprobar y asignar ticket:', err);
    res.status(500).json({ error: err.message || 'Error al asignar ticket' });
  }
});

// 9. Supervisor rechaza el ticket
router.put('/:id/rechazar', authenticateToken, authorizeRoles('admin', 'supervisor'), async (req, res) => {
  try {
    const { id } = req.params;
    const { motivo_rechazo } = req.body;

    if (!motivo_rechazo || motivo_rechazo.trim() === '') {
      return res.status(400).json({ error: 'Se requiere indicar el motivo de rechazo' });
    }

    const query = `
      UPDATE tickets_mantenimiento
      SET 
        estado = 'rechazado',
        supervisor_id = $1,
        supervisor_nombre = $2,
        motivo_rechazo = $3,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $4 AND estado = 'nuevo'
      RETURNING *;
    `;

    const result = await pool.query(query, [
      req.user.id,
      req.user.nombre,
      motivo_rechazo.trim(),
      parseInt(id, 10)
    ]);

    if (result.rows.length === 0) {
      return res.status(409).json({ error: 'El ticket ya no está disponible para rechazo' });
    }

    res.json({
      message: 'Ticket rechazado',
      ticket: result.rows[0]
    });
  } catch (err) {
    console.error('Error al rechazar ticket:', err);
    res.status(500).json({ error: 'Error al rechazar ticket' });
  }
});

// 10. Técnico cambia estado a "en_proceso"
router.put('/:id/iniciar', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), requireAssignedTechnician, async (req, res) => {
  try {
    const { id } = req.params;

    const query = `
      UPDATE tickets_mantenimiento
      SET 
        estado = 'en_proceso',
        fecha_inicio_atencion = COALESCE(fecha_inicio_atencion, CURRENT_TIMESTAMP),
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $1 AND estado IN ('abierto', 'asignado')
      RETURNING *;
    `;

    const result = await pool.query(query, [parseInt(id, 10)]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Ticket no encontrado' });
    }

    notifyTeamsTicketStatus(result.rows[0], {
      event: 'ticket_en_proceso',
      message: 'Tu orden ha sido aceptada'
    });
    notifyTicketEmail(result.rows[0], { event: 'ticket_en_proceso' });

    res.json({ message: 'Ticket en proceso de atención', ticket: result.rows[0] });
  } catch (err) {
    console.error('Error al iniciar atención del ticket:', err);
    res.status(500).json({ error: 'Error al actualizar estado' });
  }
});

// Cierre de Helpdesk sin obligar a usar el flujo de mantenimiento/QR. Los
// equipos opcionales siguen pudiendo usar la ruta legacy /resolver.
router.post('/:id/finalizar', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), requireAssignedTechnician, async (req, res) => {
  let diagnostico = '';
  let solucion = '';
  let observaciones = '';
  let client;
  try {
    diagnostico = String(req.body?.diagnostico || '').trim();
    solucion = String(req.body?.solucion || '').trim();
    observaciones = String(req.body?.observaciones || '').trim();
    if (!diagnostico || !solucion) return res.status(400).json({ error: 'Captura el diagnóstico y la solución' });
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query('SELECT e.id FROM empleados e JOIN tickets_mantenimiento t ON t.empleado_id = e.id WHERE t.id = $1 FOR UPDATE OF e', [parseInt(req.params.id, 10)]);
    const result = await client.query(`
      UPDATE tickets_mantenimiento
      SET estado = 'cerrado', calificacion_pendiente = TRUE, diagnostico_tecnico = $1,
          solucion_tecnico = $2,
          fecha_resolucion = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
      WHERE id = $3 AND estado = 'en_proceso'
      RETURNING *
    `, [diagnostico, solucion + (observaciones ? '\n\nObservaciones: ' + observaciones : ''), parseInt(req.params.id, 10)]);
    if (!result.rows.length) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'El ticket debe estar en proceso antes de finalizarlo' }); }
    const ticket = result.rows[0];
    await client.query('COMMIT');
    // El estado ya fue guardado. Un problema de notificaciones no debe impedir
    // finalizar ni dejar al técnico atrapado en el modal.
    void (async () => {
      try {
        const recipient = await pool.query(`SELECT id FROM usuarios WHERE empleado_id = $1 LIMIT 1`, [ticket.empleado_id]);
        if (recipient.rows[0]) {
          await pool.query(`INSERT INTO notificaciones_tickets (usuario_id, ticket_id, tipo) VALUES ($1, $2, 'ticket_resuelto')`, [recipient.rows[0].id, ticket.id]);
        }
        notifyTeamsTicketStatus(ticket, {
          event: 'ticket_resuelto',
          message: 'Tu ticket ha sido cerrado. Califica el servicio para crear otro.',
          recipient: { usuario_id: recipient.rows[0]?.id || null },
          extraTicket: { diagnostico, solucion }
        });
      } catch (notificationErr) { console.warn('Ticket finalizado, pero no se envió la notificación:', notificationErr.message); }
    })();
    res.json({ message: 'Ticket finalizado y enviado al cliente para su confirmación', ticket });
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    console.error('Error al finalizar ticket:', err);
    res.status(500).json({ error: 'No fue posible finalizar el ticket' });
  } finally { client?.release(); }
});

// 11. Técnico resuelve el ticket y registra el mantenimiento SGI
router.post('/:id/resolver', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), requireAssignedTechnician, async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { id } = req.params;
    await client.query('SELECT e.id FROM empleados e JOIN tickets_mantenimiento t ON t.empleado_id = e.id WHERE t.id = $1 FOR UPDATE OF e', [parseInt(id, 10)]);
    const {
      diagnostico_tecnico,
      trabajo_realizado,
      material_utilizado,
      insumos_consumidos, // Array: [{ insumo_id, cantidad }]
      firma_tecnico,
      firma_responsable,
      imagenes_evidencia,
      obs_procesador,
      obs_ram,
      obs_storage,
      obs_cargador
    } = req.body;

    // 1. Obtener ticket existente
    const tckRes = await client.query('SELECT * FROM tickets_mantenimiento WHERE id = $1 FOR UPDATE', [parseInt(id, 10)]);
    if (tckRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Ticket no encontrado' });
    }
    const ticket = tckRes.rows[0];
    if (ticket.estado !== 'en_proceso') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'El ticket debe estar en proceso' });
    }

    // Un ticket sólo puede cerrarse con su reporte de mantenimiento y el
    // equipo intervenido identificado. Esto conserva la trazabilidad SGI.
    if (!ticket.equipo_id) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Vincula el equipo al ticket antes de completar el reporte de mantenimiento' });
    }

    // 2. Crear el registro oficial en 'mantenimientos'.
    let mantenimientoId = null;
    {
      const mantInsert = `
        INSERT INTO mantenimientos (
          equipo_id,
          tipo_mantenimiento,
          estado,
          fecha_programada,
          fecha_realizado,
          empleado_responsable,
          area_responsable,
          tecnico_nombre,
          trabajo_realizado,
          material_utilizado,
          imagenes_evidencia,
          firma_responsable,
          firma_tecnico,
          obs_procesador,
          obs_ram,
          obs_storage,
          obs_cargador,
          codigo_formato
        ) VALUES (
          $1, $2, 'realizado', CURRENT_DATE, CURRENT_TIMESTAMP,
          $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'R2PTI1'
        ) RETURNING id;
      `;

      const mantValues = [
        ticket.equipo_id,
        ticket.tipo_servicio === 'preventivo' ? 'preventivo' : 'correctivo',
        ticket.solicitante_nombre,
        ticket.area_solicitante || 'General',
        req.user.nombre,
        trabajo_realizado || diagnostico_tecnico || 'Mantenimiento correctivo ejecutado',
        material_utilizado || '',
        JSON.stringify(imagenes_evidencia || []),
        firma_responsable || null,
        firma_tecnico || null,
        obs_procesador || '',
        obs_ram || '',
        obs_storage || '',
        obs_cargador || ''
      ];

      const mRes = await client.query(mantInsert, mantValues);
      mantenimientoId = mRes.rows[0].id;

      // Descontar insumos del catálogo si se enviaron
      if (Array.isArray(insumos_consumidos) && insumos_consumidos.length > 0) {
        const centroStockId = await centroPorEquipo(client, ticket.equipo_id);
        await client.query('UPDATE mantenimientos SET centro_stock_id = $1 WHERE id = $2', [centroStockId, mantenimientoId]);
        for (const item of [...insumos_consumidos].sort((a, b) => Number(a.insumo_id) - Number(b.insumo_id))) {
          if (!Number.isInteger(Number(item.insumo_id)) || Number(item.insumo_id) <= 0 || !Number.isFinite(Number(item.cantidad)) || Number(item.cantidad) <= 0) {
            const error = new Error('Insumo o cantidad inválidos'); error.status = 400; throw error;
          }
          {
            await consumir(client, mantenimientoId, Number(item.insumo_id), centroStockId, Number(item.cantidad), req.user.id);
          }
        }
      }
    }

    // 3. Actualizar el ticket a "resuelto"
    const updQuery = `
      UPDATE tickets_mantenimiento
      SET 
        estado = 'cerrado',
        calificacion_pendiente = TRUE,
        diagnostico_tecnico = $1,
        mantenimiento_id = $2,
        fecha_resolucion = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $3
      RETURNING *;
    `;

    const updRes = await client.query(updQuery, [
      diagnostico_tecnico || trabajo_realizado || 'Solución implementada',
      mantenimientoId,
      parseInt(id, 10)
    ]);

    await client.query('COMMIT');
    notifyTeamsTicketStatus(updRes.rows[0], {
      event: 'ticket_resuelto',
      message: 'Tu ticket ha sido cerrado. Califica el servicio para crear otro.'
    });
    res.json({
      message: 'Ticket resuelto y reporte de mantenimiento SGI generado con éxito',
      ticket: updRes.rows[0],
      mantenimiento_id: mantenimientoId
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error al resolver ticket:', err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Error al completar el ticket' });
  } finally {
    client.release();
  }
});

// 12. Cliente califica el servicio y cierra el ticket
router.post('/:id/calificar', publicTicketReadRateLimit, async (req, res) => {
  let client;
  try {
    const { id } = req.params;
    const { calificacion, comentarios_cierre, access_token: accessToken } = req.body;

    if (!accessToken || typeof accessToken !== 'string') {
      return res.status(400).json({ error: 'Se requiere el código privado del ticket' });
    }

    const califNum = parseInt(calificacion, 10);
    if (isNaN(califNum) || califNum < 1 || califNum > 5) {
      return res.status(400).json({ error: 'La calificación debe ser un valor del 1 al 5' });
    }

    const query = `
      UPDATE tickets_mantenimiento
      SET 
        calificacion_servicio = $1,
        comentarios_cierre = $2,
        fecha_calificacion = CURRENT_TIMESTAMP,
        calificacion_pendiente = FALSE,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $3 AND cliente_token_hash = $4 AND estado = 'cerrado' AND calificacion_pendiente
      RETURNING *;
    `;

    client = await pool.connect();
    await client.query('BEGIN');
    const result = await client.query(query, [
      califNum,
      comentarios_cierre ? comentarios_cierre.trim() : null,
      parseInt(id, 10),
      hashClientToken(accessToken)
    ]);

    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Ticket no encontrado' });
    }

    await saveRatedTicketReport(client, result.rows[0].id);
    await client.query('COMMIT');
    notifyTicketEmail(result.rows[0], { event: 'ticket_finalizado' });

    res.json({
      message: '¡Muchas gracias! Tu calificación y comentarios han sido registrados.',
      ticket: result.rows[0]
    });
  } catch (err) {
    if (client) await client.query('ROLLBACK');
    console.error('Error al calificar ticket:', err);
    res.status(500).json({ error: 'Error al registrar calificación' });
  } finally {
    if (client) client.release();
  }
});

// Endpoint de prueba para verificar configuración de correo (Brevo / M365) desde admin
router.post('/test-email', authenticateToken, authorizeRoles('admin'), async (req, res) => {
  try {
    const email = String(req.body?.to || '').trim();
    const nombre = String(req.body?.nombre || 'Usuario de prueba').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Indica un correo destino válido en el campo "to"' });
    }
    const result = await sendTransactionalEmail({
      evento: 'prueba_manual',
      to: { email, name: nombre },
      subject: '[Mesa de Ayuda TI] Correo de prueba — Sistema QR',
      htmlContent: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;border:1px solid #e2e8f0;border-radius:12px">
        <h2 style="margin:0 0 8px;color:#17365d">Prueba de correo exitosa</h2>
        <p style="margin:0 0 12px;color:#334155">Hola <strong>${escapeHtml(nombre)}</strong>,</p>
        <p style="margin:0;color:#334155">Este es un correo de prueba enviado desde <strong>Sistema QR / Mesa de Ayuda TI</strong>.</p>
      </div>`,
      textContent: `Hola ${nombre}, este es un correo de prueba enviado desde Sistema QR / Mesa de Ayuda TI.`
    });
    if (result.error) return res.status(502).json({ error: result.error, result });
    if (result.skipped) return res.status(400).json({ error: result.reason || 'Envío omitido', result });
    res.json({ message: 'Correo de prueba enviado correctamente', result });
  } catch (err) {
    console.error('Error al enviar correo de prueba:', err);
    res.status(500).json({ error: err.message || 'No fue posible enviar el correo de prueba' });
  }
});

// Historial de correos enviados para auditoría y evidencia de KPI
router.get('/:id/emails', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    const ticketId = Number(req.params.id);
    if (!Number.isSafeInteger(ticketId) || ticketId <= 0) return res.status(400).json({ error: 'ID de ticket inválido' });
    if (req.user.role === 'tecnico' && !(await canAccessMessages(req.user, ticketId))) {
      return res.status(403).json({ error: 'No tienes acceso a este ticket' });
    }
    const logs = await getTicketEmailLogs(ticketId);
    res.json(logs);
  } catch (err) {
    console.error('Error al consultar historial de correos del ticket:', err);
    res.status(500).json({ error: 'No fue posible consultar el historial de correos' });
  }
});

module.exports = router;
