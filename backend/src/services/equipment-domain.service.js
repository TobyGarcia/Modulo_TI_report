/**
 * Clasifica cada equipo en uno de dos dominios aislados:
 * - 'computo'     -> tabla `equipos_computo` (laptops, miniPC, workstation, desktop, server, NAS)
 * - 'miscelaneos' -> tabla `equipos_miscelaneos` (impresoras, monitores, redes, vigilancia, celulares, UPS, periféricos, etc.)
 */
function classifyEquipmentDomain(equipo = {}) {
  const tipoId = Number(equipo.tipo_equipo_id || 0);
  const tipoNombre = String(equipo.tipo_equipo || equipo.tipo_equipo_nombre || '').toLowerCase();
  const modelo = String(equipo.modelo || '').toLowerCase();
  const uso = String(equipo.uso_recomendado || '').toLowerCase();
  const texto = `${tipoNombre} ${modelo} ${uso}`;

  const isExplicitMisc =
    [2, 3, 4, 5, 7, 8, 9].includes(tipoId) ||
    /impresora|multifuncional|monitor|pantalla|c[aá]mara|nvr|dvr|switch|router|access\s*point|\bap\b|mikrotik|starlink|modem|tel[eé]fono|radio|celular|smartphone|tablet|ups|no\s*break|regulador|mouse|teclado|rack|reloj/i.test(
      tipoNombre
    );

  const isComputo =
    !isExplicitMisc &&
    (tipoId === 1 ||
      tipoId === 6 ||
      /c[oó]mputo|laptop|notebook|mini\s*pc|minipc|workstation|server|servidor|nas|desktop|all.?in.?one|render/i.test(
        texto
      ) ||
      /latitude|inspiron|inspirion|vostro|precision|presicion|optiplex|victus|tuf\s*gaming|surface\s*pro|zbook|proliant|synology|qii-11515|hp\s*240|14-dq|15-fc|dc15255|940x3/i.test(
        modelo
      ));

  if (isComputo) {
    let subtipo = 'Laptop';
    if (/server|servidor|proliant/i.test(texto)) subtipo = 'Server';
    else if (/nas|synology/i.test(texto) || tipoId === 6) subtipo = 'NAS / Almacenamiento';
    else if (/mini\s*pc|minipc|qii-11515|optiplex\s*3020m/i.test(texto)) subtipo = 'MiniPC';
    else if (/workstation|precision|presicion|zbook|tuf\s*gaming|render/i.test(texto)) subtipo = 'Workstation';
    else if (/optiplex|desktop|escritorio/i.test(modelo)) subtipo = 'Desktop';
    return { dominio: 'computo', subtipo };
  }

  let subtipo = 'Misceláneo';
  if (tipoId === 2 || /impresora|multifuncional|zebra/i.test(texto)) subtipo = 'Impresora / Multifuncional';
  else if (tipoId === 3 || /monitor|pantalla/i.test(texto)) subtipo = 'Monitor / Pantalla';
  else if (tipoId === 4 || /switch|router|access\s*point|mikrotik|starlink|modem|tel[eé]fono|radio/i.test(texto)) subtipo = 'Redes y Comunicaciones';
  else if (tipoId === 5 || /mouse|teclado|c[aá]mara digital|reloj|antena/i.test(texto)) subtipo = 'Periféricos y Accesorios';
  else if (tipoId === 7 || /celular|smartphone|tablet/i.test(texto)) subtipo = 'Movilidad / Celular';
  else if (tipoId === 8 || /ups|no\s*break|regulador|fuente/i.test(texto)) subtipo = 'Energía / UPS';
  else if (tipoId === 9 || /c[aá]mara|nvr|dvr|vigilancia/i.test(texto)) subtipo = 'Vigilancia';

  return { dominio: 'miscelaneos', subtipo };
}

async function ensureDomainTables(dbClient) {
  await dbClient.query(`
    CREATE TABLE IF NOT EXISTS equipos_computo (
      equipo_id INT PRIMARY KEY REFERENCES equipos(id) ON DELETE CASCADE,
      subtipo VARCHAR(50) NOT NULL DEFAULT 'Laptop',
      estado_id INT REFERENCES estados_equipo(id) DEFAULT 1,
      personal_asignado VARCHAR(150),
      empresa VARCHAR(100),
      ciudad VARCHAR(100),
      area VARCHAR(100),
      hostname VARCHAR(100),
      marca VARCHAR(100),
      modelo VARCHAR(100),
      serial VARCHAR(100),
      so VARCHAR(100),
      cpu VARCHAR(150),
      ram_capacidad VARCHAR(50),
      disco_capacidad VARCHAR(50),
      gpu_tipo VARCHAR(50),
      gpu_modelo VARCHAR(100),
      estado_fisico VARCHAR(100),
      mac_wifi VARCHAR(50),
      bitlocker_habilitado BOOLEAN DEFAULT FALSE,
      bitlocker_identificador VARCHAR(100),
      bitlocker_clave TEXT,
      uso_recomendado TEXT,
      observaciones TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS equipos_miscelaneos (
      equipo_id INT PRIMARY KEY REFERENCES equipos(id) ON DELETE CASCADE,
      tipo_equipo_id INT REFERENCES tipos_equipo(id),
      subtipo VARCHAR(80) NOT NULL DEFAULT 'Misceláneo',
      estado_id INT REFERENCES estados_equipo(id) DEFAULT 1,
      personal_asignado VARCHAR(150),
      empresa VARCHAR(100),
      ciudad VARCHAR(100),
      area VARCHAR(100),
      hostname VARCHAR(100),
      marca VARCHAR(100),
      modelo VARCHAR(100),
      serial VARCHAR(100),
      estado_fisico VARCHAR(100),
      mac_wifi VARCHAR(50),
      uso_recomendado TEXT,
      observaciones TEXT,
      especificaciones_extra JSONB DEFAULT '{}',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

async function syncEquipmentDomainTables(dbClient, equipoRow, extraMeta = {}) {
  if (!equipoRow || !equipoRow.id) return { dominio: 'miscelaneos', subtipo: 'Misceláneo' };
  await ensureDomainTables(dbClient);

  const classification = classifyEquipmentDomain({
    ...equipoRow,
    tipo_equipo: extraMeta.tipo_equipo || equipoRow.tipo_equipo
  });

  if (classification.dominio === 'computo') {
    await dbClient.query('DELETE FROM equipos_miscelaneos WHERE equipo_id = $1', [equipoRow.id]);
    await dbClient.query(
      `
      INSERT INTO equipos_computo (
        equipo_id, subtipo, estado_id, personal_asignado, empresa, ciudad, area, hostname,
        marca, modelo, serial, so, cpu, ram_capacidad, disco_capacidad,
        gpu_tipo, gpu_modelo, estado_fisico, mac_wifi,
        bitlocker_habilitado, bitlocker_identificador, bitlocker_clave,
        uso_recomendado, observaciones
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8,
        $9, $10, $11, $12, $13, $14, $15,
        $16, $17, $18, $19,
        $20, $21, $22,
        $23, $24
      )
      ON CONFLICT (equipo_id) DO UPDATE SET
        subtipo = EXCLUDED.subtipo,
        estado_id = EXCLUDED.estado_id,
        personal_asignado = EXCLUDED.personal_asignado,
        empresa = EXCLUDED.empresa,
        ciudad = EXCLUDED.ciudad,
        area = EXCLUDED.area,
        hostname = EXCLUDED.hostname,
        marca = EXCLUDED.marca,
        modelo = EXCLUDED.modelo,
        serial = EXCLUDED.serial,
        so = EXCLUDED.so,
        cpu = EXCLUDED.cpu,
        ram_capacidad = EXCLUDED.ram_capacidad,
        disco_capacidad = EXCLUDED.disco_capacidad,
        gpu_tipo = EXCLUDED.gpu_tipo,
        gpu_modelo = EXCLUDED.gpu_modelo,
        estado_fisico = EXCLUDED.estado_fisico,
        mac_wifi = EXCLUDED.mac_wifi,
        bitlocker_habilitado = EXCLUDED.bitlocker_habilitado,
        bitlocker_identificador = EXCLUDED.bitlocker_identificador,
        bitlocker_clave = EXCLUDED.bitlocker_clave,
        uso_recomendado = EXCLUDED.uso_recomendado,
        observaciones = EXCLUDED.observaciones,
        updated_at = CURRENT_TIMESTAMP;
      `,
      [
        equipoRow.id,
        classification.subtipo,
        equipoRow.estado_id || 1,
        equipoRow.personal_asignado || null,
        equipoRow.empresa || null,
        equipoRow.ciudad || null,
        equipoRow.area || null,
        equipoRow.hostname || null,
        equipoRow.marca || null,
        equipoRow.modelo || null,
        equipoRow.serial || null,
        equipoRow.so || null,
        equipoRow.cpu || null,
        equipoRow.ram_capacidad || null,
        equipoRow.disco_capacidad || null,
        equipoRow.gpu_tipo || null,
        equipoRow.gpu_modelo || null,
        equipoRow.estado_fisico || null,
        equipoRow.mac_wifi || null,
        Boolean(equipoRow.bitlocker_habilitado),
        equipoRow.bitlocker_identificador || null,
        equipoRow.bitlocker_clave || null,
        equipoRow.uso_recomendado || null,
        equipoRow.observaciones || null
      ]
    );
  } else {
    await dbClient.query('DELETE FROM equipos_computo WHERE equipo_id = $1', [equipoRow.id]);
    await dbClient.query(
      `
      INSERT INTO equipos_miscelaneos (
        equipo_id, tipo_equipo_id, subtipo, estado_id, personal_asignado, empresa, ciudad, area, hostname,
        marca, modelo, serial, estado_fisico, mac_wifi, uso_recomendado, observaciones, especificaciones_extra
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9,
        $10, $11, $12, $13, $14, $15, $16, $17
      )
      ON CONFLICT (equipo_id) DO UPDATE SET
        tipo_equipo_id = EXCLUDED.tipo_equipo_id,
        subtipo = EXCLUDED.subtipo,
        estado_id = EXCLUDED.estado_id,
        personal_asignado = EXCLUDED.personal_asignado,
        empresa = EXCLUDED.empresa,
        ciudad = EXCLUDED.ciudad,
        area = EXCLUDED.area,
        hostname = EXCLUDED.hostname,
        marca = EXCLUDED.marca,
        modelo = EXCLUDED.modelo,
        serial = EXCLUDED.serial,
        estado_fisico = EXCLUDED.estado_fisico,
        mac_wifi = EXCLUDED.mac_wifi,
        uso_recomendado = EXCLUDED.uso_recomendado,
        observaciones = EXCLUDED.observaciones,
        especificaciones_extra = EXCLUDED.especificaciones_extra,
        updated_at = CURRENT_TIMESTAMP;
      `,
      [
        equipoRow.id,
        equipoRow.tipo_equipo_id || null,
        classification.subtipo,
        equipoRow.estado_id || 1,
        equipoRow.personal_asignado || null,
        equipoRow.empresa || null,
        equipoRow.ciudad || null,
        equipoRow.area || null,
        equipoRow.hostname || null,
        equipoRow.marca || null,
        equipoRow.modelo || null,
        equipoRow.serial || null,
        equipoRow.estado_fisico || null,
        equipoRow.mac_wifi || null,
        equipoRow.uso_recomendado || null,
        equipoRow.observaciones || null,
        JSON.stringify(equipoRow.especificaciones_extra || {})
      ]
    );
  }

  return classification;
}

const QR_HOSTNAME_REGEX = /^[A-Z]{6}[A-Z0-9]{2,12}$/;

/**
 * Valida si un equipo puede generar código QR:
 * - Debe pertenecer al dominio 'computo' (Equipos de Cómputo / Servidor / NAS).
 * - Debe tener Hostname obligatorio de 3 letras empresa + 3 letras ciudad + iniciales (ej. ITZCAMACHA).
 */
function validateQrHostname(equipo = {}) {
  const { dominio } = classifyEquipmentDomain(equipo);
  if (dominio !== 'computo') {
    return {
      valid: false,
      hostname: '',
      reason: 'Sólo los equipos de cómputo pueden generar código QR.'
    };
  }
  const hostname = String(equipo.hostname || '').trim().toUpperCase();
  if (!QR_HOSTNAME_REGEX.test(hostname)) {
    return {
      valid: false,
      hostname,
      reason: 'El Hostname debe cumplir el formato obligatorio: 3 letras empresa + 3 letras ciudad + iniciales (ej. ITZCAMACHA).'
    };
  }
  return { valid: true, hostname, reason: '' };
}

module.exports = {
  classifyEquipmentDomain,
  validateQrHostname,
  ensureDomainTables,
  syncEquipmentDomainTables
};
