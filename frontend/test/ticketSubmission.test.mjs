import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTicketSubmission } from '../src/utils/ticketSubmission.js';

const baseForm = { para: 'other', descripcion: 'No funciona la impresora', beneficiario_oid: '', beneficiario_empleado_id: '' };

test('envía a la persona de Entra seleccionada por su object ID', () => {
  const payload = buildTicketSubmission(baseForm, { object_id: 'c0c4d842-e70a-4a0b-94a7-9e390a2a7e56', empleado_id: 42 });
  assert.equal(payload.beneficiario_oid, 'c0c4d842-e70a-4a0b-94a7-9e390a2a7e56');
  assert.equal(payload.beneficiario_empleado_id, '');
});

test('envía a la persona seleccionada del directorio local por empleado ID', () => {
  const payload = buildTicketSubmission(baseForm, { empleado_id: 42 });
  assert.equal(payload.beneficiario_oid, '');
  assert.equal(payload.beneficiario_empleado_id, '42');
});

test('rechaza el envío para otra persona si no hay una selección vigente', () => {
  assert.throws(() => buildTicketSubmission(baseForm, null), /Selecciona una persona del directorio/);
});

test('limpia destinatarios antiguos al crear una solicitud para sí mismo', () => {
  const payload = buildTicketSubmission({ ...baseForm, para: 'self', beneficiario_oid: 'antiguo', beneficiario_empleado_id: '42' }, null);
  assert.equal(payload.beneficiario_oid, '');
  assert.equal(payload.beneficiario_empleado_id, '');
});
