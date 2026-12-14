const crypto = require('node:crypto');
const { syncEquipmentDomainTables } = require('./equipment-domain.service');
const SERIAL_PLACEHOLDERS = ['', 'TO BE FILLED BY O.E.M.', 'DEFAULT STRING', 'SYSTEM SERIAL NUMBER', 'NONE', 'UNKNOWN', '00000000', 'N/A'];
const UUID_PLACEHOLDERS = ['', '00000000-0000-0000-0000-000000000000', 'ffffffff-ffff-ffff-ffff-ffffffffffff', 'none', 'unknown'];

const text = value => value == null ? '' : String(value).trim();
const normalized = value => text(value).toUpperCase();
function fail(message, status = 400) { return Object.assign(new Error(message), { status }); }
function usableSerial(value) {
  const serial = normalized(value);
  return SERIAL_PLACEHOLDERS.includes(serial) ? '' : serial;
}
const usableUuid = value => UUID_PLACEHOLDERS.includes(text(value).toLowerCase()) ? '' : text(value).toLowerCase();
function canonical(value, depth = 0) {
  if (depth > 64) throw fail('El documento supera la profundidad permitida.');
  if (typeof value === 'string' && value.includes('\u0000')) throw fail('El documento contiene caracteres nulos.');
  if (Array.isArray(value)) return value.map(item => canonical(item, depth + 1));
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => {
    if (key.includes('\u0000')) throw fail('El documento contiene claves inválidas.');
    return [key, canonical(value[key], depth + 1)];
  }));
  return value;
}
function fingerprint(data) {
  const general = data.General;
  return crypto.createHash('sha256').update(JSON.stringify(canonical({ ...data, General: {
    ...general, Equipo: normalized(general.Equipo), NumeroSerie: usableSerial(general.NumeroSerie),
    UUIDHardware: usableUuid(general.UUIDHardware), FechaRecoleccion: new Date(general.FechaRecoleccion).toISOString()
  } }))).digest('hex');
}
function parseAudit(file) {
  let data;
  try { data = JSON.parse(file.buffer.toString('utf8').replace(/^\uFEFF/, '')); }
  catch { throw fail(`El archivo ${file.originalname} no contiene JSON válido.`); }
  const general = data?.General;
  if (!general || Array.isArray(general) || !text(general.Equipo) || !text(general.FechaRecoleccion)) {
    throw fail(`El archivo ${file.originalname} requiere General.Equipo y General.FechaRecoleccion.`);
  }
  const date = new Date(general.FechaRecoleccion);
  if (Number.isNaN(date.valueOf())) throw fail(`Fecha inválida en ${file.originalname}.`);
  const serial = usableSerial(general.NumeroSerie), uuid = usableUuid(general.UUIDHardware);
  if (uuid && !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(uuid)) throw fail(`UUID inválido en ${file.originalname}.`);
  if (text(general.Equipo).length > 100 || serial.length > 100) throw fail(`Hostname o serie demasiado largos en ${file.originalname}.`);
  for (const key of ['Procesadores', 'ModulosRAM', 'DiscosFisicos', 'Graficos', 'Red', 'Programas']) {
    if (data[key] != null && (!Array.isArray(data[key]) || data[key].some(item => !item || typeof item !== 'object' || Array.isArray(item)))) {
      throw fail(`La sección ${key} es inválida en ${file.originalname}.`);
    }
  }
  let hash;
  try { hash = fingerprint(data); }
  catch (error) { throw fail(`${file.originalname}: ${error.message}`); }
  return { data, general, date, serial, uuid, hostname: text(general.Equipo), hash,
    sourceHash: crypto.createHash('sha256').update(file.buffer).digest('hex'), source: file.originalname };
}
function conflict(equipment, audit) {
  return Boolean((usableSerial(equipment.serial) && audit.serial && usableSerial(equipment.serial) !== audit.serial) ||
    (usableUuid(equipment.uuid_hardware) && audit.uuid && usableUuid(equipment.uuid_hardware) !== audit.uuid));
}
function findMatch(catalog, audit) {
  const serial = audit.serial ? catalog.filter(row => usableSerial(row.serial) === audit.serial) : [];
  const uuid = audit.uuid ? catalog.filter(row => usableUuid(row.uuid_hardware) === audit.uuid) : [];
  const ids = new Set([...serial, ...uuid].map(row => row.id));
  if (serial.length > 1 || uuid.length > 1 || ids.size > 1) return { kind: 'ambiguo' };
  let equipment = serial[0] || uuid[0];
  if (equipment) return conflict(equipment, audit) ? { kind: 'ambiguo' } : { kind: serial.length ? 'serie' : 'uuid', equipment };
  const host = catalog.filter(row => normalized(row.hostname) === normalized(audit.hostname));
  if (host.length > 1 || (host[0] && conflict(host[0], audit))) return { kind: 'ambiguo' };
  return host.length ? { kind: 'hostname', equipment: host[0] } : { kind: 'nuevo' };
}
async function buildPlan(client, audits) {
  const catalog = (await client.query('SELECT id, serial, uuid_hardware, hostname FROM equipos ORDER BY id')).rows.map(row => ({ ...row }));
  const entries = [];
  let virtualId = -1;
  for (const audit of audits) {
    const match = findMatch(catalog, audit);
    if (match.kind === 'nuevo') {
      match.equipment = { id: virtualId--, serial: audit.serial, uuid_hardware: audit.uuid, hostname: audit.hostname };
      catalog.push(match.equipment);
    } else if (match.equipment) {
      if (!usableSerial(match.equipment.serial)) match.equipment.serial = audit.serial;
      if (!usableUuid(match.equipment.uuid_hardware)) match.equipment.uuid_hardware = audit.uuid;
    }
    entries.push({ audit, match, equipmentId: match.equipment?.id });
  }
  const ids = [...new Set(entries.map(item => item.equipmentId).filter(id => id > 0))];
  const hashes = audits.flatMap(audit => [audit.hash, audit.sourceHash]);
  const stored = (await client.query(`SELECT equipo_id, source_hash, inventario_json FROM equipos_auditorias
    WHERE equipo_id = ANY($1::int[]) OR source_hash = ANY($2::text[])`, [ids, hashes])).rows;
  const known = new Map();
  for (const row of stored) {
    known.set(row.source_hash, row.equipo_id);
    // Legacy captures retain their original hashes and JSON; compare canonical content too.
    try { known.set(fingerprint(row.inventario_json), row.equipo_id); } catch { /* Invalid legacy JSON requires manual review. */ }
  }
  for (const entry of entries) {
    const id = known.get(entry.audit.hash) ?? known.get(entry.audit.sourceHash);
    if (id != null && id !== entry.equipmentId) entry.match = { kind: 'ambiguo' };
    entry.duplicate = id != null && entry.match.kind !== 'ambiguo';
    if (entry.match.kind !== 'ambiguo') known.set(entry.audit.hash, entry.equipmentId);
  }
  return entries;
}
function previewResult(entries) {
  return { mode: 'preview', total: entries.length,
    nuevos: new Set(entries.filter(item => item.equipmentId < 0 && !item.duplicate && item.match.kind !== 'ambiguo').map(item => item.equipmentId)).size,
    coincidencias: entries.filter(item => item.equipmentId > 0 && item.match.kind !== 'ambiguo').length,
    ambiguos: entries.filter(item => item.match.kind === 'ambiguo').length,
    duplicados: entries.filter(item => item.duplicate).length,
    registros: entries.map(({ audit, match, equipmentId, duplicate }) => ({ archivo: audit.source, equipo: audit.hostname,
      serie: audit.serial || 'Sin serie confiable', fecha: audit.date.toISOString(), coincidencia: match.kind,
      equipoId: equipmentId > 0 ? equipmentId : null, uuid: audit.uuid || null, hash: audit.hash, duplicado: duplicate })) };
}
async function importAudits(pool, files, commit = false) {
  const audits = files.map(parseAudit);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (commit) {
      await client.query("SET LOCAL lock_timeout = '10s'");
      // Also serializes non-import writers: planning and persistence see one stable identity catalog.
      await client.query('LOCK TABLE equipos, equipos_auditorias IN SHARE ROW EXCLUSIVE MODE');
    }
    const plan = await buildPlan(client, audits);
    if (!commit) { await client.query('COMMIT'); return previewResult(plan); }
    if (plan.some(item => item.match.kind === 'ambiguo')) throw fail('Hay identidades ambiguas o en conflicto. Corrige el lote completo antes de importar. No se guardaron cambios.', 409);
    const ids = new Map(), results = [];
    for (const { audit, match, equipmentId, duplicate } of plan) {
      let id = equipmentId > 0 ? equipmentId : ids.get(equipmentId);
      if (duplicate) {
        results.push({ archivo: audit.source, equipo: audit.hostname, equipoId: id, resultado: 'duplicado', coincidencia: match.kind });
        continue;
      }
      const saved = await saveAudit(client, audit, { kind: id ? match.kind === 'nuevo' ? 'serie' : match.kind : 'nuevo', equipoId: id });
      if (saved.duplicate) throw fail('Una captura cambió durante la importación. Revisa la vista previa y reintenta el lote.', 409);
      ids.set(equipmentId, saved.equipmentId);
      results.push({ archivo: audit.source, equipo: audit.hostname, equipoId: saved.equipmentId,
        resultado: saved.created ? 'nuevo' : 'enriquecido', coincidencia: match.kind });
    }
    await client.query('COMMIT');
    return { mode: 'commit', total: results.length, resultados: results };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}

// technicalFields and saveAudit are kept below so both preview and commit use the same parser.
module.exports = { parseAudit, fingerprint, findMatch, importAudits };

function technicalFields(audit) {
  const { general, data } = audit;
  const processors = Array.isArray(data.Procesadores) ? data.Procesadores : [];
  const ram = Array.isArray(data.ModulosRAM) ? data.ModulosRAM : [];
  const disks = Array.isArray(data.DiscosFisicos) ? data.DiscosFisicos : [];
  const graphics = Array.isArray(data.Graficos) ? data.Graficos : [];
  const networks = Array.isArray(data.Red) ? data.Red : [];
  const totalRam = Number(general.RAMTotalGiB) || ram.reduce((sum, item) => sum + (Number(item.CapacidadGiB) || 0), 0);
  const diskGiB = disks.reduce((sum, item) => sum + (Number(item.CapacidadGiB) || 0), 0);
  const cpu = processors.map(item => text(item.Nombre)).filter(Boolean).join('; ');
  const gpu = graphics.map(item => text(item.Nombre)).filter(Boolean).join('; ');
  const macs = networks.map(item => text(item.MAC)).filter(Boolean);
  const storage = diskGiB ? `${diskGiB.toFixed(2)} GiB` : '';
  return {
    hostname: audit.hostname,
    marca: text(general.Fabricante),
    modelo: text(general.Modelo),
    serial: audit.serial || null,
    so: text(general.Windows),
    cpu,
    ram: totalRam ? `${totalRam.toFixed(2)} GiB` : '',
    storage,
    gpu,
    mac: macs[0] || '',
    city: text(general.Base)
  };
}

async function saveAudit(client, audit, match) {
  const fields = technicalFields(audit);
  let equipmentId = match.equipoId;
  let created = false;
  if (match.kind === 'nuevo') {
    const pendingState = await client.query("SELECT id FROM estados_equipo WHERE nombre = 'Por validar' LIMIT 1");
    const inserted = await client.query(`
      INSERT INTO equipos (estado_id, tipo_equipo_id, ciudad, hostname, marca, modelo, serial,
                           uuid_hardware, so, cpu, ram_capacidad, disco_capacidad, gpu_modelo, mac_wifi,
                           observaciones)
      VALUES ($1, 1, NULLIF($2, ''), NULLIF($3, ''), NULLIF($4, ''), NULLIF($5, ''), $6,
              NULLIF($7, ''), NULLIF($8, ''), NULLIF($9, ''), NULLIF($10, ''), NULLIF($11, ''),
              NULLIF($12, ''), NULLIF($13, ''), $14)
      RETURNING id
    `, [pendingState.rows[0]?.id || 1, fields.city, fields.hostname, fields.marca, fields.modelo, fields.serial,
      audit.uuid, fields.so, fields.cpu, fields.ram, fields.storage, fields.gpu, fields.mac,
      'Registro detectado por auditoría automática; pendiente de validación y asignación por TI.']);
    equipmentId = inserted.rows[0].id;
    created = true;
  } else if (equipmentId) {
    // En equipos existentes sólo completamos datos técnicos vacíos. Se preservan
    // asignaciones, estados y demás campos administrativos del inventario QR.
    await client.query(`
      UPDATE equipos SET
        serial = CASE WHEN UPPER(TRIM(COALESCE(serial, ''))) = ANY($14::text[]) THEN NULLIF($13, '') ELSE serial END,
        hostname = COALESCE(NULLIF(TRIM(hostname), ''), NULLIF($2, '')),
        marca = COALESCE(NULLIF(TRIM(marca), ''), NULLIF($3, '')),
        modelo = COALESCE(NULLIF(TRIM(modelo), ''), NULLIF($4, '')),
        uuid_hardware = CASE WHEN LOWER(TRIM(COALESCE(uuid_hardware, ''))) = ANY($15::text[]) THEN NULLIF($5, '') ELSE uuid_hardware END,
        so = COALESCE(NULLIF(TRIM(so), ''), NULLIF($6, '')),
        cpu = COALESCE(NULLIF(TRIM(cpu), ''), NULLIF($7, '')),
        ram_capacidad = COALESCE(NULLIF(TRIM(ram_capacidad), ''), NULLIF($8, '')),
        disco_capacidad = COALESCE(NULLIF(TRIM(disco_capacidad), ''), NULLIF($9, '')),
        gpu_modelo = COALESCE(NULLIF(TRIM(gpu_modelo), ''), NULLIF($10, '')),
        mac_wifi = COALESCE(NULLIF(TRIM(mac_wifi), ''), NULLIF($11, '')),
        ciudad = COALESCE(NULLIF(TRIM(ciudad), ''), NULLIF($12, '')),
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
    `, [equipmentId, fields.hostname, fields.marca, fields.modelo, audit.uuid, fields.so,
      fields.cpu, fields.ram, fields.storage, fields.gpu, fields.mac, fields.city, audit.serial, SERIAL_PLACEHOLDERS, UUID_PLACEHOLDERS]);
  }

  const saved = await client.query(`
    INSERT INTO equipos_auditorias (
      equipo_id, source_hash, uuid_hardware, numero_serie, hostname, fecha_recoleccion,
      metodo_coincidencia, origen_archivo, general_json, inventario_json
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb)
    ON CONFLICT (source_hash) DO NOTHING
    RETURNING id
  `, [equipmentId, audit.hash, audit.uuid || null, audit.serial || null, audit.hostname,
    audit.date.toISOString(), match.kind, audit.source, JSON.stringify(audit.general), JSON.stringify(audit.data)]);
  if (saved.rowCount) {
    // Las versiones recientes separan cómputo y misceláneos. Sincronizar dentro
    // de la misma transacción evita fichas ausentes y copias parcialmente cargadas.
    const current = await client.query('SELECT * FROM equipos WHERE id = $1', [equipmentId]);
    await syncEquipmentDomainTables(client, current.rows[0]);
  }
  return { equipmentId, created, duplicate: saved.rowCount === 0 };
}
