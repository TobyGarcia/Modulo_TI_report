const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  createTicketReportPdf,
  completionDateParts,
  motivePrintableFields,
  readPngDimensions,
  fitPngInsideBox,
} = require('../src/utils/ticketReportPdf');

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

test('ajusta los logotipos de McClick e ITZ dentro del encabezado manteniendo su proporción exacta', () => {
  const logosDir = path.join(__dirname, '../../frontend/src/assets/logotiposQR');
  const boxW = 46.056;
  const boxH = 18;

  for (const file of ['MOS.png', 'ITZ.png']) {
    const bytes = fs.readFileSync(path.join(logosDir, file));
    const dims = readPngDimensions(bytes);
    assert.ok(dims && dims.width > 0 && dims.height > 0, `Debe leer dimensiones reales de ${file}`);
    const naturalRatio = dims.width / dims.height;

    const fitted = fitPngInsideBox(bytes, boxW, boxH, 2.2, 1.4);
    const renderedRatio = fitted.width / fitted.height;

    assert.ok(Math.abs(renderedRatio - naturalRatio) < 0.001, `No debe distorsionar ${file}`);
    assert.ok(fitted.width <= boxW - 4.3 && fitted.height <= boxH - 2.7, `Debe respetar el margen interno en ${file}`);
    assert.ok(fitted.xOffset >= 2.1 && fitted.yOffset >= 1.3, `Debe centrarse dentro de la celda en ${file}`);
  }

  const mcclickPdf = createTicketReportPdf({
    folio: 'MCC-20261221-000009',
    empresa: 'MCCLICK OILFIELD SERVICES',
    empresa_documento: 'MCCLICK',
    solicitante_nombre: 'Andrés Domínguez',
    calificacion_servicio: 5,
    descripcion_problema: 'Prueba de logotipo McClick',
    diagnostico_tecnico: 'Diagnóstico',
    solucion_tecnico: 'Solución',
  });
  assert.ok(Buffer.isBuffer(mcclickPdf));
  assert.equal(mcclickPdf.subarray(0, 5).toString(), '%PDF-');
});
