const test = require('node:test');
const assert = require('node:assert/strict');
const { buildSharePointArchivePath, archivePdfToSharePoint } = require('../src/services/sharepoint-archive.service');

test('buildSharePointArchivePath construye ruta granular por categoria/anio/mes/semana ISO', () => {
  const path = buildSharePointArchivePath({
    category: '01_Tickets_Mesa_Ayuda',
    date: new Date('2026-12-18T18:00:00Z'),
    filename: 'TCK-20261218-00000001.pdf',
    rootFolder: 'Dev Proyectos/sistmaQR_Inventario'
  });
  assert.equal(
    path,
    'Dev Proyectos/sistmaQR_Inventario/01_Tickets_Mesa_Ayuda/2026/12_Diciembre/S51_2026-12-14_al_2026-12-20/TCK-20261218-00000001.pdf'
  );
});

test('archivePdfToSharePoint omite subida cuando SHAREPOINT_ENABLED es false', async () => {
  const prev = process.env.SHAREPOINT_ENABLED;
  process.env.SHAREPOINT_ENABLED = 'false';
  try {
    const res = await archivePdfToSharePoint({
      category: '01_Tickets_Mesa_Ayuda',
      filename: 'test.pdf',
      pdfBuffer: Buffer.from('%PDF-1.4')
    });
    assert.deepEqual(res, { skipped: true, reason: 'disabled' });
  } finally {
    if (prev === undefined) delete process.env.SHAREPOINT_ENABLED;
    else process.env.SHAREPOINT_ENABLED = prev;
  }
});
