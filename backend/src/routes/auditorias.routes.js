const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const pool = require('../config/db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 30 },
  fileFilter: (req, file, callback) => {
    const isJson = file.mimetype === 'application/json' || file.originalname.toLowerCase().endsWith('.json');
    callback(isJson ? null : new Error('Sólo se permiten archivos JSON de auditoría'), isJson);
  }
});

function text(value) {
  return value === null || value === undefined ? '' : String(value).trim();
}

function normalized(value) {
  return text(value).toLocaleUpperCase('es-MX');
}

function usableSerial(value) {
  const serial = text(value);
  return serial && !['TO BE FILLED BY O.E.M.', 'DEFAULT STRING', 'SYSTEM SERIAL NUMBER', 'NONE', 'UNKNOWN', '00000000'].includes(serial.toUpperCase())
    ? serial
    : '';
}

function parseAudit(file) {
  let data;
  try {
    data = JSON.parse(file.buffer.toString('utf8').replace(/^\uFEFF/, ''));
  } catch {
    throw new Error(`El archivo ${file.originalname} no contiene JSON válido`);
  }
  const general = data?.General;
  if (!general || !text(general.Equipo) || !text(general.FechaRecoleccion)) {
    throw new Error(`El archivo ${file.originalname} no incluye General.Equipo y General.FechaRecoleccion`);
  }
  const date = new Date(general.FechaRecoleccion);
  if (Number.isNaN(date.valueOf())) throw new Error(`La fecha de recolección no es válida en ${file.originalname}`);
  const serial = usableSerial(general.NumeroSerie);
  const uuid = text(general.UUIDHardware).toLowerCase();
  const hostname = text(general.Equipo);
  return {
    data, general, date, serial, uuid, hostname,
    hash: crypto.createHash('sha256').update(file.buffer).digest('hex'),
    source: file.originalname
  };
}

async function findMatch(client, audit) {
  const serialResult = audit.serial
    ? await client.query('SELECT id FROM equipos WHERE UPPER(TRIM(serial)) = $1 LIMIT 2', [normalized(audit.serial)])
    : { rows: [] };
  const uuidResult = audit.uuid
    ? await client.query('SELECT id FROM equipos WHERE LOWER(TRIM(uuid_hardware)) = $1 LIMIT 2', [audit.uuid])
    : { rows: [] };
  const serialId = serialResult.rows.length === 1 ? serialResult.rows[0].id : null;
  const uuidId = uuidResult.rows.length === 1 ? uuidResult.rows[0].id : null;

  if (serialResult.rows.length > 1 || uuidResult.rows.length > 1 || (serialId && uuidId && serialId !== uuidId)) {
    return { kind: 'ambiguo', equipoId: null };
  }
  if (serialId || uuidId) return { kind: serialId ? 'serie' : 'uuid', equipoId: serialId || uuidId };

  const hostname = await client.query(
    'SELECT id FROM equipos WHERE UPPER(TRIM(hostname)) = $1 LIMIT 2', [normalized(audit.hostname)]
  );
  if (hostname.rows.length === 1) return { kind: 'hostname', equipoId: hostname.rows[0].id };
  if (hostname.rows.length > 1) return { kind: 'ambiguo', equipoId: null };
  return { kind: 'nuevo', equipoId: null };
}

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
        hostname = COALESCE(NULLIF(TRIM(hostname), ''), NULLIF($2, '')),
        marca = COALESCE(NULLIF(TRIM(marca), ''), NULLIF($3, '')),
        modelo = COALESCE(NULLIF(TRIM(modelo), ''), NULLIF($4, '')),
        uuid_hardware = COALESCE(NULLIF(TRIM(uuid_hardware), ''), NULLIF($5, '')),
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
      fields.cpu, fields.ram, fields.storage, fields.gpu, fields.mac, fields.city]);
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
  return { equipmentId, created, duplicate: saved.rowCount === 0 };
}

router.get('/equipo/:id', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  const equipmentId = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(equipmentId) || equipmentId <= 0) return res.status(400).json({ error: 'Identificador inválido' });
  try {
    const { rows } = await pool.query(`
      SELECT fecha_recoleccion, uuid_hardware, numero_serie, hostname, metodo_coincidencia,
             origen_archivo, general_json, inventario_json
      FROM equipos_auditorias WHERE equipo_id = $1 ORDER BY fecha_recoleccion DESC
    `, [equipmentId]);
    return res.json({ auditorias: rows.map(row => {
      const data = row.inventario_json || {};
      const general = row.general_json || {};
      const controls = data.ControlTI || {};
      return {
        fecha_recoleccion: row.fecha_recoleccion,
        uuid_hardware: row.uuid_hardware,
        numero_serie: row.numero_serie,
        hostname: row.hostname,
        metodo_coincidencia: row.metodo_coincidencia,
        origen_archivo: row.origen_archivo,
        fabricante: general.Fabricante,
        modelo: general.Modelo,
        sistema_operativo: general.Windows,
        version_so: general.Version,
        ram_gib: general.RAMTotalGiB,
        bios: general.BIOSVersion,
        base: general.Base,
        programas: Array.isArray(data.Programas) ? data.Programas.length : 0,
        procesadores: Array.isArray(data.Procesadores) ? data.Procesadores.length : 0,
        modulos_ram: Array.isArray(data.ModulosRAM) ? data.ModulosRAM.length : 0,
        discos: Array.isArray(data.DiscosFisicos) ? data.DiscosFisicos.length : 0,
        interfaces_red: Array.isArray(data.Red) ? data.Red.length : 0,
        controles: Array.isArray(controls.Comprobaciones) ? controls.Comprobaciones.length : 0,
        estado_entra: general.EstadoEntra
      };
    }) });
  } catch (error) {
    console.error('Error al consultar auditorías del equipo:', error);
    return res.status(500).json({ error: 'No fue posible consultar las auditorías' });
  }
});

router.post('/importar', authenticateToken, authorizeRoles('admin', 'supervisor'), upload.array('files', 30), async (req, res) => {
  if (!req.files?.length) return res.status(400).json({ error: 'Selecciona uno o más archivos JSON de auditoría' });
  try {
    const audits = req.files.map(parseAudit);
    const client = await pool.connect();
    try {
      const preview = [];
      for (const audit of audits) {
        const match = await findMatch(client, audit);
        preview.push({
          archivo: audit.source,
          equipo: audit.hostname,
          serie: audit.serial || 'Sin serie confiable',
          fecha: audit.date.toISOString(),
          coincidencia: match.kind,
          equipoId: match.equipoId,
          uuid: audit.uuid || null,
          hash: audit.hash,
          audit
        });
      }

      if (req.body.mode !== 'commit') {
        return res.json({
          mode: 'preview',
          total: preview.length,
          coincidencias: preview.filter(item => ['serie', 'uuid', 'hostname'].includes(item.coincidencia)).length,
          nuevos: preview.filter(item => item.coincidencia === 'nuevo').length,
          ambiguos: preview.filter(item => item.coincidencia === 'ambiguo').length,
          duplicados: (await client.query('SELECT source_hash FROM equipos_auditorias WHERE source_hash = ANY($1::text[])', [preview.map(item => item.hash)])).rows.length,
          registros: preview.map(({ audit, ...item }) => item)
        });
      }

      const results = [];
      for (const item of preview) {
        const audit = item.audit;
        if (item.coincidencia === 'ambiguo') {
          results.push({ archivo: item.archivo, equipo: item.equipo, resultado: 'ambiguo' });
          continue;
        }
        await client.query('BEGIN');
        try {
          const saved = await saveAudit(client, audit, { kind: item.coincidencia, equipoId: item.equipoId });
          await client.query('COMMIT');
          results.push({
            archivo: item.archivo,
            equipo: item.equipo,
            equipoId: saved.equipmentId,
            resultado: saved.duplicate ? 'duplicado' : saved.created ? 'nuevo' : 'enriquecido',
            coincidencia: item.coincidencia
          });
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      }
      return res.json({ mode: 'commit', total: results.length, resultados: results });
    } finally {
      client.release();
    }
  } catch (error) {
    console.error('Error al importar auditorías:', error);
    return res.status(400).json({ error: error.message || 'No fue posible procesar las auditorías' });
  }
});

module.exports = router;
