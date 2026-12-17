const { test } = require('node:test');
const assert = require('node:assert/strict');
const { printableTicket } = require('../src/services/ticket-workflow.service');

test('el PDF conserva únicamente la descripción escrita por el usuario', () => {
  const result = printableTicket({
    workflow_version: 2,
    titulo: 'Motivo interno',
    descripcion_problema: 'Texto escrito por la persona solicitante.',
    motivo_grupo: 'Soporte Técnico',
    motivo_opcion: 'Internet',
    observaciones_solicitante: 'Ocurre solo fuera de la oficina.',
    solucion_tecnico: 'Se ajustó la configuración.',
    observaciones_tecnico: 'Se verificó la navegación.',
  });
  assert.equal(result.descripcion_problema, 'Texto escrito por la persona solicitante.');
  assert.doesNotMatch(result.descripcion_problema, /Motivo interno|Ocurre solo/);
  assert.match(result.solucion_tecnico, /Se verificó la navegación/);
  assert.equal(result.observaciones_solicitante, 'Ocurre solo fuera de la oficina.');
});
