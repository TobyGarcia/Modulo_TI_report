const { test } = require('node:test');
const assert = require('node:assert/strict');
const { printableTicket, closingRating } = require('../src/services/ticket-workflow.service');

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
  assert.equal(result.solucion_tecnico, 'Se ajustó la configuración.');
  assert.equal(result.observaciones_tecnico, 'Se verificó la navegación.');
  assert.equal(result.observaciones_solicitante, 'Ocurre solo fuera de la oficina.');
});

test('la calificación capturada durante el cierre es opcional y se valida de 1 a 5', () => {
  assert.equal(closingRating(undefined), null);
  assert.equal(closingRating(''), null);
  assert.equal(closingRating('5'), 5);
  assert.equal(closingRating(1), 1);
  assert.throws(() => closingRating('0'), /Calificación inválida/);
  assert.throws(() => closingRating('6'), /Calificación inválida/);
  assert.throws(() => closingRating('cinco'), /Calificación inválida/);
});
