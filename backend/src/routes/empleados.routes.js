const express = require('express');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const pool = require('../config/db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');
const { config: entraConfig, directoryPerson, UUID: ENTRA_UUID } = require('../services/entra-directory.service');
const { buildEmployeesWorkbook } = require('../services/excel.service');
const {
  COMPANY_ALIAS_FALLBACKS,
  cleanupDuplicateThreeLetterCompanies,
  cleanupDuplicateEmployees
} = require('../services/employee-dedup.service');

const router = express.Router();
const ACCESS_ROLES = ['cliente', 'tecnico', 'supervisor', 'admin'];

router.get('/:id/identidades-entra', authenticateToken, authorizeRoles('admin'), async (req, res) => {
  const employeeId = Number(req.params.id);
  if (!Number.isSafeInteger(employeeId) || employeeId <= 0) return res.status(400).json({ error: 'Empleado inválido.' });
  try {
    const { rows } = await pool.query(`SELECT i.object_id,i.es_principal,
      array_remove(array_agg(c.email ORDER BY c.id),NULL) AS correos
      FROM entra_identidades i LEFT JOIN empleados_correos c ON c.empleado_id=i.empleado_id
      WHERE i.empleado_id=$1 GROUP BY i.object_id,i.es_principal ORDER BY i.es_principal DESC,i.object_id`, [employeeId]);
    res.json(rows);
  } catch { res.status(500).json({ error: 'No fue posible consultar las identidades.' }); }
});

router.post('/:id/identidades-entra', authenticateToken, authorizeRoles('admin'), async (req, res) => {
  const employeeId = Number(req.params.id), objectId = String(req.body?.object_id || '').toLowerCase();
  if (!Number.isSafeInteger(employeeId) || employeeId <= 0 || !ENTRA_UUID.test(objectId)) return res.status(400).json({ error: 'Empleado o identidad inválidos.' });
  let client;
  try {
    let profile = null;
    try { profile = await directoryPerson(objectId); }
    catch (error) { if (error.status !== 503) throw error; }
    client = await pool.connect();
    await client.query('BEGIN');
    const protectedReason = await getProtectedEmployeeReason(client, employeeId, req.user);
    if (protectedReason) throw Object.assign(new Error(protectedReason), { status: 403 });
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`entra:${entraConfig().tenantId}:${objectId}`]);
    const employee = await client.query('SELECT id,estado FROM empleados WHERE id=$1 FOR UPDATE', [employeeId]);
    if (!employee.rows[0] || employee.rows[0].estado !== 'activo') throw Object.assign(new Error('Empleado no encontrado o inactivo.'), { status: 404 });
    const existing = await client.query('SELECT empleado_id FROM entra_identidades WHERE tenant_id=$1 AND object_id=$2 FOR UPDATE', [entraConfig().tenantId, objectId]);
    if (existing.rows[0]) throw Object.assign(new Error(Number(existing.rows[0].empleado_id) === employeeId
      ? 'Esta identidad ya está vinculada.' : 'La identidad ya pertenece a otra ficha. Es necesario conciliar su historial antes de unirlas.'), { status: 409 });
    const previous = await client.query('SELECT 1 FROM entra_identidades WHERE empleado_id=$1 LIMIT 1', [employeeId]);
    await client.query('INSERT INTO entra_identidades(tenant_id,object_id,empleado_id,es_principal) VALUES($1,$2,$3,$4)',
      [entraConfig().tenantId, objectId, employeeId, previous.rowCount === 0]);
    if (profile?.email) {
      const collision = await client.query('SELECT empleado_id FROM empleados_correos WHERE lower(trim(email))=$1', [profile.email]);
      if (collision.rows[0] && Number(collision.rows[0].empleado_id) !== employeeId) throw Object.assign(new Error('El correo pertenece a otra ficha; revisa el historial antes de vincular.'), { status: 409 });
      if (!collision.rows[0]) await client.query(`INSERT INTO empleados_correos(empleado_id,email,tipo,es_principal,origen)
        VALUES($1,$2,'alias',FALSE,'entra')`, [employeeId, profile.email]);
    }
    await client.query(`INSERT INTO entra_vinculos_auditoria(tenant_id,object_id,empleado_id,actor_usuario_id,accion)
      VALUES($1,$2,$3,$4,$5)`, [entraConfig().tenantId,objectId,employeeId,req.user.id,profile ? 'vincular' : 'vincular_sin_graph']);
    await client.query('COMMIT');
    res.status(201).json({ object_id:objectId, empleado_id:employeeId, es_principal:previous.rowCount === 0 });
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    res.status(error.status || (error.code === '23505' ? 409 : 500)).json({
      error:error.status ? error.message : error.code === '23505' ? 'La identidad o el correo ya está vinculado a otra ficha.' : 'No fue posible vincular la identidad.' });
  } finally { client?.release(); }
});

function accessRole(value) {
  return ACCESS_ROLES.includes(value) ? value : 'cliente';
}

function createBadRequestError(message) {
  return Object.assign(new Error(message), { status: 400 });
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function hasEmployeeEmailsTable(dbClient) {
  const res = await dbClient.query("SELECT to_regclass('public.empleados_correos') AS tbl");
  return Boolean(res.rows[0]?.tbl);
}

function normalizeExtraEmailsInput(rawList, primaryNormalized) {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set(primaryNormalized ? [primaryNormalized] : []);
  const items = [];
  for (const entry of rawList) {
    const rawEmail = typeof entry === 'string' ? entry : entry?.email;
    const cleaned = rawEmail ? String(rawEmail).trim().toLowerCase() : '';
    if (!cleaned) continue;
    if (!EMAIL_RE.test(cleaned)) {
      throw createBadRequestError(`El formato del correo "${cleaned}" no es válido`);
    }
    if (seen.has(cleaned)) continue;
    seen.add(cleaned);
    items.push({
      email: cleaned,
      tipo: typeof entry === 'object' && entry?.tipo ? String(entry.tipo).slice(0, 30) : 'alias',
      origen: typeof entry === 'object' && entry?.origen ? String(entry.origen).slice(0, 30) : 'manual'
    });
  }
  return items;
}

async function validateEmployeeEmail(dbClient, email, excludeEmployeeId = null) {
  const normalized = email ? String(email).trim().toLowerCase() : '';
  if (!normalized) return null;
  if (!EMAIL_RE.test(normalized)) {
    throw createBadRequestError('El formato del correo electrónico no es válido');
  }
  const dup = await dbClient.query(
    `SELECT id FROM empleados
     WHERE estado != 'inactivo'
       AND LOWER(TRIM(COALESCE(email, ''))) = $1
       AND id <> COALESCE($2, 0)
     LIMIT 1`,
    [normalized, excludeEmployeeId]
  );
  if (dup.rows.length) {
    throw createBadRequestError('Ya existe otro empleado activo registrado con ese correo electrónico');
  }
  return normalized;
}

async function syncEmployeeEmailsList(dbClient, employeeId, primaryEmail, extraEmails = []) {
  if (!(await hasEmployeeEmailsTable(dbClient))) return [];

  const desired = [];
  if (primaryEmail) {
    desired.push({ email: primaryEmail, tipo: 'principal', es_principal: true, origen: 'manual' });
  }
  for (const item of extraEmails) {
    desired.push({ email: item.email, tipo: item.tipo || 'alias', es_principal: false, origen: item.origen || 'manual' });
  }

  const allEmails = desired.map((d) => d.email);
  if (allEmails.length > 0) {
    const conflict = await dbClient.query(
      `SELECT ec.email, e.nombre
       FROM empleados_correos ec
       JOIN empleados e ON e.id = ec.empleado_id
       WHERE LOWER(TRIM(ec.email)) = ANY($1::text[])
         AND ec.empleado_id <> $2
       LIMIT 1`,
      [allEmails, employeeId]
    );
    if (conflict.rows.length) {
      throw createBadRequestError(`El correo "${conflict.rows[0].email}" ya está vinculado a ${conflict.rows[0].nombre}`);
    }
  }

  const existingRes = await dbClient.query(
    'SELECT id, LOWER(TRIM(email)) AS email, origen FROM empleados_correos WHERE empleado_id = $1',
    [employeeId]
  );
  const existingByEmail = new Map(existingRes.rows.map((r) => [r.email, r]));
  const desiredSet = new Set(allEmails);

  for (const row of existingRes.rows) {
    if (!desiredSet.has(row.email) && row.origen !== 'entra') {
      await dbClient.query('DELETE FROM empleados_correos WHERE id = $1', [row.id]);
    }
  }

  // Clear principal flag first to satisfy ux_empleados_correos_principal when swapping
  await dbClient.query('UPDATE empleados_correos SET es_principal = FALSE WHERE empleado_id = $1 AND es_principal = TRUE', [employeeId]);

  for (const item of desired) {
    const existing = existingByEmail.get(item.email);
    if (existing) {
      await dbClient.query(
        `UPDATE empleados_correos
         SET es_principal = $1,
             tipo = CASE WHEN $1 THEN 'principal' ELSE COALESCE(NULLIF(tipo, 'principal'), 'alias') END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2`,
        [item.es_principal, existing.id]
      );
    } else {
      await dbClient.query(
        `INSERT INTO empleados_correos (empleado_id, email, tipo, es_principal, origen)
         VALUES ($1, $2, $3, $4, $5)`,
        [employeeId, item.email, item.tipo, item.es_principal, item.origen]
      );
    }
  }

  const finalRes = await dbClient.query(
    `SELECT id, email, tipo, es_principal, origen
     FROM empleados_correos
     WHERE empleado_id = $1
     ORDER BY es_principal DESC, id ASC`,
    [employeeId]
  );
  return finalRes.rows;
}

async function getProtectedEmployeeReason(dbClient, employeeId, currentUser) {
  const res = await dbClient.query(
    'SELECT e.id, u.id AS usuario_id, u.username FROM empleados e LEFT JOIN usuarios u ON u.empleado_id = e.id WHERE e.id = $1',
    [employeeId]
  );
  const row = res.rows[0];
  if (!row) return null;
  if (row.username === 'postgres') {
    return 'La cuenta maestra del sistema (postgres) está protegida y no puede editarse ni desactivarse.';
  }
  if (currentUser?.empleado_id && Number(row.id) === Number(currentUser.empleado_id)) {
    return 'No puedes editar ni desactivar tu propia cuenta en la sesión actual.';
  }
  return null;
}

async function syncAccessAccount(client, employee, { username, password, role }) {
  const selectedRole = accessRole(role);
  const existingResult = await client.query('SELECT * FROM usuarios WHERE empleado_id = $1 LIMIT 1', [employee.id]);
  const existing = existingResult.rows[0];

  // Los clientes se provisionan al iniciar sesión con Microsoft Entra.
  if (selectedRole === 'cliente' && !existing) return;

  const trimmedEmail = employee.email ? String(employee.email).trim().toLowerCase() : '';
  const trimmedUsername = username ? String(username).trim() : '';

  if (!existing && !trimmedEmail && (!trimmedUsername || !password)) {
    throw createBadRequestError('Ingresa el correo corporativo (Entra ID) o usuario y contraseña para técnico o administrador');
  }

  let finalUsername = trimmedUsername || existing?.username;
  if (!finalUsername && trimmedEmail) {
    const baseUser = trimmedEmail.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 35) || `ti_${employee.id}`;
    const taken = await client.query('SELECT id FROM usuarios WHERE username = $1 LIMIT 1', [baseUser]);
    finalUsername = taken.rows.length ? `${baseUser.slice(0, 35)}_${employee.id}` : baseUser;
  }
  if (!finalUsername) throw createBadRequestError('El usuario o correo corporativo es obligatorio');
  const duplicate = await client.query('SELECT id FROM usuarios WHERE username = $1 AND id <> COALESCE($2, 0)', [finalUsername, existing?.id || null]);
  if (duplicate.rows.length) throw createBadRequestError('El nombre de usuario ya está registrado');

  const passwordHash = password
    ? await bcrypt.hash(password, 10)
    : existing?.password_hash || await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
  if (existing) {
    await client.query(`UPDATE usuarios
      SET nombre = $1, username = $2, email = $3, role = $4, password_hash = $5
      WHERE id = $6`, [employee.nombre, finalUsername, employee.email || null, selectedRole, passwordHash, existing.id]);
  } else {
    await client.query(`INSERT INTO usuarios (nombre, username, email, password_hash, role, empleado_id)
      VALUES ($1, $2, $3, $4, $5, $6)`, [employee.nombre, finalUsername, employee.email || null, passwordHash, selectedRole, employee.id]);
  }
}
const uploadCsv = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    const valid = file.originalname.toLowerCase().endsWith('.csv');
    callback(valid ? null : new Error('Sólo se permiten archivos .csv'), valid);
  }
});

async function getCompanyForEmployee(companyName) {
  const requestedName = (companyName || '').trim() || 'ITZ OIL & GAS';
  const aliasKey = normalizePersonKey(requestedName);
  const canonicalKey = normalizePersonKey(COMPANY_ALIAS_FALLBACKS[aliasKey] || requestedName);
  let result;
  try {
    result = await pool.query(
      `SELECT DISTINCT ce.nombre
       FROM catalogos_empresas ce
       LEFT JOIN catalogos_empresas_alias ca ON ca.empresa_id = ce.id
       WHERE lower(regexp_replace(trim(ce.nombre), '\\s+', ' ', 'g')) IN ($1, $2)
          OR lower(trim(COALESCE(ce.acronimo, ''))) IN ($1, $2)
          OR ca.alias_key IN ($1, $2)
       ORDER BY ce.nombre
       LIMIT 2`,
      [aliasKey, canonicalKey]
    );
  } catch (err) {
    if (err?.code !== '42P01' && err?.code !== '42703') throw err;
    result = await pool.query(
      `SELECT nombre
       FROM catalogos_empresas
       WHERE lower(regexp_replace(trim(nombre), '\\s+', ' ', 'g')) IN ($1, $2)
       ORDER BY nombre
       LIMIT 2`,
      [aliasKey, canonicalKey]
    );
  }
  if (result.rows.length === 1) return result.rows[0].nombre;
  if (result.rows.length > 1) {
    throw Object.assign(new Error(`La empresa "${requestedName}" coincide con más de un registro del catálogo`), { status: 409 });
  }
  if (COMPANY_ALIAS_FALLBACKS[aliasKey]) return COMPANY_ALIAS_FALLBACKS[aliasKey];
  throw Object.assign(new Error(`La empresa "${requestedName}" no está en el catálogo; regístrala o agrega su alias antes de importar`), { status: 400 });
}

async function getOrCreateBaseId(client, baseName) {
  const trimmed = String(baseName || '').trim();
  if (!trimmed) return null;
  const existing = await client.query(
    'SELECT id FROM catalogos_bases WHERE LOWER(TRIM(nombre)) = LOWER(TRIM($1)) LIMIT 1',
    [trimmed]
  );
  if (existing.rows.length) return existing.rows[0].id;
  const inserted = await client.query(
    'INSERT INTO catalogos_bases (nombre) VALUES ($1) ON CONFLICT (nombre) DO UPDATE SET nombre = EXCLUDED.nombre RETURNING id',
    [trimmed]
  );
  return inserted.rows[0]?.id || null;
}

function parseCsv(text) {
  const rows = [];
  let row = [], value = '', quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"' && text[i + 1] === '"' && quoted) { value += '"'; i += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === ',' && !quoted) { row.push(value.trim()); value = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(value.trim());
      if (row.some(cell => cell)) rows.push(row);
      row = []; value = '';
    } else value += char;
  }
  row.push(value.trim());
  if (row.some(cell => cell)) rows.push(row);
  return rows;
}

const normalizeHeader = (value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const normalizePersonKey = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
const preferredDirectoryName = (currentName, directoryName) => {
  const current = String(currentName || '').replace(/\s+/g, ' ').trim();
  const incoming = String(directoryName || '').replace(/\s+/g, ' ').trim();
  if (!current) return incoming;
  const currentParts = normalizePersonKey(current).split(' ').filter(Boolean).length;
  const incomingParts = normalizePersonKey(incoming).split(' ').filter(Boolean).length;
  return incomingParts >= currentParts ? incoming : current;
};
const compatibleDirectoryName = (left, right) => {
  const leftParts = new Set(normalizePersonKey(left).split(' ').filter(Boolean));
  const rightParts = new Set(normalizePersonKey(right).split(' ').filter(Boolean));
  if (!leftParts.size || !rightParts.size) return false;
  return [...leftParts].every(part => rightParts.has(part)) || [...rightParts].every(part => leftParts.has(part));
};

// Listar empleados (Protegido)
// El personal técnico necesita consultar el directorio para asignar o reasignar
// un equipo desde la ficha abierta mediante QR. La administración del directorio
// sigue siendo exclusiva de administradores.
router.get('/', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    const { q } = req.query;
    const hasCorreos = await hasEmployeeEmailsTable(pool);
    const correosSelect = hasCorreos
      ? `, COALESCE((
          SELECT json_agg(json_build_object(
            'id', ec.id,
            'email', ec.email,
            'tipo', ec.tipo,
            'es_principal', ec.es_principal,
            'origen', ec.origen
          ) ORDER BY ec.es_principal DESC, ec.id ASC)
          FROM empleados_correos ec
          WHERE ec.empleado_id = e.id
        ), '[]'::json) AS correos`
      : `, '[]'::json AS correos`;
    let query = `
      SELECT e.*, account.username, (account.id IS NOT NULL) AS tiene_acceso${correosSelect}
      FROM empleados e
      -- Un empleado puede conservar cuentas históricas mientras se corrige el
      -- padrón. Elegimos una sola cuenta representativa para que el catálogo
      -- no multiplique visualmente a la persona ni cambie su historial.
      LEFT JOIN LATERAL (
        SELECT u.id, u.username
        FROM usuarios u
        WHERE u.empleado_id = e.id
        ORDER BY CASE WHEN u.role = e.role THEN 0 ELSE 1 END,
                 u.id DESC
        LIMIT 1
      ) account ON TRUE
      WHERE e.estado != 'inactivo' AND COALESCE(e.identidad_provisional,FALSE)=FALSE
    `;
    let params = [];

    if (q) {
      const emailSearch = hasCorreos
        ? `OR e.email ILIKE $1 OR EXISTS (SELECT 1 FROM empleados_correos ec WHERE ec.empleado_id = e.id AND ec.email ILIKE $1)`
        : `OR e.email ILIKE $1`;
      query += ` AND (
        e.nombre ILIKE $1 OR
        e.area ILIKE $1 OR
        e.empresa ILIKE $1 OR
        e.no_empleado ILIKE $1
        ${emailSearch}
      )`;
      params.push(`%${q}%`);
    }

    query += ' ORDER BY e.nombre ASC';
    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error('Error al obtener empleados:', err);
    res.status(500).json({ error: 'Error al consultar la lista de empleados' });
  }
});

// Exportar el directorio activo a Excel. Se permite únicamente a administración
// porque el archivo incluye correo, rol y nombre de usuario.
router.get('/export', authenticateToken, authorizeRoles('admin'), async (req, res) => {
  try {
    const params = [];
    let where = "e.estado != 'inactivo' AND COALESCE(e.identidad_provisional,FALSE)=FALSE";
    const search = String(req.query.q || '').trim();
    if (search) {
      params.push(`%${search}%`);
      where += ` AND (
        e.nombre ILIKE $1 OR e.area ILIKE $1 OR e.empresa ILIKE $1 OR e.no_empleado ILIKE $1
      )`;
    }

    const result = await pool.query(`
      SELECT e.id, e.nombre, e.no_empleado, e.email, e.empresa, e.area, e.puesto,
             e.role, e.estado, b.nombre AS base_nombre, access.username,
             COALESCE(assignments.equipos_asignados, 0)::int AS equipos_asignados,
             e.created_at, e.updated_at
      FROM empleados e
      LEFT JOIN catalogos_bases b ON b.id = e.base_id
      LEFT JOIN LATERAL (
        SELECT string_agg(u.username, ', ' ORDER BY u.username) AS username
        FROM usuarios u WHERE u.empleado_id = e.id
      ) access ON TRUE
      LEFT JOIN LATERAL (
        SELECT count(*)::int AS equipos_asignados
        FROM equipos q WHERE q.empleado_id = e.id
      ) assignments ON TRUE
      WHERE ${where}
      ORDER BY e.nombre ASC, e.id ASC
    `, params);

    const file = buildEmployeesWorkbook(result.rows);
    const date = new Date().toISOString().slice(0, 10);
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="empleados-${date}.xlsx"`,
      'Content-Length': file.length
    });
    res.send(file);
  } catch (err) {
    console.error('Error al exportar empleados a Excel:', err);
    res.status(500).json({ error: 'No fue posible generar el archivo de empleados' });
  }
});

// Importar personal con correo; también acepta la exportación del tenant.
// Soporta mode='preview' (analiza sin guardar) y mode='commit' (aplica cambios).
// La exportación del tenant nunca crea empleados y no decide entre varias cuentas Member.
router.post('/import-csv', authenticateToken, authorizeRoles('admin'), uploadCsv.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Adjunta un archivo CSV' });
  const requestedMode = req.body?.mode;
  const rows = parseCsv(req.file.buffer.toString('utf8').replace(/^\uFEFF/, ''));
  if (rows.length < 2) return res.status(400).json({ error: 'El CSV debe incluir encabezados y al menos un empleado' });

  const headers = rows[0].map(normalizeHeader);
  const column = (...names) => headers.findIndex(header => names.includes(header));
  const displayNameIndex = column('displayname', 'display name');
  const userPrincipalNameIndex = column('userprincipalname', 'user principal name');
  const userTypeIndex = column('usertype', 'user type');
  const tenantCsv = displayNameIndex >= 0 && userPrincipalNameIndex >= 0 && userTypeIndex >= 0;
  const mode = requestedMode === 'preview'
    ? 'preview'
    : (tenantCsv && requestedMode !== 'commit' ? 'preview' : 'commit');
  const nombreHeaderIndex = column('nombre', 'nombre completo', 'usuario');
  const emailHeaderIndex = column('email', 'correo', 'correo electronico', 'correo corporativo', 'correo institucional');
  const nombreIndex = nombreHeaderIndex >= 0 ? nombreHeaderIndex : displayNameIndex;
  const emailIndex = emailHeaderIndex >= 0 ? emailHeaderIndex : userPrincipalNameIndex;
  if (nombreIndex < 0 || emailIndex < 0) return res.status(400).json({ error: 'El CSV requiere las columnas Nombre (o Usuario) y Correo (o Email / Correo institucional)' });

  const areaIndex = column('area', 'departamento', 'area/departamento');
  const empresaIndex = column('empresa');
  const baseIndex = column('base');
  const noEmpleadoIndex = column('no empleado', 'no. empleado', 'numero empleado', 'numero de empleado');
  const puestoIndex = column('puesto');

  const client = await pool.connect();
  let created = 0;
  let updated = 0;
  let unchanged = 0;
  let skipped = 0;
  let mergedDuplicates = 0;
  let removedCompanies = 0;
  const registros = [];

  try {
    if (mode === 'commit') {
      await client.query('BEGIN');
      removedCompanies = await cleanupDuplicateThreeLetterCompanies(client);
      mergedDuplicates = await cleanupDuplicateEmployees(client);
    }

    const existingResult = await client.query(
      'SELECT id, nombre, email, no_empleado, estado FROM empleados ORDER BY id ASC'
    );
    const byNoEmpleado = new Map();
    const byName = new Map();
    const byEmail = new Map();
    const ambiguousNoEmpleado = new Set();
    const ambiguousEmails = new Set();
    const tenantAccountsByName = new Map();

    if (tenantCsv) {
      for (let line = 1; line < rows.length; line += 1) {
        const userType = (rows[line][userTypeIndex] || '').trim().toLowerCase();
        const displayName = rows[line][displayNameIndex] || '';
        const account = (rows[line][userPrincipalNameIndex] || '').trim().toLowerCase();
        if (userType !== 'member' || !displayName || !account) continue;
        const key = normalizePersonKey(displayName);
        if (!tenantAccountsByName.has(key)) tenantAccountsByName.set(key, new Set());
        tenantAccountsByName.get(key).add(account);
      }
    }

    for (const emp of existingResult.rows) {
      const noEmpKey = emp.no_empleado ? emp.no_empleado.trim().toLowerCase() : '';
      if (noEmpKey) {
        if (byNoEmpleado.has(noEmpKey)) ambiguousNoEmpleado.add(noEmpKey);
        else byNoEmpleado.set(noEmpKey, emp);
      }

      const nameKey = normalizePersonKey(emp.nombre);
      if (nameKey) {
        if (!byName.has(nameKey)) byName.set(nameKey, []);
        byName.get(nameKey).push(emp);
      }

      const mailKey = emp.email ? emp.email.trim().toLowerCase() : '';
      if (mailKey) {
        if (byEmail.has(mailKey)) ambiguousEmails.add(mailKey);
        else byEmail.set(mailKey, emp);
      }
    }

    const seenInCsv = new Set();

    for (let line = 1; line < rows.length; line += 1) {
      const get = (index) => (index >= 0 ? (rows[line][index] || '').trim() : '');
      if (tenantCsv && get(userTypeIndex).toLowerCase() !== 'member') continue;
      const nombre = get(nombreIndex);
      const email = get(emailIndex);
      const noEmpleado = get(noEmpleadoIndex);

      if (!nombre && !email) continue;

      if (!nombre || !email || !isValidEmail(email)) {
        skipped += 1;
        registros.push({
          linea: line + 1,
          nombre: nombre || '(Sin nombre)',
          email,
          email_anterior: null,
          no_empleado: noEmpleado || null,
          accion: 'invalido',
          detalle: !nombre || !email ? 'Nombre y correo son obligatorios' : 'Formato de correo inválido'
        });
        continue;
      }

      const nameKey = normalizePersonKey(nombre);
      const noEmpKey = noEmpleado ? noEmpleado.toLowerCase() : '';
      const mailKey = email.toLowerCase();
      const csvIdentityKey = tenantCsv ? `upn:${mailKey}` : (noEmpKey ? `no:${noEmpKey}` : `name:${nameKey}`);

      if (seenInCsv.has(csvIdentityKey)) {
        skipped += 1;
        registros.push({
          linea: line + 1,
          nombre,
          email,
          email_anterior: null,
          no_empleado: noEmpleado || null,
          accion: 'duplicado_csv',
          detalle: 'Fila repetida dentro del mismo archivo CSV'
        });
        continue;
      }
      seenInCsv.add(csvIdentityKey);

      const tenantAccounts = tenantCsv ? tenantAccountsByName.get(nameKey) : null;
      if (tenantCsv && tenantAccounts?.size > 1) {
        const linkedCandidate = byEmail.get(mailKey);
        if (!linkedCandidate || !tenantAccounts.has(mailKey) || linkedCandidate.email?.trim().toLowerCase() !== mailKey ||
            !compatibleDirectoryName(linkedCandidate.nombre, nombre)) {
          skipped += 1;
          registros.push({
            linea: line + 1, nombre, email, email_anterior: null, no_empleado: null,
            accion: 'cuentas_multiples',
            detalle: 'El tenant muestra varias cuentas Member para este nombre; se requiere decidir cuál es la cuenta principal'
          });
          continue;
        }
      }

      if (ambiguousEmails.has(mailKey)) {
        skipped += 1;
        registros.push({
          linea: line + 1, nombre, email, email_anterior: null, no_empleado: null,
          accion: 'correo_duplicado_en_directorio',
          detalle: 'El correo ya aparece en más de un empleado; resolver la duplicidad antes de importar'
        });
        continue;
      }

      let matched = noEmpKey ? byNoEmpleado.get(noEmpKey) : null;
      let ambiguous = Boolean(noEmpKey && ambiguousNoEmpleado.has(noEmpKey));

      if (!matched && tenantCsv) matched = byEmail.get(mailKey) || null;

      if (tenantCsv && matched && !compatibleDirectoryName(matched.nombre, nombre)) {
        skipped += 1;
        registros.push({
          linea: line + 1, nombre, email, email_anterior: matched.email || null, no_empleado: null,
          accion: 'conflicto_identidad',
          detalle: 'El correo del tenant apunta a un registro con un nombre incompatible; requiere revisión manual'
        });
        continue;
      }

      if (!matched && nameKey) {
        const candidates = byName.get(nameKey) || [];
        if (candidates.length === 1) {
          matched = candidates[0];
        } else if (candidates.length > 1) {
          const activeCandidates = candidates.filter(c => c.estado !== 'inactivo');
          const distinctNoEmp = new Set(candidates.map(c => normalizePersonKey(c.no_empleado)).filter(Boolean));
          const distinctEmail = new Set(candidates.map(c => String(c.email || '').trim().toLowerCase()).filter(Boolean));
          if (activeCandidates.length === 1) {
            matched = activeCandidates[0];
          } else if (distinctNoEmp.size <= 1 && distinctEmail.size <= 1) {
            matched = activeCandidates[0] || candidates[0];
          } else {
            ambiguous = true;
          }
        }
      }

      if (ambiguous) {
        skipped += 1;
        registros.push({
          linea: line + 1,
          nombre,
          email,
          email_anterior: null,
          no_empleado: noEmpleado || null,
          accion: 'ambiguo',
          detalle: 'Existen múltiples personas con ese nombre; especifica No. Empleado'
        });
        continue;
      }

      if (matched) {
        const previousEmail = matched.email || null;
        const canonicalName = tenantCsv ? preferredDirectoryName(matched.nombre, nombre) : matched.nombre;
        const emailOwner = byEmail.get(mailKey);
        if (emailOwner && emailOwner.id !== matched.id) {
          skipped += 1;
          registros.push({
            linea: line + 1,
            nombre,
            email,
            email_anterior: previousEmail,
            no_empleado: noEmpleado || matched.no_empleado || null,
            accion: 'conflicto_correo',
            detalle: `El correo ya está asignado a ${emailOwner.nombre}`
          });
          continue;
        }

        const sameEmail = (previousEmail || '').trim().toLowerCase() === mailKey;
        const sameName = matched.nombre === canonicalName;
        if (sameEmail && sameName && matched.estado !== 'inactivo') {
          unchanged += 1;
          registros.push({
            linea: line + 1,
            nombre: matched.nombre,
            email,
            email_anterior: previousEmail,
            no_empleado: matched.no_empleado || noEmpleado || null,
            accion: 'sin_cambios',
            detalle: 'La persona ya existe con este mismo correo'
          });
          continue;
        }

        if (mode === 'commit') {
          const baseId = baseIndex >= 0 ? await getOrCreateBaseId(client, get(baseIndex)) : null;
          await client.query(
            `UPDATE empleados
             SET nombre = $1, email = $2, base_id = COALESCE(base_id, $4), estado = 'activo', updated_at = CURRENT_TIMESTAMP
             WHERE id = $3`,
            [canonicalName, email, matched.id, baseId]
          );
          await client.query(
            `UPDATE usuarios SET nombre = $1, email = $2 WHERE empleado_id = $3`,
            [canonicalName, email, matched.id]
          );
          await client.query(
            'UPDATE equipos SET personal_asignado = $1 WHERE empleado_id = $2',
            [canonicalName, matched.id]
          );
        }

        if (previousEmail) byEmail.delete(previousEmail.trim().toLowerCase());
        const oldNameKey = normalizePersonKey(matched.nombre);
        const previousNameCandidates = byName.get(oldNameKey) || [];
        byName.set(oldNameKey, previousNameCandidates.filter(candidate => candidate.id !== matched.id));
        matched.nombre = canonicalName;
        matched.email = email;
        matched.estado = 'activo';
        byEmail.set(mailKey, matched);
        const canonicalNameKey = normalizePersonKey(canonicalName);
        if (!byName.has(canonicalNameKey)) byName.set(canonicalNameKey, []);
        byName.get(canonicalNameKey).push(matched);

        updated += 1;
        registros.push({
          linea: line + 1,
          nombre: canonicalName,
          email,
          email_anterior: previousEmail,
          no_empleado: matched.no_empleado || noEmpleado || null,
          accion: 'actualizar_correo',
          detalle: previousEmail
            ? `Correo actualizado (${previousEmail} → ${email})`
            : `Correo asignado (${email})`
        });
      } else {
        if (tenantCsv) {
          skipped += 1;
          registros.push({
            linea: line + 1, nombre, email, email_anterior: null, no_empleado: null,
            accion: 'sin_registro_local',
            detalle: 'El usuario existe en el tenant pero no tiene una coincidencia local única; no se creó un empleado automáticamente'
          });
          continue;
        }

        const emailOwner = byEmail.get(mailKey);
        if (emailOwner) {
          skipped += 1;
          registros.push({
            linea: line + 1,
            nombre,
            email,
            email_anterior: null,
            no_empleado: noEmpleado || null,
            accion: 'conflicto_correo',
            detalle: `Correo ya registrado en ${emailOwner.nombre}`
          });
          continue;
        }

        if (mode === 'commit') {
          const empresa = await getCompanyForEmployee(get(empresaIndex));
          const baseId = baseIndex >= 0 ? await getOrCreateBaseId(client, get(baseIndex)) : null;
          const values = [
            nombre,
            get(areaIndex) || 'General',
            empresa,
            noEmpleado || null,
            get(puestoIndex) || null,
            email,
            baseId
          ];
          const inserted = await client.query(
            `INSERT INTO empleados (nombre, area, empresa, no_empleado, puesto, email, base_id, estado)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'activo')
             RETURNING id, nombre, email, no_empleado, estado`,
            values
          );
          const newEmp = inserted.rows[0];
          if (noEmpKey) byNoEmpleado.set(noEmpKey, newEmp);
          if (nameKey) byName.set(nameKey, [newEmp]);
          byEmail.set(mailKey, newEmp);
        } else {
          const mockEmp = { id: -(line + 1), nombre, email, no_empleado: noEmpleado || null, estado: 'activo' };
          if (noEmpKey) byNoEmpleado.set(noEmpKey, mockEmp);
          if (nameKey) byName.set(nameKey, [mockEmp]);
          byEmail.set(mailKey, mockEmp);
        }

        created += 1;
        registros.push({
          linea: line + 1,
          nombre,
          email,
          email_anterior: null,
          no_empleado: noEmpleado || null,
          accion: 'crear',
          detalle: 'Nuevo registro de personal'
        });
      }
    }

    if (mode === 'commit') await client.query('COMMIT');

    res.json({
      mode,
      message: mode === 'preview' ? 'Vista previa generada' : 'Importación de personal completada',
      total: registros.length,
      creados: created,
      actualizados: updated,
      sin_cambios: unchanged,
      omitidos: skipped,
      duplicados_eliminados: mergedDuplicates,
      empresas_duplicadas_eliminadas: removedCompanies,
      registros
    });
  } catch (err) {
    if (mode === 'commit') await client.query('ROLLBACK');
    res.status(400).json({ error: err.message || 'No fue posible importar el CSV' });
  } finally {
    client.release();
  }
});

// Limpiar empleados duplicados y empresas duplicadas de 3 letras
router.post('/limpiar-duplicados', authenticateToken, authorizeRoles('admin'), async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const empresasEliminadas = await cleanupDuplicateThreeLetterCompanies(client);
    const duplicadosEliminados = await cleanupDuplicateEmployees(client);
    await client.query('COMMIT');
    res.json({
      message: 'Limpieza de duplicados completada',
      duplicados_eliminados: duplicadosEliminados,
      empresas_duplicadas_eliminadas: empresasEliminadas
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error al limpiar duplicados:', err);
    res.status(500).json({ error: err.message || 'No fue posible limpiar los duplicados' });
  } finally {
    client.release();
  }
});

// Obtener un empleado por ID con sus equipos asignados (Protegido)
router.get('/:id', authenticateToken, authorizeRoles('admin'), async (req, res) => {
  try {
    const { id } = req.params;
    const empResult = await pool.query('SELECT * FROM empleados WHERE id = $1', [id]);

    if (empResult.rows.length === 0) {
      return res.status(404).json({ error: 'Empleado no encontrado' });
    }

    const empleado = empResult.rows[0];

    // Obtener equipos asignados a este empleado
    const eqResult = await pool.query(
      `SELECT e.*, st.nombre as estado_nombre 
       FROM equipos e 
       LEFT JOIN estados_equipo st ON e.estado_id = st.id 
       WHERE e.empleado_id = $1 ORDER BY e.hostname ASC`,
      [id]
    );

    empleado.equipos_asignados = eqResult.rows;
    empleado.identidades_entra = (await pool.query(`SELECT object_id,es_principal
      FROM entra_identidades WHERE empleado_id=$1 ORDER BY es_principal DESC,object_id`, [id])).rows;

    res.json(empleado);
  } catch (err) {
    console.error('Error al obtener empleado:', err);
    res.status(500).json({ error: 'Error al obtener la información del empleado' });
  }
});

// Crear nuevo empleado ("Nuevo Personal de Ingreso") (Protegido)
router.post('/', authenticateToken, authorizeRoles('admin'), async (req, res) => {
  try {
    const { nombre, area, empresa, no_empleado, puesto, email, correos, role, username, password, base_id } = req.body;

    if (!nombre || !nombre.trim()) {
      return res.status(400).json({ error: 'El nombre del empleado es obligatorio' });
    }

    const existingCheck = await pool.query(
      'SELECT id FROM empleados WHERE LOWER(TRIM(nombre)) = LOWER(TRIM($1)) AND estado != \'inactivo\' AND COALESCE(identidad_provisional,FALSE)=FALSE',
      [nombre.trim()]
    );

    if (existingCheck.rows.length > 0) {
      return res.status(400).json({ error: `Ya existe un empleado registrado con el nombre "${nombre.trim()}"` });
    }

    const normalizedEmail = await validateEmployeeEmail(pool, email);
    const extraEmails = normalizeExtraEmailsInput(correos, normalizedEmail);
    const empresaNombre = await getCompanyForEmployee(empresa);
    const query = `
      INSERT INTO empleados (nombre, area, empresa, no_empleado, puesto, email, role, estado, base_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7, 'activo', $8)
      RETURNING *;
    `;

    const values = [
      nombre.trim(),
      area ? area.trim() : 'General',
      empresaNombre,
      no_empleado ? no_empleado.trim() : null,
      puesto ? puesto.trim() : null,
      normalizedEmail,
      accessRole(role), base_id || null
    ];

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(query, values);
      const savedCorreos = await syncEmployeeEmailsList(client, result.rows[0].id, normalizedEmail, extraEmails);
      await syncAccessAccount(client, result.rows[0], { username, password, role });
      await client.query('COMMIT');
      res.status(201).json({ ...result.rows[0], correos: savedCorreos });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  } catch (err) {
    console.error('Error al crear empleado:', err);
    res.status(err.status || 500).json({ error: err.message || 'Error al guardar el empleado' });
  }
});

// Editar empleado (Protegido)
router.put('/:id', authenticateToken, authorizeRoles('admin'), async (req, res) => {
  try {
    const { id } = req.params;
    const protectedReason = await getProtectedEmployeeReason(pool, id, req.user);
    if (protectedReason) return res.status(403).json({ error: protectedReason });
    const { nombre, area, empresa, no_empleado, puesto, email, correos, estado, role, username, password, base_id } = req.body;
    if (!nombre || !nombre.trim()) {
      return res.status(400).json({ error: 'El nombre del empleado es obligatorio' });
    }

    const normalizedEmail = await validateEmployeeEmail(pool, email, id);
    const extraEmails = normalizeExtraEmailsInput(correos, normalizedEmail);
    const empresaNombre = await getCompanyForEmployee(empresa);
    const query = `
      UPDATE empleados SET
        nombre = $1, area = $2, empresa = $3, no_empleado = $4, puesto = $5, email = $6,
        role = COALESCE($7, role), estado = COALESCE($8, estado), base_id = $10, updated_at = CURRENT_TIMESTAMP
      WHERE id = $9
      RETURNING *;
    `;

    const values = [
      nombre.trim(),
      area ? area.trim() : 'General',
      empresaNombre,
      no_empleado ? no_empleado.trim() : null,
      puesto ? puesto.trim() : null,
      normalizedEmail,
      role ? accessRole(role) : null,
      estado || 'activo', id, base_id || null
    ];

    const client = await pool.connect();
    let result;
    let savedCorreos = [];
    try {
      await client.query('BEGIN');
      result = await client.query(query, values);
      if (result.rows.length) {
        if (Array.isArray(correos) || normalizedEmail) {
          savedCorreos = await syncEmployeeEmailsList(client, id, normalizedEmail, extraEmails);
        }
        await syncAccessAccount(client, result.rows[0], { username, password, role: result.rows[0].role });
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Empleado no encontrado' });
    }

    // Actualizar nombre y área en equipos si cambió. El equipo guarda el acrónimo de la empresa.
    if (nombre) {
      const companyResult = await pool.query(
        'SELECT acronimo FROM catalogos_empresas WHERE LOWER(TRIM(nombre)) = LOWER(TRIM($1)) LIMIT 1',
        [empresaNombre]
      );
      await pool.query(
        'UPDATE equipos SET personal_asignado = $1, area = COALESCE($2, area), empresa = COALESCE($3, empresa) WHERE empleado_id = $4',
        [nombre.trim(), area ? area.trim() : null, companyResult.rows[0]?.acronimo || null, id]
      );
    }

    res.json({ ...result.rows[0], correos: savedCorreos });
  } catch (err) {
    console.error('Error al actualizar empleado:', err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Error al actualizar información del empleado' });
  }
});

// Eliminar empleado (Protegido)
router.delete('/:id', authenticateToken, authorizeRoles('admin'), async (req, res) => {
  try {
    const { id } = req.params;
    const protectedReason = await getProtectedEmployeeReason(pool, id, req.user);
    if (protectedReason) return res.status(403).json({ error: protectedReason });
    
    // Desasignar primero cualquier equipo que tenga este empleado
    await pool.query(
      'UPDATE equipos SET empleado_id = NULL, personal_asignado = NULL, estado_id = 1 WHERE empleado_id = $1',
      [id]
    );

    // Conserva la relación con la cuenta, tickets y movimientos. Un registro
    // inactivo no aparece en Personal ni puede autenticarse en la PWA.
    const result = await pool.query(
      "UPDATE empleados SET estado = 'inactivo', updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING *", [id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Empleado no encontrado' });
    }

    res.json({ message: 'Personal desactivado correctamente', empleado: result.rows[0] });
  } catch (err) {
    console.error('Error al eliminar empleado:', err);
    res.status(500).json({ error: 'Error al eliminar el empleado' });
  }
});

module.exports = router;
