const express = require('express');
const multer = require('multer');
const pool = require('../config/db');
const { parseExcelBuffer, buildInventoryWorkbook, analyzeImportDuplicates } = require('../services/excel.service');
const { classifyEquipmentDomain, ensureDomainTables, syncEquipmentDomainTables } = require('../services/equipment-domain.service');
const { generateQRDataUrl, getLocalIpAddress, getQrBaseUrl } = require('../services/qr.service');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');
const { parseInventoryNumber } = require('../utils/inventoryNumber');
const { saveDetail, quoteIdentifier, tableName } = require('../services/category-schema.service');

const router = express.Router();

function normalizeEmployeeIdentity(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

async function saveCategoryAttributes(client, tipoId, equipoId, values) {
  const attributesResult = await client.query(
    'SELECT nombre, clave, tipo, requerido FROM atributos_tipo_equipo WHERE tipo_equipo_id = $1 ORDER BY orden', [tipoId]
  );
  const attributes = attributesResult.rows;
  for (const attribute of attributes) {
    if (attribute.requerido && (values?.[attribute.clave] === undefined || values[attribute.clave] === '')) {
      throw new Error(`El atributo "${attribute.nombre}" es obligatorio`);
    }
  }
  await saveDetail(client, tipoId, equipoId, attributes, values);
}

async function attachCategoryAttributes(client, equipo) {
  const attributes = await client.query(
    'SELECT clave FROM atributos_tipo_equipo WHERE tipo_equipo_id = $1 ORDER BY orden', [equipo.tipo_equipo_id]
  );
  if (!attributes.rows.length) return { ...equipo, atributos_categoria: {} };
  const detail = await client.query(
    `SELECT * FROM ${quoteIdentifier(tableName(equipo.tipo_equipo_id))} WHERE equipo_id = $1`, [equipo.id]
  );
  const values = detail.rows[0] || {};
  let extra = equipo.especificaciones_extra || {};
  if (typeof extra === 'string') {
    try { extra = JSON.parse(extra); } catch { extra = {}; }
  }
  const hasVal = (v) => v !== undefined && v !== null && v !== '';
  return {
    ...equipo,
    atributos_categoria: Object.fromEntries(attributes.rows.map(({ clave }) => {
      const resolved = hasVal(values[clave])
        ? values[clave]
        : (hasVal(equipo[clave]) ? equipo[clave] : (hasVal(extra[clave]) ? extra[clave] : ''));
      return [clave, resolved];
    }))
  };
}

function normalizeGpuTipo(value) {
  const raw = String(value || '').trim().toUpperCase();
  if (!raw) return null;
  if (raw === 'DEDICADO' || raw === 'DEDICADA') return 'DEDICADA';
  if (raw === 'INTEGRADA' || raw === 'INTEGRADO') return 'INTEGRADA';
  return raw;
}

function normalizeEstadoFisico(value) {
  const raw = String(value || '').trim().toUpperCase();
  if (!raw) return null;
  if (raw === 'EXCELENTE' || raw === 'EXELENTE' || raw === 'NUEVO') return 'EXCELENTE';
  if (raw === 'BUENO' || raw === 'BIEN' || raw === 'FUNCIONANDO' || raw === 'ACTIVO') return 'BUENO';
  if (raw === 'REGULAR' || raw === 'REUSO' || raw.startsWith('RESGUARDO')) return 'REGULAR';
  if (raw === 'DEFICIENTE' || raw === 'DAÑADO' || raw === 'NO FUNCIONAL') return 'DEFICIENTE';
  return raw;
}

function categoryValuesFromRequest(attributes, legacyValues) {
  // Mantiene compatibilidad con importaciones y formularios anteriores, pero
  // prioriza el formulario estructurado de la categoría.
  const merged = { ...legacyValues, ...(attributes || {}) };
  if ('gpu_tipo' in merged) {
    merged.gpu_tipo = normalizeGpuTipo(merged.gpu_tipo);
  }
  if ('estado_fisico' in merged) {
    merged.estado_fisico = normalizeEstadoFisico(merged.estado_fisico);
  }
  return merged;
}

function normalizeBitLocker(data = {}) {
  const enabled = data.bitlocker_habilitado === true || data.bitlocker_habilitado === 'true' || data.bitlocker_habilitado === 'Sí';
  const identificador = String(data.bitlocker_identificador || '').trim();
  const clave = String(data.bitlocker_clave || '').trim();
  if (enabled && (!identificador || !clave)) {
    throw new Error('Indica el identificador y la clave de recuperación de BitLocker');
  }
  return {
    enabled,
    identificador: enabled ? identificador : null,
    clave: enabled ? clave : null
  };
}
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    const lower = file.originalname.toLowerCase();
    const allowedMime = [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'text/csv',
      'application/csv'
    ].includes(file.mimetype);
    const allowedExt = lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv');
    const ok = allowedMime || allowedExt;
    callback(ok ? null : new Error('Sólo se permiten archivos .xlsx, .xls o .csv'), ok);
  }
});

// --- Rutas del Sistema ---

// Obtener la IP local de la máquina
router.get('/info/network-ip', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), (req, res) => {
  const localIp = getLocalIpAddress();
  res.json({ ip: localIp, port: 5173 });
});

// Exportar el inventario activo, organizado en una hoja por categoría.
// Se consulta la definición de atributos para que las categorías creadas desde
// Catálogos también se reflejen sin requerir cambios de código.
router.get('/export', authenticateToken, authorizeRoles('admin', 'supervisor'), async (req, res) => {
  try {
    const tiposResult = await pool.query('SELECT id, nombre FROM tipos_equipo ORDER BY nombre ASC');
    const categories = [];

    for (const tipo of tiposResult.rows) {
      const attributesResult = await pool.query(
        'SELECT nombre, clave FROM atributos_tipo_equipo WHERE tipo_equipo_id = $1 ORDER BY orden, id',
        [tipo.id]
      );
      const attributes = attributesResult.rows;
      const detailColumns = attributes.map(attribute =>
        `d.${quoteIdentifier(attribute.clave)} AS ${quoteIdentifier(`detail__${attribute.clave}`)}`
      );
      const detailSelect = detailColumns.length ? `, ${detailColumns.join(', ')}` : '';
      const detailJoin = attributes.length
        ? `LEFT JOIN ${quoteIdentifier(tableName(tipo.id))} d ON d.equipo_id = e.id`
        : '';
      const records = await pool.query(`
        SELECT e.id, e.numero_inventario, e.item, e.empresa, e.ciudad, e.area, e.hostname, e.marca,
               e.modelo, e.serial, e.so, e.cpu, e.ram_capacidad, e.disco_capacidad,
               e.gpu_tipo, e.gpu_modelo, e.mac_wifi, e.estado_fisico,
               e.uso_recomendado, e.observaciones, e.bitlocker_habilitado,
               e.bitlocker_identificador, e.bitlocker_clave, e.created_at, e.updated_at,
               COALESCE(NULLIF(TRIM(e.personal_asignado), ''), emp.nombre, 'Sin asignar') AS responsable,
               emp.no_empleado, emp.puesto, COALESCE(st.nombre, 'Sin estado') AS estado_nombre
               ${detailSelect}
        FROM equipos e
        LEFT JOIN empleados emp ON e.empleado_id = emp.id
        LEFT JOIN estados_equipo st ON e.estado_id = st.id
        ${detailJoin}
        WHERE e.tipo_equipo_id = $1 AND (e.estado_id IS NULL OR e.estado_id != 4)
        ORDER BY e.item NULLS LAST, e.id ASC
      `, [tipo.id]);
      categories.push({ ...tipo, attributes, rows: records.rows });
    }

    const file = buildInventoryWorkbook(categories);
    const date = new Date().toISOString().slice(0, 10);
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="inventario-qr-${date}.xlsx"`,
      'Content-Length': file.length
    });
    res.send(file);
  } catch (err) {
    console.error('Error al exportar el inventario a Excel:', err);
    res.status(500).json({ error: 'No fue posible generar el archivo de Excel' });
  }
});

// La consulta de datos de inventario requiere una sesión de personal de TI.
// Los QR existentes siguen apuntando a /scan/:id y no usan este endpoint.
router.get('/public/:id', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  const equipmentId = parseInt(req.params.id, 10);
  if (!Number.isInteger(equipmentId) || equipmentId <= 0) {
    return res.status(400).json({ error: 'Identificador de equipo inválido' });
  }

  try {
    const result = await pool.query(`
      SELECT id, marca, modelo, serial, hostname, area, empresa
      FROM equipos
      WHERE id = $1 AND (estado_id IS NULL OR estado_id != 4)
    `, [equipmentId]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Equipo no disponible' });
    return res.json(result.rows[0]);
  } catch (err) {
    console.error('Error al consultar el equipo público:', err);
    return res.status(500).json({ error: 'No fue posible consultar el equipo' });
  }
});

// --- Rutas Protegidas (Exclusivas para Personal de TI Autenticado) ---

// Listar equipos con opción de búsqueda y filtro por estado, dominio (computo|miscelaneos) y catálogos (Protegido)
router.get('/', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    const { q, estado_id, tipo_equipo_id, empresa, ciudad, area, incluir_bajas, dominio } = req.query;
    let query = `
      SELECT e.*, 
             emp.nombre as empleado_nombre, emp.area as empleado_area, emp.empresa as empleado_empresa,
             st.nombre as estado_nombre, st.descripcion as estado_descripcion,
             COALESCE(te.nombre, 'Equipo de Cómputo') as tipo_equipo_nombre, te.descripcion as tipo_equipo_descripcion
      FROM equipos e
      LEFT JOIN empleados emp ON e.empleado_id = emp.id
      LEFT JOIN estados_equipo st ON e.estado_id = st.id
      LEFT JOIN tipos_equipo te ON e.tipo_equipo_id = te.id
    `;
    let conditions = [];
    let params = [];

    if (dominio === 'computo') {
      conditions.push(`COALESCE(e.tipo_equipo_id, 1) IN (1, 6)`);
    } else if (dominio === 'miscelaneos') {
      conditions.push(`COALESCE(e.tipo_equipo_id, 1) NOT IN (1, 6)`);
    }

    if (q) {
      const numeroInventario = parseInventoryNumber(q);
      params.push(`%${q}%`);
      conditions.push(`(
        e.hostname ILIKE $${params.length} OR 
        e.serial ILIKE $${params.length} OR 
        e.personal_asignado ILIKE $${params.length} OR 
        emp.nombre ILIKE $${params.length} OR
        e.marca ILIKE $${params.length} OR 
        e.modelo ILIKE $${params.length} OR 
        e.area ILIKE $${params.length} OR 
        e.empresa ILIKE $${params.length}
        ${numeroInventario ? `OR e.numero_inventario = $${params.length + 1}` : ''}
      )`);
      if (numeroInventario) params.push(numeroInventario);
    }

    if (estado_id) {
      params.push(parseInt(estado_id, 10));
      conditions.push(`e.estado_id = $${params.length}`);
    } else if (incluir_bajas !== 'true') {
      // Por defecto no incluir equipos dados de baja (estado_id = 4)
      conditions.push(`(e.estado_id IS NULL OR e.estado_id != 4)`);
    }

    if (tipo_equipo_id) {
      params.push(parseInt(tipo_equipo_id, 10));
      conditions.push(`e.tipo_equipo_id = $${params.length}`);
    }

    if (empresa && empresa.trim() !== '') {
      params.push(empresa.trim());
      conditions.push(`(e.empresa = $${params.length} OR emp.empresa = $${params.length})`);
    }

    if (ciudad && ciudad.trim() !== '') {
      params.push(ciudad.trim());
      conditions.push(`e.ciudad = $${params.length}`);
    }

    if (area && area.trim() !== '') {
      params.push(area.trim());
      conditions.push(`(e.area = $${params.length} OR emp.area = $${params.length})`);
    }

    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }

    query += ' ORDER BY e.id DESC';
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error('Error al consultar equipos:', err);
    res.status(500).json({ error: 'Error al obtener la lista de equipos' });
  }
});

// Consultar equipos de cómputo pertenecientes a la base asignada del técnico
router.get('/tecnico/mi-base', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    const { q } = req.query;
    let baseId = null;
    let baseNombre = null;

    if (req.user?.empleado_id) {
      const empRes = await pool.query(
        `SELECT e.base_id, b.nombre AS base_nombre
         FROM empleados e
         LEFT JOIN catalogos_bases b ON b.id = e.base_id
         WHERE e.id = $1
         LIMIT 1`,
        [req.user.empleado_id]
      );
      baseId = empRes.rows[0]?.base_id || null;
      baseNombre = empRes.rows[0]?.base_nombre || null;
    }

    if (!baseId && req.user?.role === 'tecnico') {
      return res.json({ base_id: null, base_nombre: null, equipos: [] });
    }

    const conditions = [
      `COALESCE(eq.tipo_equipo_id, 1) IN (1, 6)`,
      `(eq.estado_id IS NULL OR eq.estado_id != 4)`
    ];
    const params = [];

    if (baseId) {
      params.push(baseId);
      const baseIdx = params.length;
      params.push((baseNombre || '').trim());
      const nameIdx = params.length;
      conditions.push(
        `(emp.base_id = $${baseIdx} OR (TRIM($${nameIdx}) <> '' AND LOWER(TRIM(COALESCE(eq.ciudad, ''))) = LOWER(TRIM($${nameIdx}))))`
      );
    }

    if (q && q.trim() !== '') {
      params.push(`%${q.trim()}%`);
      const qIdx = params.length;
      conditions.push(`(
        eq.hostname ILIKE $${qIdx} OR
        eq.serial ILIKE $${qIdx} OR
        eq.marca ILIKE $${qIdx} OR
        eq.modelo ILIKE $${qIdx} OR
        eq.personal_asignado ILIKE $${qIdx} OR
        emp.nombre ILIKE $${qIdx} OR
        eq.area ILIKE $${qIdx}
      )`);
    }

    const query = `
      SELECT eq.id, eq.hostname, eq.serial, eq.marca, eq.modelo, eq.area, eq.empresa, eq.ciudad,
             eq.personal_asignado, eq.estado_id, eq.tipo_equipo_id,
             emp.nombre AS empleado_nombre,
             st.nombre AS estado_nombre,
             COALESCE(te.nombre, 'Equipo de Cómputo') AS tipo_equipo_nombre
      FROM equipos eq
      LEFT JOIN empleados emp ON eq.empleado_id = emp.id
      LEFT JOIN estados_equipo st ON eq.estado_id = st.id
      LEFT JOIN tipos_equipo te ON eq.tipo_equipo_id = te.id
      WHERE ${conditions.join(' AND ')}
      ORDER BY eq.hostname ASC NULLS LAST, eq.id DESC
    `;

    const result = await pool.query(query, params);
    res.json({
      base_id: baseId,
      base_nombre: baseNombre || (baseId ? `Base #${baseId}` : 'Todas las bases'),
      equipos: result.rows
    });
  } catch (err) {
    console.error('Error al consultar equipos de la base del técnico:', err);
    res.status(500).json({ error: 'Error al obtener los equipos de tu base' });
  }
});

// Consultar directamente la tabla aislada de Equipos de Cómputo (Laptops, MiniPC, Workstation, Server)
router.get('/computo', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    await ensureDomainTables(pool);
    const result = await pool.query('SELECT * FROM equipos_computo ORDER BY equipo_id DESC');
    res.json(result.rows);
  } catch (err) {
    console.error('Error al consultar equipos_computo:', err);
    res.status(500).json({ error: 'Error al consultar la tabla equipos_computo' });
  }
});

// Consultar directamente la tabla aislada de Misceláneos
router.get('/miscelaneos', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    await ensureDomainTables(pool);
    const result = await pool.query('SELECT * FROM equipos_miscelaneos ORDER BY equipo_id DESC');
    res.json(result.rows);
  } catch (err) {
    console.error('Error al consultar equipos_miscelaneos:', err);
    res.status(500).json({ error: 'Error al consultar la tabla equipos_miscelaneos' });
  }
});

// Equipos asignados al empleado que inició sesión en la PWA de cliente.
// Esta ruta sólo expone los activos propios del cliente autenticado.
router.get('/mis-asignados', authenticateToken, authorizeRoles('cliente'), async (req, res) => {
  try {
    const employeeId = parseInt(req.user.empleado_id, 10);
    if (!employeeId) return res.status(403).json({ error: 'La cuenta de cliente no está vinculada a un empleado' });

    const result = await pool.query(`
      SELECT e.id, e.hostname, e.serial, e.marca, e.modelo, e.tipo_equipo_id,
             e.estado_id, e.empleado_id, e.area, e.empresa,
             emp.nombre AS empleado_nombre, st.nombre AS estado_nombre,
             te.nombre AS tipo_equipo_nombre
      FROM equipos e
      JOIN empleados emp ON emp.id = e.empleado_id
      LEFT JOIN estados_equipo st ON st.id = e.estado_id
      LEFT JOIN tipos_equipo te ON te.id = e.tipo_equipo_id
      WHERE e.empleado_id = $1 AND (e.estado_id IS NULL OR e.estado_id != 4)
      ORDER BY e.updated_at DESC, e.id DESC
    `, [employeeId]);
    const fields = ['id', 'hostname', 'serial', 'marca', 'modelo', 'tipo_equipo_id',
      'estado_id', 'empleado_id', 'area', 'empresa', 'empleado_nombre', 'estado_nombre', 'tipo_equipo_nombre'];
    res.json(result.rows.map(row => Object.fromEntries(fields.filter(key => Object.hasOwn(row, key)).map(key => [key, row[key]]))));
  } catch (err) {
    console.error('Error al obtener los equipos asignados del cliente:', err);
    res.status(500).json({ error: 'No fue posible consultar los equipos asignados' });
  }
});

// Recursos compartidos que un cliente puede seleccionar al levantar un ticket.
router.get('/recursos-soporte', authenticateToken, authorizeRoles('cliente'), async (req, res) => {
  try {
    const recurso = String(req.query.recurso || '').toLowerCase();
    const typeTerms = {
      impresora: ['%impres%'],
      periferico: ['%perif%', '%teclad%', '%mouse%', '%pantall%', '%monitor%', '%escan%']
    };
    if (!typeTerms[recurso]) return res.status(400).json({ error: 'Tipo de recurso no válido' });
    const terms = typeTerms[recurso];
    const isPrinter = recurso === 'impresora';
    const conditions = terms.map((_, index) => `LOWER(COALESCE(te.nombre, '')) LIKE LOWER($${index + (isPrinter ? 1 : 2)})`).join(' OR ');
    let params = terms;
    if (!isPrinter) {
      const employeeId = parseInt(req.user.empleado_id, 10);
      const employee = await pool.query('SELECT area FROM empleados WHERE id = $1', [employeeId]);
      if (!employee.rows.length) return res.status(403).json({ error: 'Cliente no vinculado a un empleado activo' });
      const catalogArea = await pool.query(
        `SELECT nombre FROM catalogos_areas WHERE UPPER(TRIM(nombre)) = UPPER(TRIM($1)) LIMIT 1`,
        [employee.rows[0].area || '']
      );
      if (!catalogArea.rows.length) return res.status(400).json({ error: 'El área del cliente no está registrada en el catálogo de Áreas/Departamentos' });
      params = [catalogArea.rows[0].nombre, ...terms];
    }
    const areaFilter = isPrinter ? '' : `AND (UPPER(TRIM(COALESCE(e.area, ''))) = UPPER(TRIM($1)) OR e.area IS NULL)`;
    const printerAvailabilityJoin = isPrinter ? 'LEFT JOIN equipos_categoria_2 ec2 ON ec2.equipo_id = e.id' : '';
    const printerAvailabilityFilter = isPrinter ? 'AND (e.estado_id IS NULL OR e.estado_id NOT IN (3, 4)) AND COALESCE(ec2.disponible_soporte, TRUE) = TRUE' : '';
    const result = await pool.query(`
      SELECT e.id, e.hostname, e.marca, e.modelo, e.serial, e.area, te.nombre AS tipo_equipo_nombre
      FROM equipos e LEFT JOIN tipos_equipo te ON te.id = e.tipo_equipo_id
      ${printerAvailabilityJoin}
      WHERE (e.estado_id IS NULL OR e.estado_id != 4)
        ${areaFilter}
        AND (${conditions})
        ${printerAvailabilityFilter}
      ORDER BY e.area, e.hostname, e.marca, e.modelo
    `, params);
    res.json(result.rows);
  } catch (err) {
    console.error('Error al consultar recursos de soporte:', err);
    res.status(500).json({ error: 'No fue posible consultar los recursos disponibles' });
  }
});

// Obtener un equipo por ID o Serial (Protegido: Requiere login de TI)
router.get('/:identifier', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    const { identifier } = req.params;
    let result;

    const baseQuery = `
      SELECT e.*, 
             emp.nombre as empleado_nombre, emp.area as empleado_area, emp.empresa as empleado_empresa, emp.no_empleado,
             st.nombre as estado_nombre, st.descripcion as estado_descripcion,
             COALESCE(te.nombre, 'Equipo de Cómputo') as tipo_equipo_nombre, te.descripcion as tipo_equipo_descripcion
      FROM equipos e
      LEFT JOIN empleados emp ON e.empleado_id = emp.id
      LEFT JOIN estados_equipo st ON e.estado_id = st.id
      LEFT JOIN tipos_equipo te ON e.tipo_equipo_id = te.id
    `;

    if (!isNaN(identifier)) {
      result = await pool.query(`${baseQuery} WHERE e.id = $1`, [parseInt(identifier, 10)]);
    } else {
      result = await pool.query(
        `${baseQuery} WHERE UPPER(TRIM(COALESCE(e.hostname, ''))) = UPPER(TRIM($1)) OR UPPER(TRIM(COALESCE(e.serial, ''))) = UPPER(TRIM($1))`,
        [identifier]
      );
    }

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Equipo no encontrado' });
    }

    res.json(await attachCategoryAttributes(pool, result.rows[0]));
  } catch (err) {
    console.error('Error al obtener el equipo:', err);
    res.status(500).json({ error: 'Error al consultar la información del equipo' });
  }
});

// Generar código QR para un equipo (Protegido)
router.get('/:id/qr', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    const { id } = req.params;
    const { host } = req.query;

    const result = await pool.query('SELECT * FROM equipos WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Equipo no encontrado' });
    }

    const equipo = result.rows[0];

    const baseUrl = getQrBaseUrl(host);
    if (!baseUrl) {
      return res.status(503).json({ error: 'Configura una URL pública válida para generar códigos QR' });
    }
    const targetUrl = `${baseUrl}/scan/${equipo.id}`;

    const qrDataUrl = await generateQRDataUrl(targetUrl);
    res.json({ qrDataUrl, targetUrl, equipo, hostname: equipo.hostname });
  } catch (err) {
    console.error('Error al generar código QR:', err);
    res.status(500).json({ error: 'Error al generar código QR' });
  }
});

// Crear nuevo equipo (Protegido)
router.post('/', authenticateToken, authorizeRoles('admin', 'supervisor'), async (req, res) => {
  try {
    const {
      item, personal_asignado, empleado_id, estado_id, tipo_equipo_id, empresa, ciudad, area, hostname, email,
      marca, modelo, serial, so, cpu, ram_capacidad, disco_capacidad,
      gpu_tipo, gpu_modelo, estado_fisico, mac_wifi, uso_recomendado, observaciones,
      bitlocker_habilitado, bitlocker_identificador, bitlocker_clave, especificaciones_extra, atributos_categoria
    } = req.body;

    let targetEmpleadoId = empleado_id || null;
    let targetPersonal = personal_asignado || null;
    let targetEmpresa = empresa || null;

    if (targetEmpresa) {
      const companyRows = await pool.query(`
        SELECT DISTINCT ce.nombre, ce.acronimo, ca.alias_key
        FROM catalogos_empresas ce
        LEFT JOIN catalogos_empresas_alias ca ON ca.empresa_id = ce.id
      `);
      const companyKey = normalizeEmployeeIdentity(targetEmpresa);
      targetEmpresa = companyRows.rows.find(company =>
        normalizeEmployeeIdentity(company.nombre) === companyKey ||
        normalizeEmployeeIdentity(company.acronimo) === companyKey ||
        normalizeEmployeeIdentity(company.alias_key) === companyKey
      )?.nombre || null;
    }

    // Si viene empleado_id, sincronizar personal_asignado
    if (targetEmpleadoId) {
      const empRes = await pool.query('SELECT nombre FROM empleados WHERE id = $1', [targetEmpleadoId]);
      if (empRes.rows.length > 0) {
        targetPersonal = empRes.rows[0].nombre;
      }
    } else if (targetPersonal && targetPersonal.trim() && targetPersonal !== 'No asignado') {
      // Match accents and punctuation consistently to avoid creating a second employee.
      const empFind = await pool.query('SELECT id, nombre FROM empleados ORDER BY id');
      const requestedName = normalizeEmployeeIdentity(targetPersonal);
      const matchedByEmail = email
        ? await pool.query('SELECT id, nombre FROM empleados WHERE LOWER(TRIM(email)) = LOWER(TRIM($1)) ORDER BY id LIMIT 1', [String(email).trim()])
        : { rows: [] };
      const matchedEmployee = matchedByEmail.rows[0] || empFind.rows.find(employee => normalizeEmployeeIdentity(employee.nombre) === requestedName);
      if (matchedEmployee) {
        targetEmpleadoId = matchedEmployee.id;
        targetPersonal = matchedEmployee.nombre;
      } else {
        const empNew = email
          ? await pool.query(
            'INSERT INTO empleados (nombre, email, area, empresa) VALUES ($1, $2, $3, $4) RETURNING id',
            [targetPersonal.trim(), String(email).trim().toLowerCase(), area || 'General', targetEmpresa]
          )
          : await pool.query(
            'INSERT INTO empleados (nombre, area, empresa) VALUES ($1, $2, $3) RETURNING id',
            [targetPersonal.trim(), area || 'General', targetEmpresa]
          );
        targetEmpleadoId = empNew.rows[0].id;
      }
    }

    const calculatedEstadoId = estado_id || (targetEmpleadoId ? 2 : 1);
    const targetTipoEquipoId = tipo_equipo_id ? parseInt(tipo_equipo_id, 10) : 1;
    const jsonExtra = especificaciones_extra ? JSON.stringify(especificaciones_extra) : '{}';
    const bitLocker = normalizeBitLocker({ bitlocker_habilitado, bitlocker_identificador, bitlocker_clave });
    const categoryValues = categoryValuesFromRequest(atributos_categoria, {
      hostname, marca, modelo, serial, so, cpu, ram_capacidad, disco_capacidad,
      gpu_tipo, gpu_modelo, estado_fisico, mac_wifi, uso_recomendado, observaciones
    });

    const query = `
      INSERT INTO equipos (
        item, personal_asignado, empleado_id, estado_id, tipo_equipo_id, empresa, ciudad, area, hostname,
        marca, modelo, serial, so, cpu, ram_capacidad, disco_capacidad,
        gpu_tipo, gpu_modelo, estado_fisico, mac_wifi, uso_recomendado, observaciones,
        bitlocker_habilitado, bitlocker_identificador, bitlocker_clave, especificaciones_extra
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26)
      RETURNING *;
    `;

    const values = [
      item ? parseInt(item, 10) : null, targetPersonal, targetEmpleadoId, calculatedEstadoId, targetTipoEquipoId, targetEmpresa, ciudad, area, categoryValues.hostname,
      categoryValues.marca, categoryValues.modelo, categoryValues.serial, categoryValues.so, categoryValues.cpu, categoryValues.ram_capacidad, categoryValues.disco_capacidad,
      categoryValues.gpu_tipo, categoryValues.gpu_modelo, categoryValues.estado_fisico, categoryValues.mac_wifi, categoryValues.uso_recomendado, categoryValues.observaciones,
      bitLocker.enabled, bitLocker.identificador, bitLocker.clave, jsonExtra
    ];

    const result = await pool.query(query, values);
    await saveCategoryAttributes(pool, targetTipoEquipoId, result.rows[0].id, categoryValues);
    await syncEquipmentDomainTables(pool, result.rows[0]);
    res.status(201).json(await attachCategoryAttributes(pool, result.rows[0]));
  } catch (err) {
    console.error('Error al crear equipo:', err);
    res.status(500).json({ error: 'Error al guardar el equipo' });
  }
});

// Importar equipos desde Excel/CSV con escudo anti-duplicados (Protegido)
router.post('/import', authenticateToken, authorizeRoles('admin', 'supervisor'), upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No se ha adjuntado ningún archivo Excel o CSV' });
  }

  const updateExisting = String(req.body?.modoDuplicados || '').toLowerCase() === 'actualizar';
  const client = await pool.connect();

  try {
    const records = parseExcelBuffer(req.file.buffer);
    const existingResult = await client.query('SELECT id, serial, hostname, mac_wifi FROM equipos');
    const { accepted, duplicates, skippedInvalid } = analyzeImportDuplicates(records, existingResult.rows);

    const tiposResult = await client.query('SELECT id, nombre FROM tipos_equipo');
    const tipoByName = new Map(tiposResult.rows.map(t => [t.nombre.trim().toLowerCase(), t.id]));

    const estadosResult = await client.query('SELECT id, nombre FROM estados_equipo');
    const estadoByName = new Map(estadosResult.rows.map(e => [e.nombre.trim().toLowerCase(), e.id]));

    await client.query('BEGIN');

    let insertedCount = 0;
    let updatedCount = 0;
    let computoCount = 0;
    let miscelaneosCount = 0;
    const omittedDuplicates = [];

    const employeeCatalog = await client.query(`
      SELECT e.id, e.nombre, e.email, e.role,
             EXISTS (SELECT 1 FROM usuarios u WHERE u.empleado_id = e.id) AS has_account
      FROM empleados e
      ORDER BY CASE WHEN EXISTS (SELECT 1 FROM usuarios u WHERE u.empleado_id = e.id) THEN 0 ELSE 1 END,
               CASE WHEN e.email IS NOT NULL AND TRIM(e.email) <> '' THEN 0 ELSE 1 END,
               CASE WHEN COALESCE(e.role, 'cliente') = 'cliente' THEN 0 ELSE 1 END, e.id
    `);
    const employeeCache = employeeCatalog.rows;
    const companyCatalog = await client.query(`
      SELECT DISTINCT ce.nombre, ce.acronimo, ca.alias_key
      FROM catalogos_empresas ce
      LEFT JOIN catalogos_empresas_alias ca ON ca.empresa_id = ce.id
    `);
    const canonicalCompany = (value) => {
      const key = normalizeEmployeeIdentity(value);
      if (!key) return null;
      const match = companyCatalog.rows.find(company =>
        normalizeEmployeeIdentity(company.nombre) === key ||
        normalizeEmployeeIdentity(company.acronimo) === key ||
        normalizeEmployeeIdentity(company.alias_key) === key
      );
      return match?.nombre || value.trim();
    };

    const resolveEmployee = async (personalAsignado, area, empresa, email) => {
      const pAsignado = personalAsignado ? personalAsignado.trim() : null;
      if (!pAsignado || pAsignado === 'No asignado' || pAsignado === 'SIN ASIGNAR') {
        return { empId: null, pAsignado: null };
      }
      const cleanEmail = String(email || '').trim().toLowerCase();
      const matchedEmployee = (cleanEmail && employeeCache.find(employee =>
        String(employee.email || '').trim().toLowerCase() === cleanEmail
      )) || employeeCache.find(employee =>
        normalizeEmployeeIdentity(employee.nombre) === normalizeEmployeeIdentity(pAsignado)
      );
      if (matchedEmployee) {
        return { empId: matchedEmployee.id, pAsignado: matchedEmployee.nombre };
      }
      // Keep an unverified, email-less assignee on the equipment only; do not add it
      // to the authoritative employee directory as a new person.
      if (!cleanEmail) return { empId: null, pAsignado };

      const companyName = canonicalCompany(empresa) || 'ITZ OIL & GAS';
      const empNew = await client.query(
        'INSERT INTO empleados (nombre, email, area, empresa) VALUES ($1, $2, $3, $4) RETURNING id, nombre, email, role',
        [pAsignado, cleanEmail, area || 'General', companyName]
      );
      employeeCache.push(empNew.rows[0]);
      return { empId: empNew.rows[0].id, pAsignado: empNew.rows[0].nombre };
    };

    const resolveRecordFields = async (record) => {
      const { empId, pAsignado } = await resolveEmployee(record.personal_asignado, record.area, record.empresa, record.email);
      let stId = empId || pAsignado ? 2 : 1;
      if (record.estado && estadoByName.has(record.estado.trim().toLowerCase())) {
        stId = estadoByName.get(record.estado.trim().toLowerCase());
      }
      let targetTipoEquipoId = record.tipo_equipo_id ? parseInt(record.tipo_equipo_id, 10) : null;
      if (!targetTipoEquipoId && record.tipo_equipo && tipoByName.has(record.tipo_equipo.trim().toLowerCase())) {
        targetTipoEquipoId = tipoByName.get(record.tipo_equipo.trim().toLowerCase());
      }
      if (!targetTipoEquipoId) {
        const autoClass = classifyEquipmentDomain(record);
        if (autoClass.dominio === 'computo') {
          targetTipoEquipoId = autoClass.subtipo === 'NAS / Almacenamiento' ? 6 : 1;
        } else if (autoClass.subtipo && tipoByName.has(autoClass.subtipo.toLowerCase())) {
          targetTipoEquipoId = tipoByName.get(autoClass.subtipo.toLowerCase());
        } else {
          targetTipoEquipoId = 5; // Periféricos y Accesorios por defecto para misceláneos sin tipo
        }
      }

      let bitLocker = { enabled: false, identificador: null, clave: null };
      try {
        bitLocker = normalizeBitLocker(record);
      } catch (_) {
        // Si el archivo trae notas de texto en lugar de claves válidas, no abortar toda la importación.
      }

      return {
        item: record.item ? parseInt(record.item, 10) || null : null,
        pAsignado,
        empId,
        stId,
        targetTipoEquipoId,
        empresa: canonicalCompany(record.empresa) || null,
        ciudad: record.ciudad || null,
        area: record.area || null,
        hostname: record.hostname || null,
        marca: record.marca || null,
        modelo: record.modelo || null,
        serial: record.serial || null,
        so: record.so || null,
        cpu: record.cpu || null,
        ram_capacidad: record.ram_capacidad || null,
        disco_capacidad: record.disco_capacidad || null,
        gpu_tipo: normalizeGpuTipo(record.gpu_tipo),
        gpu_modelo: record.gpu_modelo || null,
        estado_fisico: normalizeEstadoFisico(record.estado_fisico),
        mac_wifi: record.mac_wifi || null,
        uso_recomendado: record.uso_recomendado || null,
        observaciones: record.observaciones || null,
        bitLocker
      };
    };

    const ensureBajaRecordForImport = async (equipoId, f) => {
      if (Number(f.stId) !== 4) return;
      await client.query(`
        CREATE TABLE IF NOT EXISTS bajas_equipos (
          id SERIAL PRIMARY KEY,
          codigo_formato VARCHAR(50) DEFAULT 'R3PTI1',
          equipo_id INT REFERENCES equipos(id) ON DELETE CASCADE,
          motivo VARCHAR(200) NOT NULL,
          observaciones TEXT,
          imagenes_evidencia JSONB DEFAULT '[]',
          solicitante_nombre VARCHAR(150),
          solicitante_cargo VARCHAR(100),
          firma_solicita TEXT,
          autoriza_nombre VARCHAR(150),
          autoriza_cargo VARCHAR(100),
          firma_autoriza TEXT,
          ciudad VARCHAR(150) DEFAULT 'San Francisco de Campeche, Campeche',
          fecha_baja TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          restaurado_at TIMESTAMP,
          restaurado_por VARCHAR(150),
          motivo_restauracion TEXT,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        ALTER TABLE bajas_equipos ADD COLUMN IF NOT EXISTS restaurado_at TIMESTAMP;
        ALTER TABLE bajas_equipos ALTER COLUMN firma_autoriza DROP NOT NULL;
      `);
      const existingBaja = await client.query(
        'SELECT id FROM bajas_equipos WHERE equipo_id = $1 AND restaurado_at IS NULL LIMIT 1',
        [equipoId]
      );
      if (existingBaja.rows.length > 0) return;
      const motivo = String(f.estado_fisico || 'Baja registrada desde importación').slice(0, 200);
      await client.query(`
        INSERT INTO bajas_equipos (
          codigo_formato, equipo_id, motivo, observaciones,
          solicitante_nombre, solicitante_cargo, autoriza_nombre, autoriza_cargo, firma_autoriza, ciudad
        ) VALUES ('R3PTI1', $1, $2, $3, $4, 'Soporte Técnico TI', 'Sistema / Importación', 'Jefe de TI', '', $5)
      `, [
        equipoId,
        motivo,
        f.observaciones || 'Importado en estado Baja',
        req.user?.nombre || req.user?.username || 'Importación Excel/CSV',
        f.ciudad || 'YL'
      ]);
    };

    for (const { record } of accepted) {
      const f = await resolveRecordFields(record);
      const insertQuery = `
        INSERT INTO equipos (
          item, personal_asignado, empleado_id, estado_id, tipo_equipo_id, empresa, ciudad, area, hostname,
          marca, modelo, serial, so, cpu, ram_capacidad, disco_capacidad,
          gpu_tipo, gpu_modelo, estado_fisico, mac_wifi, uso_recomendado, observaciones,
          bitlocker_habilitado, bitlocker_identificador, bitlocker_clave
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25)
        RETURNING id;
      `;
      const values = [
        f.item, f.pAsignado, f.empId, f.stId, f.targetTipoEquipoId, f.empresa, f.ciudad, f.area, f.hostname,
        f.marca, f.modelo, f.serial, f.so, f.cpu, f.ram_capacidad, f.disco_capacidad,
        f.gpu_tipo, f.gpu_modelo, f.estado_fisico, f.mac_wifi, f.uso_recomendado, f.observaciones,
        f.bitLocker.enabled, f.bitLocker.identificador, f.bitLocker.clave
      ];
      const inserted = await client.query(insertQuery, values);
      await saveCategoryAttributes(client, f.targetTipoEquipoId, inserted.rows[0].id, f);
      await ensureBajaRecordForImport(inserted.rows[0].id, f);
      const cls = await syncEquipmentDomainTables(client, { ...f, id: inserted.rows[0].id, tipo_equipo_id: f.targetTipoEquipoId, estado_id: f.stId, bitlocker_habilitado: f.bitLocker.enabled, bitlocker_identificador: f.bitLocker.identificador, bitlocker_clave: f.bitLocker.clave }, { tipo_equipo: record.tipo_equipo });
      if (cls.dominio === 'computo') computoCount++;
      else miscelaneosCount++;
      insertedCount++;
    }

    for (const dup of duplicates) {
      if (updateExisting && dup.origen === 'bd' && dup.matchedId && dup.record) {
        const f = await resolveRecordFields(dup.record);
        const updateQuery = `
          UPDATE equipos SET
            item = COALESCE($1, item),
            personal_asignado = COALESCE($2, personal_asignado),
            empleado_id = COALESCE($3, empleado_id),
            estado_id = COALESCE($4, estado_id),
            tipo_equipo_id = COALESCE($5, tipo_equipo_id),
            empresa = COALESCE($6, empresa),
            ciudad = COALESCE($7, ciudad),
            area = COALESCE($8, area),
            hostname = COALESCE($9, hostname),
            marca = COALESCE($10, marca),
            modelo = COALESCE($11, modelo),
            so = COALESCE($12, so),
            cpu = COALESCE($13, cpu),
            ram_capacidad = COALESCE($14, ram_capacidad),
            disco_capacidad = COALESCE($15, disco_capacidad),
            gpu_tipo = COALESCE($16, gpu_tipo),
            gpu_modelo = COALESCE($17, gpu_modelo),
            estado_fisico = COALESCE($18, estado_fisico),
            mac_wifi = COALESCE($19, mac_wifi),
            uso_recomendado = COALESCE($20, uso_recomendado),
            observaciones = COALESCE($21, observaciones),
            bitlocker_habilitado = CASE WHEN $22::boolean THEN TRUE ELSE bitlocker_habilitado END,
            bitlocker_identificador = COALESCE($23, bitlocker_identificador),
            bitlocker_clave = COALESCE($24, bitlocker_clave),
            updated_at = CURRENT_TIMESTAMP
          WHERE id = $25
          RETURNING *;
        `;
        const updatedRes = await client.query(updateQuery, [
          f.item, f.pAsignado, f.empId, f.stId, f.targetTipoEquipoId,
          f.empresa, f.ciudad, f.area, f.hostname, f.marca, f.modelo,
          f.so, f.cpu, f.ram_capacidad, f.disco_capacidad, f.gpu_tipo,
          f.gpu_modelo, f.estado_fisico, f.mac_wifi, f.uso_recomendado,
          f.observaciones, f.bitLocker.enabled, f.bitLocker.identificador,
          f.bitLocker.clave, dup.matchedId
        ]);
        const updatedRow = updatedRes.rows[0];
        await saveCategoryAttributes(client, updatedRow.tipo_equipo_id || f.targetTipoEquipoId, dup.matchedId, updatedRow);
        await ensureBajaRecordForImport(dup.matchedId, f);
        const cls = await syncEquipmentDomainTables(client, updatedRow, { tipo_equipo: dup.record.tipo_equipo });
        if (cls.dominio === 'computo') computoCount++;
        else miscelaneosCount++;
        updatedCount++;
      } else {
        omittedDuplicates.push({
          fila: dup.fila,
          serial: dup.serial,
          hostname: dup.hostname,
          origen: dup.origen,
          motivo: dup.motivo
        });
      }
    }

    await client.query('COMMIT');

    res.json({
      message: 'Importación realizada con escudo anti-duplicados',
      totalProcesados: records.length,
      insertados: insertedCount,
      actualizados: updatedCount,
      omitidosDuplicados: omittedDuplicates.length,
      omitidosInvalidos: skippedInvalid.length,
      clasificacion: {
        computo: computoCount,
        miscelaneos: miscelaneosCount
      },
      duplicadosDetalle: omittedDuplicates.slice(0, 100)
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Error al procesar archivo Excel:', err);
    res.status(500).json({ error: 'Error al procesar e importar la hoja de Excel' });
  } finally {
    client.release();
  }
});

// Editar equipo (Protegido)
router.put('/:id', authenticateToken, authorizeRoles('admin', 'supervisor'), async (req, res) => {
  try {
    const { id } = req.params;
    const {
      item, personal_asignado, empleado_id, estado_id, tipo_equipo_id, empresa, ciudad, area, hostname,
      marca, modelo, serial, so, cpu, ram_capacidad, disco_capacidad,
      gpu_tipo, gpu_modelo, estado_fisico, mac_wifi, uso_recomendado, observaciones,
      bitlocker_habilitado, bitlocker_identificador, bitlocker_clave, especificaciones_extra, atributos_categoria
    } = req.body;

    let targetEmpleadoId = empleado_id || null;
    let targetPersonal = personal_asignado || null;

    if (targetEmpleadoId) {
      const empRes = await pool.query('SELECT nombre FROM empleados WHERE id = $1', [targetEmpleadoId]);
      if (empRes.rows.length > 0) {
        targetPersonal = empRes.rows[0].nombre;
      }
    } else if (targetPersonal && targetPersonal.trim() && targetPersonal !== 'No asignado') {
      const empFind = await pool.query('SELECT nombre, id FROM empleados WHERE LOWER(TRIM(nombre)) = LOWER(TRIM($1))', [targetPersonal.trim()]);
      if (empFind.rows.length > 0) {
        targetEmpleadoId = empFind.rows[0].id;
      }
    }

    const calculatedEstadoId = estado_id || (targetEmpleadoId ? 2 : 1);
    const targetTipoEquipoId = tipo_equipo_id ? parseInt(tipo_equipo_id, 10) : 1;
    const jsonExtra = especificaciones_extra ? JSON.stringify(especificaciones_extra) : '{}';
    const bitLocker = normalizeBitLocker({ bitlocker_habilitado, bitlocker_identificador, bitlocker_clave });
    const categoryValues = categoryValuesFromRequest(atributos_categoria, {
      hostname, marca, modelo, serial, so, cpu, ram_capacidad, disco_capacidad,
      gpu_tipo, gpu_modelo, estado_fisico, mac_wifi, uso_recomendado, observaciones
    });

    const query = `
      UPDATE equipos SET
        item = $1, personal_asignado = $2, empleado_id = $3, estado_id = $4, tipo_equipo_id = $5, empresa = $6, ciudad = $7, area = $8, hostname = $9,
        marca = $10, modelo = $11, serial = $12, so = $13, cpu = $14, ram_capacidad = $15, disco_capacidad = $16,
        gpu_tipo = $17, gpu_modelo = $18, estado_fisico = $19, mac_wifi = $20, uso_recomendado = $21, observaciones = $22,
        bitlocker_habilitado = $23, bitlocker_identificador = $24, bitlocker_clave = $25,
        especificaciones_extra = $26, updated_at = CURRENT_TIMESTAMP
      WHERE id = $27
      RETURNING *;
    `;

    const values = [
      item ? parseInt(item, 10) : null, targetPersonal, targetEmpleadoId, calculatedEstadoId, targetTipoEquipoId, empresa, ciudad, area, categoryValues.hostname,
      categoryValues.marca, categoryValues.modelo, categoryValues.serial, categoryValues.so, categoryValues.cpu, categoryValues.ram_capacidad, categoryValues.disco_capacidad,
      categoryValues.gpu_tipo, categoryValues.gpu_modelo, categoryValues.estado_fisico, categoryValues.mac_wifi, categoryValues.uso_recomendado, categoryValues.observaciones,
      bitLocker.enabled, bitLocker.identificador, bitLocker.clave, jsonExtra, id
    ];

    const result = await pool.query(query, values);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Equipo no encontrado' });
    }

    const updatedEquipo = result.rows[0];
    await saveCategoryAttributes(pool, targetTipoEquipoId, updatedEquipo.id, categoryValues);
    await syncEquipmentDomainTables(pool, updatedEquipo);

    // Registrar en asignaciones si el equipo fue asignado a un empleado
    if (targetEmpleadoId) {
      try {
        await pool.query(`
          INSERT INTO asignaciones (equipo_id, empleado_id, tipo_movimiento, motivo, usuario_id, observaciones)
          VALUES ($1, $2, 'asignacion', 'Asignación de equipo', $3, 'Actualización de inventario')
        `, [id, targetEmpleadoId, req.user ? req.user.id : null]);
        await pool.query(`
          INSERT INTO historial_asignaciones (equipo_id, empleado_id, tipo_movimiento, motivo, usuario_id, observaciones)
          VALUES ($1, $2, 'asignacion', 'Asignación de equipo', $3, 'Actualización de inventario')
        `, [id, targetEmpleadoId, req.user ? req.user.id : null]);
      } catch (e) {
        console.error('Error al registrar en asignaciones desde PUT:', e);
      }
    }

    res.json(await attachCategoryAttributes(pool, updatedEquipo));
  } catch (err) {
    console.error('Error al actualizar equipo:', err);
    res.status(500).json({ error: 'Error al actualizar información del equipo' });
  }
});

// Eliminar equipo (Protegido)
router.delete('/:id', authenticateToken, authorizeRoles('admin', 'supervisor'), async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('DELETE FROM equipos WHERE id = $1 RETURNING *', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Equipo no encontrado' });
    }
    res.json({ message: 'Equipo eliminado correctamente', equipo: result.rows[0] });
  } catch (err) {
    console.error('Error al eliminar equipo:', err);
    res.status(500).json({ error: 'Error al eliminar el equipo' });
  }
});

module.exports = router;
