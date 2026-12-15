import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEquipmentQrPayload } from '../src/utils/qrParser.js';

test('extrae ID de URLs completas con /scan/:id', () => {
  assert.equal(parseEquipmentQrPayload('http://192.168.1.50:5173/scan/42'), '42');
  assert.equal(parseEquipmentQrPayload('https://soporte.itz.mx/scan/105/'), '105');
  assert.equal(parseEquipmentQrPayload('https://soporte.itz.mx/SCAN/7?ref=label#top'), '7');
});

test('extrae ID de rutas relativas y formato numérico directo', () => {
  assert.equal(parseEquipmentQrPayload('/scan/123'), '123');
  assert.equal(parseEquipmentQrPayload('scan/123/'), '123');
  assert.equal(parseEquipmentQrPayload('  123  '), '123');
  assert.equal(parseEquipmentQrPayload('#99'), '99');
});

test('rechaza payloads inválidos o sin ID de equipo', () => {
  assert.equal(parseEquipmentQrPayload(''), null);
  assert.equal(parseEquipmentQrPayload('   '), null);
  assert.equal(parseEquipmentQrPayload(null), null);
  assert.equal(parseEquipmentQrPayload('0'), null);
  assert.equal(parseEquipmentQrPayload('/scan/0'), null);
  assert.equal(parseEquipmentQrPayload('https://google.com/search?q=123'), null);
  assert.equal(parseEquipmentQrPayload('/scan/abc'), null);
  assert.equal(parseEquipmentQrPayload('texto cualquiera'), null);
});
test('conserva etiquetas por hostname y acepta el identificador estable',()=>{
  assert.equal(parseEquipmentQrPayload('https://soporte.invalid/scan/ITZCAMACHA'),'ITZCAMACHA');
  assert.equal(parseEquipmentQrPayload('ITZCAMACHA'),'ITZCAMACHA');
  assert.equal(parseEquipmentQrPayload('EQ:42'),'42');
  assert.equal(parseEquipmentQrPayload('javascript://host/scan/42'),null);
  assert.equal(parseEquipmentQrPayload('9007199254740993'),null);
});
