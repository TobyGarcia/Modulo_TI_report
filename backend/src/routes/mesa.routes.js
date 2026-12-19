const express = require('express');
const pool = require('../config/db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');
const { createRateLimiter } = require('../middleware/security.middleware');
const directory = require('../services/entra-directory.service');
const flow = require('../services/ticket-workflow.service');
const { sendTransactionalEmail } = require('../services/email.service');
const router = express.Router();
router.use(authenticateToken, authorizeRoles('cliente','tecnico','supervisor','admin'));
const staff = authorizeRoles('admin','supervisor','tecnico');
const escapeMailHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function notifyTicketEmail(ticket, event, pdf = null) {
  if (!ticket?.solicitante_email) return;
  const labels = {
    ticket_recibido: ['Solicitud recibida', 'Recibimos tu solicitud y quedó registrada para revisión.'],
    ticket_asignado: ['Ticket asignado', 'Tu solicitud fue asignada al equipo de TI para su atención.'],
    ticket_en_proceso: ['Ticket en proceso', 'El técnico ya inició la atención de tu solicitud.'],
    ticket_finalizado: ['Ticket finalizado', pdf ? 'Tu ticket fue finalizado. Adjuntamos el reporte oficial.' : 'Tu ticket fue finalizado. Puedes consultar el reporte en la mesa de ayuda.']
  };
  const [title, message] = labels[event] || labels.ticket_recibido;
  const folio = String(ticket.folio || `#${ticket.id}`);
  void sendTransactionalEmail({
    ticketId: ticket.id, evento: event,
    to: { email: ticket.solicitante_email, name: ticket.solicitante_nombre || 'Usuario' },
    subject: `[Mesa de Ayuda TI] ${title} — ${folio}`,
    htmlContent: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto"><h2>${escapeMailHtml(title)}</h2><p>Hola ${escapeMailHtml(ticket.solicitante_nombre || 'Usuario')},</p><p>${escapeMailHtml(message)}</p><p><strong>Folio:</strong> ${escapeMailHtml(folio)}</p><p><strong>Motivo:</strong> ${escapeMailHtml(ticket.motivo_opcion || ticket.titulo || 'Soporte técnico')}</p></div>`,
    textContent: `Hola ${ticket.solicitante_nombre || 'Usuario'}, ${message} Folio: ${folio}.`,
    attachments: pdf ? [{ name: `Reporte-${folio}.pdf`, contentType: 'application/pdf', contentBase64: pdf.toString('base64') }] : []
  }).catch(error => console.warn(`Correo ${event} no enviado:`, error.message));
}
const wrap = fn => async (req, res) => {
  try { await fn(req, res); }
  catch (error) {
    if (!error.status) console.error('Mesa de tickets:', error.code || error.name);
    res.status(error.status || 500).json({ error: error.status ? error.message : 'No fue posible completar la operación.',
      confirmationRequired: error.confirmationRequired || undefined, equipment: error.equipment });
  }
};
router.get('/perfil', wrap(async (req,res) => {
  if(req.user.auth_provider==='entra' && req.user.object_id)return res.json(await directory.directoryPerson(req.user.object_id));
  const { rows } = await pool.query(`SELECT e.nombre,e.email,e.area,e.puesto,e.empresa,i.tenant_id,i.object_id
    FROM empleados e LEFT JOIN entra_identidades i ON i.empleado_id=e.id WHERE e.id=$1`, [req.user.empleado_id]);
  res.json(rows[0]);
}));
router.get('/departamentos', wrap(async (_req,res) => res.json((await pool.query('SELECT id,nombre FROM catalogos_areas ORDER BY nombre')).rows)));
router.get('/personas', createRateLimiter({ windowMs: 60000, max: 60, keyGenerator:req=>String(req.user.id), message: 'Espera un momento antes de buscar nuevamente.' }),
  wrap(async (req,res) => {
    if(req.user.role==='cliente'&&req.user.auth_provider!=='entra')throw directory.fail(403,'Ingresa con Microsoft para consultar el directorio.');
    res.json(await directory.searchPeopleDirectory(req.query.q));
  }));
router.get('/responsables', staff, wrap(async (_req,res) => res.json((await pool.query(`SELECT u.id,e.nombre,e.role FROM usuarios u
  JOIN empleados e ON e.id=u.empleado_id WHERE e.estado='activo' AND e.role IN ('admin','supervisor','tecnico') ORDER BY e.nombre`)).rows)));
router.get('/resumen', staff, wrap(async (req,res)=>res.json(await flow.summary(req.user))));
router.get('/tickets', wrap(async (req,res) => res.json(await flow.listTickets(req.user,pool,{before:req.query.before??null,query:req.query.q||'',state:req.query.estado||'todos',assignedOnly:req.query.mios==='true'}))));
router.post('/tickets', createRateLimiter({ windowMs: 60000, max: 30, keyGenerator:req=>String(req.user.id), message: 'Demasiados envíos. Espera un momento.' }), wrap(async (req,res) => {
  const result = await flow.createTicket(req.user, req.body, req.headers['idempotency-key']);
  if (!result.repetido) notifyTicketEmail(result.ticket, 'ticket_recibido');
  res.status(result.repetido ? 200 : 201).json(result);
}));
router.get('/tickets/:id', wrap(async (req,res) => res.json(await flow.detail(req.user, req.params.id))));
router.post('/tickets/:id/asignar', staff, wrap(async (req,res) => { const ticket = await flow.assign(req.user,req.params.id,req.body.responsable_id,req.body.motivo); notifyTicketEmail(ticket, 'ticket_asignado'); res.json(ticket); }));
router.post('/tickets/:id/iniciar', staff, wrap(async (req,res) => { const ticket = await flow.startAttention(req.user,req.params.id); notifyTicketEmail(ticket, 'ticket_en_proceso'); res.json(ticket); }));
router.post('/tickets/:id/equipo', staff, wrap(async (req,res) => res.json(await flow.associate(req.user,req.params.id,req.body))));
router.post('/tickets/:id/cerrar', staff, wrap(async (req,res) => { const result = await flow.closeTicket(req.user,req.params.id,req.body); if (!result.repetido) { let pdf = null; if (result.documento_estado === 'listo') { try { pdf = await flow.buildDocument(result.ticket.id); } catch (error) { console.warn('No se pudo adjuntar el PDF:', error.message); } } notifyTicketEmail(result.ticket, 'ticket_finalizado', pdf); } res.json(result); }));
router.post('/tickets/:id/calificar', wrap(async (req,res) => res.json(await flow.rate(req.user,req.params.id,req.body.calificacion,req.body.comentarios))));
router.get('/tickets/:id/pdf', wrap(async (req,res) => {
  const ticket = await flow.load(pool,req.params.id);
  if (!flow.canRead(req.user,ticket)) throw directory.fail(404,'Ticket no encontrado.');
  if (ticket.estado !== 'cerrado') throw directory.fail(409,'El reporte está disponible al cerrar el ticket.');
  const pdf = await flow.buildDocument(ticket.id);
  res.set({ 'Content-Type':'application/pdf', 'Content-Disposition':`attachment; filename="${ticket.folio.replace(/[^A-Za-z0-9_-]/g,'')}.pdf"`,
    'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff' }).send(pdf);
}));
module.exports = router;
module.exports.notifyTicketEmail = notifyTicketEmail;
