const test = require('node:test');
const assert = require('node:assert/strict');
const { classifyEquipmentDomain, validateQrHostname } = require('../src/services/equipment-domain.service');

test('clasifica laptops, miniPC, workstations y servers en equipos_computo', () => {
  assert.deepEqual(
    classifyEquipmentDomain({ tipo_equipo_id: 1, modelo: 'Latitude 7490', uso_recomendado: 'Ofimática' }),
    { dominio: 'computo', subtipo: 'Laptop' }
  );
  assert.deepEqual(
    classifyEquipmentDomain({ tipo_equipo: '', modelo: 'QII-11515 MiniPC', uso_recomendado: '' }),
    { dominio: 'computo', subtipo: 'MiniPC' }
  );
  assert.deepEqual(
    classifyEquipmentDomain({ tipo_equipo_id: 1, modelo: 'Precision 5570', uso_recomendado: 'Diseño' }),
    { dominio: 'computo', subtipo: 'Workstation' }
  );
  assert.deepEqual(
    classifyEquipmentDomain({ tipo_equipo_id: 6, modelo: 'Dell proliant ml110', uso_recomendado: 'Servidor' }),
    { dominio: 'computo', subtipo: 'Server' }
  );
  assert.deepEqual(
    classifyEquipmentDomain({ tipo_equipo_id: 6, modelo: 'DS423+', marca: 'Synology' }),
    { dominio: 'computo', subtipo: 'NAS / Almacenamiento' }
  );
});

test('clasifica impresoras, monitores, redes, vigilancia, celulares y UPS en equipos_miscelaneos', () => {
  assert.deepEqual(
    classifyEquipmentDomain({ tipo_equipo_id: 2, modelo: 'DCP-T520W' }),
    { dominio: 'miscelaneos', subtipo: 'Impresora / Multifuncional' }
  );
  assert.deepEqual(
    classifyEquipmentDomain({ tipo_equipo_id: 3, modelo: 'C24F390FHL' }),
    { dominio: 'miscelaneos', subtipo: 'Monitor / Pantalla' }
  );
  assert.deepEqual(
    classifyEquipmentDomain({ tipo_equipo_id: 4, modelo: 'RAP2260(G)' }),
    { dominio: 'miscelaneos', subtipo: 'Redes y Comunicaciones' }
  );
  assert.deepEqual(
    classifyEquipmentDomain({ tipo_equipo_id: 7, modelo: 'GALAXY S25 ULTRA' }),
    { dominio: 'miscelaneos', subtipo: 'Movilidad / Celular' }
  );
  assert.deepEqual(
    classifyEquipmentDomain({ tipo_equipo_id: 8, modelo: 'OLS1000RT2UA' }),
    { dominio: 'miscelaneos', subtipo: 'Energía / UPS' }
  );
  assert.deepEqual(
    classifyEquipmentDomain({ tipo_equipo_id: 9, modelo: 'DH-IPC-B1E20' }),
    { dominio: 'miscelaneos', subtipo: 'Vigilancia' }
  );
});

test('validateQrHostname permite sólo equipos de cómputo con formato EMP+CIU+INICIALES', () => {
  assert.deepEqual(
    validateQrHostname({ tipo_equipo_id: 1, hostname: ' itzcamacha ' }),
    { valid: true, hostname: 'ITZCAMACHA', reason: '' }
  );
  assert.equal(
    validateQrHostname({ tipo_equipo_id: 1, hostname: 'DESKTOP-ABC123' }).valid,
    false
  );
  assert.equal(
    validateQrHostname({ tipo_equipo_id: 1, hostname: '' }).valid,
    false
  );
  assert.equal(
    validateQrHostname({ tipo_equipo_id: 2, hostname: 'ITZCAMACHA' }).valid,
    false
  );
});
