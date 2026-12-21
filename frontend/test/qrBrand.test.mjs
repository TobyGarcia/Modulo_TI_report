import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_QR_BRAND,
  QR_BRAND_KEYS,
  QR_BRAND_STYLES,
  resolveQrBrandKey,
  getQrGradientId,
  getQrForegroundFill,
} from '../src/utils/qrBrand.js';

test('resuelve acrónimos exactos sin importar espacios ni minúsculas', () => {
  for (const key of QR_BRAND_KEYS) {
    assert.equal(resolveQrBrandKey({ empresa: `  ${key.toLowerCase()}  ` }), key);
  }
});

test('resuelve nombres completos con espacios y caracteres especiales (evita QR negro sin degradado)', () => {
  assert.equal(resolveQrBrandKey({ empresa: 'MCCLICK OILFIELD SERVICES' }), 'MOS');
  assert.equal(resolveQrBrandKey({ empresa: 'MacClick Oilfield Services S.A.' }), 'MOS');
  assert.equal(resolveQrBrandKey({ empresa: 'ITZAMNA OIL & GAS' }), 'ITZ');
  assert.equal(resolveQrBrandKey({ empresa: 'ITZ OIL & GAS' }), 'ITZ');
  assert.equal(resolveQrBrandKey({ empresa: 'Balam Inspecciones · a company by ITZAMNA' }), 'BLM');
  assert.equal(resolveQrBrandKey({ empresa: 'Aspromex S.A. de C.V.' }), 'ASP');
  assert.equal(resolveQrBrandKey({ empresa: 'Aquario Servicios Marinos' }), 'AQR');
  assert.equal(resolveQrBrandKey({ empresa: 'Agrokool México' }), 'AGR');
});

test('resuelve nombres de una sola palabra y valores desconocidos sin generar IDs de gradiente inexistentes (evita QR invisible)', () => {
  assert.equal(resolveQrBrandKey({ empresa: 'ITZAMNA', hostname: 'ITZCAMVIGILANCIA' }), 'ITZ');
  assert.equal(resolveQrBrandKey({ empresa: 'AGROKOOL' }), 'AGR');
  assert.equal(resolveQrBrandKey({ empresa: 'MCCLICK' }), 'MOS');
  assert.equal(resolveQrBrandKey({ empresa: 'ASPROMEX' }), 'ASP');
  assert.equal(resolveQrBrandKey({ empresa: 'BALAM' }), 'BLM');
  assert.equal(resolveQrBrandKey({ empresa: 'AQUARIO' }), 'AQR');
  assert.equal(resolveQrBrandKey({ empresa: 'COMODATO', hostname: '1019222405080110' }), DEFAULT_QR_BRAND);
  assert.equal(resolveQrBrandKey({ empresa: 'N/A', hostname: 'RESGUARDO_TI' }), DEFAULT_QR_BRAND);
  assert.equal(resolveQrBrandKey({ empresa: '', hostname: '' }), DEFAULT_QR_BRAND);
});

test('usa empresa del empleado o prefijo de hostname solo cuando empresa del equipo no coincide', () => {
  assert.equal(
    resolveQrBrandKey({ empresa: '', empleado_empresa: 'AGROKOOL', hostname: 'LAPTOP-01' }),
    'AGR',
  );
  assert.equal(
    resolveQrBrandKey({ empresa: 'N/A', hostname: 'ASPCAMFAHG' }),
    'ASP',
  );
  assert.equal(
    resolveQrBrandKey({ empresa: 'RESGUARDO', hostname: 'STARLINK-ITZ-01' }),
    'ITZ',
  );
  // Si empresa del equipo sí es explícita, siempre tiene prioridad sobre el hostname
  assert.equal(
    resolveQrBrandKey({ empresa: 'MCCLICK OILFIELD SERVICES', hostname: 'ITZCAM01' }),
    'MOS',
  );
});

test('siempre genera gradient IDs y fill SVG válidos con color de respaldo', () => {
  for (const key of QR_BRAND_KEYS) {
    assert.ok(QR_BRAND_STYLES[key], `Falta estilo para ${key}`);
    const gradId = getQrGradientId(key);
    assert.match(gradId, /^qr-grad-(ITZ|AQR|BLM|ASP|MOS|AGR)$/);
    const fill = getQrForegroundFill(key);
    assert.equal(fill, `url(#${gradId}) ${QR_BRAND_STYLES[key].primary}`);
  }

  // Incluso con una clave inválida nunca produce espacios ni ID inexistente
  assert.equal(getQrGradientId('MCCLICK OILFIELD SERVICES'), 'qr-grad-ITZ');
  assert.equal(getQrForegroundFill('EMPRESA_DESCONOCIDA'), 'url(#qr-grad-ITZ) #000000');
});
