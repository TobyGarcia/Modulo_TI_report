import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import motives, { findTicketMotive, motiveValue } from '../src/utils/ticketMotives.js';

test('el formulario expone los motivos del formato y sus posiciones', () => {
  assert.equal(motives.length, 6);
  assert.equal(motives.filter(group => group.position === 'top').length, 3);
  assert.equal(motives.filter(group => group.position === 'bottom').length, 3);
  assert.deepEqual(findTicketMotive('instalar_programas', 'otros'), { id: 'otros', label: 'Otros', requiresDetail: true });
  assert.equal(motiveValue('correo_institucional', 'alta'), 'correo_institucional:alta');
});

test('el formulario no solicita departamento afectado y deja observaciones opcionales', () => {
  const source = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/components/HelpdeskBoard.jsx'), 'utf8');
  assert.doesNotMatch(source, /Departamento afectado/);
  assert.match(source, /Agregar observaciones/);
  assert.match(source, /prioridad:'baja'/);
  assert.match(source, /Calificación del cliente \(opcional, si está presente\)/);
  assert.match(source, /Muy insatisfecho/);
  assert.match(source, /Encuesta de satisfacción opcional/);
  assert.doesNotMatch(source, /<select className=\{field\} value=\{rating\}/);
  assert.doesNotMatch(source, /Motivo obligatorio/);
  assert.doesNotMatch(source, /ID de mantenimiento completado/);
  assert.match(source, /No requiere equipo físico/);
  assert.match(source, /Calificación registrada/);
  assert.match(source, /Ya no puede modificarse/);
});
