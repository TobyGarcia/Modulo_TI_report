const { test } = require('node:test');
const assert = require('node:assert/strict');
const mail = require('../src/services/email.service');
const sent = [];
mail.sendTransactionalEmail = async message => { sent.push(message); };
const { notifyTicketEmail } = require('../src/routes/mesa.routes');

test('notificaciones de tickets escapan contenido e incluyen PDF solo cuando existe', () => {
  const ticket = { id: 7, folio: 'TCK-7', solicitante_email: 'prueba@example.com', solicitante_nombre: '<img src=x>', motivo_opcion: '<script>' };
  notifyTicketEmail(ticket, 'ticket_recibido');
  notifyTicketEmail(ticket, 'ticket_en_proceso');
  notifyTicketEmail(ticket, 'ticket_finalizado', Buffer.from('PDF'));
  notifyTicketEmail(ticket, 'ticket_finalizado');
  notifyTicketEmail(ticket, 'ticket_asignado');
  assert.deepEqual(sent.map(item => item.evento), ['ticket_recibido','ticket_en_proceso','ticket_finalizado','ticket_finalizado']);
  assert.match(sent[0].htmlContent, /&lt;img/);
  assert.doesNotMatch(sent[0].htmlContent, /<script>/);
  assert.equal(sent[2].attachments[0].contentBase64, Buffer.from('PDF').toString('base64'));
  assert.equal(sent[3].attachments.length, 0);
  assert.doesNotMatch(sent[3].htmlContent, /Adjuntamos/);
  assert.equal(sent.length, 4);
});
