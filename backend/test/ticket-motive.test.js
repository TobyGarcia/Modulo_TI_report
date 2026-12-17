const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateTicketMotive, catalogForPdf } = require('../src/utils/ticketMotives');

const text = (value, name, min = 1, max = 12000) => {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) throw new Error(`${name}: inválido`);
  return value.trim();
};

test('catálogo de motivos conserva las seis áreas del formato R4PTI1', () => {
  assert.deepEqual(catalogForPdf().map(group => group.label), [
    'Soporte Técnico', 'Revisión y Mantenimiento', 'Instalar / reinstalar programas',
    'Copia de seguridad', 'Solicitud de equipo de informática', 'Correo institucional',
  ]);
  assert.equal(catalogForPdf().filter(group => group.position === 'top').length, 3);
  assert.equal(catalogForPdf().filter(group => group.position === 'bottom').length, 3);
});

test('valida un motivo superior y conserva observaciones separadas de la descripción', () => {
  const result = validateTicketMotive({ motivo_grupo: 'soporte_tecnico', motivo_opcion: 'internet', observaciones: 'Solo falla fuera de la oficina' }, text);
  assert.equal(result.group, 'Soporte Técnico');
  assert.equal(result.option, 'Internet');
  assert.equal(result.position, 'top');
  assert.equal(result.observations, 'Solo falla fuera de la oficina');
  assert.equal(result.other, '');
});

test('obliga a detallar Otros y conserva la posición inferior', () => {
  const result = validateTicketMotive({ motivo_grupo: 'solicitud_equipo', motivo_opcion: 'otro', motivo_otro: 'Base para monitor', observaciones: 'Para la nueva estación' }, text);
  assert.equal(result.position, 'bottom');
  assert.equal(result.requiresDetail, true);
  assert.equal(result.other, 'Base para monitor');
  assert.throws(() => validateTicketMotive({ motivo_grupo: 'solicitud_equipo', motivo_opcion: 'otro' }, text), /Otros/);
});

test('acepta tickets históricos que todavía envían título', () => {
  const result = validateTicketMotive({ titulo: 'Incidente histórico' }, text);
  assert.equal(result.structured, false);
  assert.equal(result.title, 'Incidente histórico');
});
