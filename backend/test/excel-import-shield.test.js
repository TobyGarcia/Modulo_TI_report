const test = require('node:test');
const assert = require('node:assert/strict');
const xlsx = require('xlsx');
const {
  parseExcelBuffer,
  analyzeImportDuplicates,
  normalizeSerialKey,
  normalizeMacKey
} = require('../src/services/excel.service');

test('normaliza seriales placeholder como vacío y conserva seriales reales en mayúsculas', () => {
  assert.equal(normalizeSerialKey('  5cg41120ps '), '5CG41120PS');
  assert.equal(normalizeSerialKey('N/A'), '');
  assert.equal(normalizeSerialKey('S/N'), '');
  assert.equal(normalizeSerialKey('---'), '');
  assert.equal(normalizeSerialKey('XXXXXXX'), '');
  assert.equal(normalizeMacKey('1c:ce:51:9c:83:7f'), '1CCE519C837F');
});

test('escudo anti-duplicados bloquea duplicados en archivo y en BD (serial, MAC y hostname)', () => {
  const existing = [
    { id: 10, serial: '5CG41120PS', hostname: 'ITZVSAEFP', mac_wifi: '1C-CE-51-9C-83-7F' },
    { id: 11, serial: null, hostname: 'AP-SALA-JUNTAS', mac_wifi: 'E0:5D:54:2F:66:08' },
    { id: 12, serial: null, hostname: 'MIKROTIK-PERU', mac_wifi: '' }
  ];

  const incoming = [
    // 1. Duplicado contra BD por serial (minúsculas y espacios)
    { serial: ' 5cg41120ps ', hostname: 'ITZVSAEFP', marca: 'HP' },
    // 2. Nuevo válido
    { serial: 'ABC1234', hostname: 'ITZVSA01', marca: 'Dell Inc.' },
    // 3. Duplicado intra-archivo por serial
    { serial: 'abc1234', hostname: 'ITZVSA01', marca: 'Dell Inc.' },
    // 4. Duplicado contra BD por MAC (sin serial)
    { serial: 'S/N', hostname: 'OTRO-AP', mac_wifi: 'E0-5D-54-2F-66-08', marca: 'Ruijie' },
    // 5. Duplicado contra BD por hostname (sin serial ni MAC)
    { serial: 'NA', hostname: 'mikrotik-peru', mac_wifi: '', marca: 'MikroTik' },
    // 6. Nuevo sin serial con hostname genérico: no debe bloquearse ni chocar con otro genérico
    { serial: '', hostname: 'RESGUARDO IT', mac_wifi: '', marca: 'HP' },
    { serial: '', hostname: 'RESGUARDO IT', mac_wifi: '', marca: 'Dell Inc.' },
    // 7. Fila inválida sin serial ni hostname
    { serial: '', hostname: '', marca: 'Dell Inc.' }
  ];

  const { accepted, duplicates, skippedInvalid } = analyzeImportDuplicates(incoming, existing);

  assert.equal(accepted.length, 3);
  assert.equal(accepted[0].record.serial, 'ABC1234');
  assert.equal(accepted[1].record.serial, null);
  assert.equal(accepted[2].record.serial, null);

  assert.equal(duplicates.length, 4);
  assert.equal(duplicates[0].origen, 'bd');
  assert.equal(duplicates[0].matchedId, 10);
  assert.equal(duplicates[1].origen, 'archivo');
  assert.equal(duplicates[2].origen, 'bd');
  assert.equal(duplicates[2].matchedId, 11);
  assert.equal(duplicates[3].origen, 'bd');
  assert.equal(duplicates[3].matchedId, 12);

  assert.equal(skippedInvalid.length, 1);
});

test('parseExcelBuffer lee XLSX con columnas tipo_equipo y estado', () => {
  const wb = xlsx.utils.book_new();
  const ws = xlsx.utils.aoa_to_sheet([
    ['Item', 'tipo_equipo', 'estado', 'Personal Asignado', 'Empresa', 'Base / Ciudad', 'hostname', 'Marca', 'Modelo', 'Número de serie'],
    ['1', 'Equipo de Cómputo', 'Asignado', 'Juan Perez', 'ITZ', 'YL', 'ITZVSATEST', 'Dell Inc.', 'Latitude 5410', 'TEST999']
  ]);
  xlsx.utils.book_append_sheet(wb, ws, 'Equipos');
  const buf = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' });

  const parsed = parseExcelBuffer(buf);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].tipo_equipo, 'Equipo de Cómputo');
  assert.equal(parsed[0].estado, 'Asignado');
  assert.equal(parsed[0].serial, 'TEST999');
});
