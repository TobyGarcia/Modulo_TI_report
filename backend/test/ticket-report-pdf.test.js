const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createTicketReportPdf, completionDateParts } = require('../src/utils/ticketReportPdf');

test('usa la fecha de finalización en la zona de México sin inventar fechas faltantes', () => {
  assert.deepEqual(completionDateParts('2026-12-05T04:30:00Z'), { day: '04', month: '12', year: '2026' });
  assert.deepEqual(completionDateParts(null), { day: '', month: '', year: '' });
  assert.deepEqual(completionDateParts('fecha inválida'), { day: '', month: '', year: '' });
});

test('genera un PDF persistible al recibir una calificación y campos extensos', () => {
  const pdf = createTicketReportPdf({
    folio: 'TCK-123', solicitante_nombre: 'María Pérez', calificacion_servicio: 4,
    descripcion_problema: 'Detalle de incidencia. '.repeat(500),
    diagnostico_tecnico: 'Diagnóstico', solucion_tecnico: 'Solución',
  });
  assert.ok(Buffer.isBuffer(pdf));
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdf.length > 1000);
});

test('rechaza generar el reporte antes de recibir una calificación válida', () => {
  for (const calificacion_servicio of [undefined, null, 0, 6, 3.5]) {
    assert.throws(() => createTicketReportPdf({ calificacion_servicio }), /calificación/);
  }
});
