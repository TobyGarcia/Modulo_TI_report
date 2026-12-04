const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createTicketReportPdf } = require('../src/utils/ticketReportPdf');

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
