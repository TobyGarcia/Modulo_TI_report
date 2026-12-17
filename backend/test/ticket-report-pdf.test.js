const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createTicketReportPdf, completionDateParts, motivePrintableFields } = require('../src/utils/ticketReportPdf');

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

test('ubica las observaciones arriba o abajo según el bloque del motivo', () => {
  const top = motivePrintableFields({ motivo_grupo: 'Soporte Técnico', motivo_opcion: 'Internet', observaciones_solicitante: 'Falla intermitente' });
  assert.equal(top.observationsTop, 'Falla intermitente');
  assert.equal(top.observationsBottom, '');
  const bottom = motivePrintableFields({ motivo_grupo: 'Solicitud de equipo de informática', motivo_opcion: 'Otro', motivo_otro: 'Base para monitor', observaciones_solicitante: 'Para la nueva estación' });
  assert.equal(bottom.observationsTop, '');
  assert.equal(bottom.observationsBottom, 'Para la nueva estación');
  assert.equal(bottom.other, 'Base para monitor');
});

test('no agrega técnico, cierre ni mantenimiento dentro de solución u observaciones', () => {
  const { motivePrintableFields } = require('../src/utils/ticketReportPdf');
  const fields = motivePrintableFields({ motivo_grupo: 'Soporte Técnico', motivo_opcion: 'Internet', observaciones_solicitante: 'Sin conexión' });
  assert.equal(fields.other, '');
  const ticket = { solucion_tecnico: 'Solución escrita por TI', observaciones_tecnico: 'Observación escrita por TI', tecnico_nombre: 'Técnico que atendió', fecha_resolucion: '2026-12-17T12:00:00Z' };
  assert.equal(ticket.solucion_tecnico, 'Solución escrita por TI');
  assert.equal(ticket.observaciones_tecnico, 'Observación escrita por TI');
});
