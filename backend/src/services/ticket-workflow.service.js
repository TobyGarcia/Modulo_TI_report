const crypto = require('node:crypto');
const pool = require('../config/db');
const { fail, UUID, directoryPerson, provisionPerson } = require('./entra-directory.service');
const { createTicketReportPdf } = require('../utils/ticketReportPdf');
const { archivePdfSafely } = require('./sharepoint-archive.service');
const { validateTicketMotive } = require('../utils/ticketMotives');
const staff = u => ['admin', 'supervisor', 'tecnico'].includes(u.role);
const manager = u => ['admin', 'supervisor'].includes(u.role);
const isCreator = (user,ticket) => Number(ticket.creador_id) === Number(user.id) &&
  Number(ticket.creador_snapshot?.empleado_id) === Number(user.empleado_id);
const positive = value => (typeof value === 'number' || (typeof value === 'string' && /^[1-9]\d*$/.test(value))) && Number.isSafeInteger(Number(value)) && Number(value) > 0;
const visibilitySql = `($1 IN ('admin','supervisor') OR (t.creador_id=$2 AND t.creador_snapshot->>'empleado_id'=$3::int::text) OR t.empleado_id=$3::int
  OR ($1='tecnico' AND (t.tecnico_id=$2 OR (t.estado='nuevo' AND (t.workflow_version=2 OR t.base_id=$4)))))`;
const visibilityParams = user => [user.role,user.id,user.empleado_id,user.base_id||null];
function text(value, name, min = 1, max = 12000) {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) throw fail(400, `${name}: usa de ${min} a ${max} caracteres.`);
  return value.trim();
}
function closingRating(value) {
  if (value === undefined || value === null || value === '') return null;
  const validInput = (typeof value === 'number' && Number.isInteger(value)) || (typeof value === 'string' && /^[1-5]$/.test(value.trim()));
  const rating = Number(value);
  if (!validInput || !Number.isInteger(rating) || rating < 1 || rating > 5) throw fail(400, 'Calificación inválida. Usa una opción de 1 a 5.');
  return rating;
}
function canRead(user, ticket) {
  return manager(user) || isCreator(user,ticket) || Number(ticket.empleado_id) === Number(user.empleado_id) ||
    (staff(user) && (Number(ticket.tecnico_id) === Number(user.id) || (ticket.estado === 'nuevo' &&
      (ticket.workflow_version === 2 || (ticket.base_id && Number(ticket.base_id) === Number(user.base_id))))));
}
function canWork(user, ticket) { return staff(user) && (manager(user) || Number(ticket.tecnico_id) === Number(user.id)); }
function editable(ticket) { if (['cerrado', 'rechazado', 'cancelado'].includes(ticket.estado)) throw fail(409, 'El ticket ya está cerrado. Su historial se conserva.'); }
async function event(db, ticketId, user, type, data = {}) {
  await db.query('INSERT INTO ticket_eventos(ticket_id,actor_id,actor_nombre,tipo,datos) VALUES($1,$2,$3,$4,$5)', [ticketId, user.id, user.nombre, type, data]);
}
async function transaction(dbPool, fn) {
  const db = await dbPool.connect();
  try { await db.query('BEGIN'); const value = await fn(db); await db.query('COMMIT'); return value; }
  catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
}
async function load(db, id, lock = false) {
  if (!positive(id)) throw fail(400, 'Ticket inválido.');
  const { rows } = await db.query(`SELECT * FROM tickets_mantenimiento WHERE id=$1${lock ? ' FOR UPDATE' : ''}`, [id]);
  if (!rows[0]) throw fail(404, 'Ticket no encontrado.'); return rows[0];
}
async function person(db, user) {
  const { rows } = await db.query(`SELECT e.*,i.tenant_id,i.object_id FROM empleados e LEFT JOIN entra_identidades i ON i.empleado_id=e.id WHERE e.id=$1`, [user.empleado_id]);
  const e = rows[0];
  if (!e || e.estado !== 'activo') throw fail(403, 'Cuenta inactiva.');
  return { empleado_id: e.id, nombre: e.nombre, email: e.email, area: e.area, puesto: e.puesto, empresa: e.empresa, tenant_id: e.tenant_id, object_id: e.object_id };
}
async function createTicket(user, input, key, dbPool = pool) {
  if (!UUID.test(key || '')) throw fail(400, 'Se requiere una clave de idempotencia UUID.');
  if (input.equipo_id != null) throw fail(400, 'El equipo se vincula por QR durante la atención.');
  const motive = validateTicketMotive(input, text), title = motive.title, description = text(input.descripcion, 'Descripción', 10);
  const priority = input.prioridad;
  const legacyDepartmentId = input.departamento_id == null || input.departamento_id === '' ? null : Number(input.departamento_id);
  if (!['baja', 'media', 'alta', 'urgente'].includes(priority) || (!motive.structured && !positive(legacyDepartmentId))) throw fail(400, 'Prioridad inválida.');
  if (!['self', 'other'].includes(input.para)) throw fail(400, 'Selecciona para quién es la solicitud.');
  if (input.para === 'self' && (input.beneficiario_oid || input.beneficiario_empleado_id)) throw fail(400, 'La solicitud personal usa tu identidad autenticada.');
  const hasOid = input.para === 'other' && Boolean(String(input.beneficiario_oid || '').trim());
  const hasEmpId = input.para === 'other' && !hasOid && positive(input.beneficiario_empleado_id);
  if (input.para === 'other' && !hasOid && !hasEmpId) throw fail(400, 'Selecciona una persona del directorio.');
  const normalized = {
    titulo: title,
    motivo_grupo: motive.group,
    motivo_opcion: motive.option,
    motivo_otro: motive.other,
    observaciones: motive.observations,
    descripcion: description,
    prioridad: priority,
    departamento_id: motive.structured ? null : legacyDepartmentId,
    para: input.para,
    beneficiario_oid: hasOid ? text(input.beneficiario_oid, 'Persona', 36, 36).toLowerCase() : null,
    beneficiario_empleado_id: hasEmpId ? Number(input.beneficiario_empleado_id) : null
  };
  const fingerprint = crypto.createHash('sha256').update(JSON.stringify({...normalized,actor_employee_id:user.empleado_id})).digest('hex');
  // Fast replay does not depend on Microsoft availability after a committed creation.
  const previous = await dbPool.query('SELECT * FROM ticket_solicitudes WHERE actor_id=$1 AND clave=$2', [user.id, key]);
  if (previous.rows[0]) {
    if (previous.rows[0].huella !== fingerprint) throw fail(409, 'La clave de envío ya se usó para otro contenido.');
    return { ticket: await load(dbPool, previous.rows[0].ticket_id), repetido: true, posibles_duplicados: 0 };
  }
  const selected = hasOid ? await directoryPerson(normalized.beneficiario_oid) : null;
  const actorProfile = user.auth_provider === 'entra' && user.object_id ? await directoryPerson(user.object_id) : null;
  return transaction(dbPool, async db => {
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`ticket-request:${user.id}:${key}`]);
    const again = await db.query('SELECT * FROM ticket_solicitudes WHERE actor_id=$1 AND clave=$2', [user.id, key]);
    if (again.rows[0]) {
      if (again.rows[0].huella !== fingerprint) throw fail(409, 'La clave de envío ya se usó para otro contenido.');
      return { ticket: await load(db, again.rows[0].ticket_id), repetido: true, posibles_duplicados: 0 };
    }
    let creator = await person(db, user);
    if (user.role === 'cliente' && (user.auth_provider !== 'entra' || (creator.object_id && user.object_id && (user.object_id !== creator.object_id || user.tenant_id !== creator.tenant_id)))) {
      throw fail(403, 'Ingresa con tu cuenta de Microsoft para crear solicitudes.');
    }
    if (actorProfile) creator = await provisionPerson(actorProfile, db);
    let beneficiary = creator;
    if (selected) {
      beneficiary = await provisionPerson(selected, db);
    } else if (hasEmpId) {
      beneficiary = await person(db, { empleado_id: normalized.beneficiario_empleado_id });
    }
    let affectedArea = beneficiary.area || 'Sin departamento';
    if (!motive.structured) {
      const dept = (await db.query('SELECT nombre FROM catalogos_areas WHERE id=$1', [normalized.departamento_id])).rows[0];
      if (!dept) throw fail(400, 'Departamento inexistente.');
      affectedArea = dept.nombre;
    }
    const duplicate = await db.query(`SELECT count(*)::int AS total FROM tickets_mantenimiento WHERE empleado_id=$1
      AND estado NOT IN ('cerrado','rechazado','cancelado') AND lower(titulo)=lower($2)
      AND (creador_id=$3 OR empleado_id=$4)`, [beneficiary.empleado_id, title, user.id, user.empleado_id]);
    const folioCompany = /MCCLICK|MOS/.test(String(beneficiary.empresa || '').toUpperCase()) ? 'MCC' : 'ITZ';
    const sequence = folioCompany === 'MCC' ? 'ticket_workflow_folio_mcc_seq' : 'ticket_workflow_folio_itz_seq';
    const folio = `${folioCompany}-${new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).replaceAll('-', '')}-${String((await db.query(`SELECT nextval('${sequence}') AS n`)).rows[0].n).padStart(6, '0')}`;
    const { rows } = await db.query(`INSERT INTO tickets_mantenimiento(folio,workflow_version,titulo,motivo_grupo,motivo_opcion,motivo_otro,observaciones_solicitante,
      creador_id,creador_snapshot,beneficiario_snapshot,empleado_id,solicitante_nombre,solicitante_email,solicitante_puesto,area_solicitante,area_afectada,empresa,categoria_falla,descripcion_problema,prioridad,estado)
      VALUES($1,2,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,'nuevo') RETURNING *`,
      [folio, title, motive.group || null, motive.option || null, motive.other || null, motive.observations || null, user.id, creator, beneficiary,
        beneficiary.empleado_id, beneficiary.nombre, beneficiary.email, beneficiary.puesto, beneficiary.area, affectedArea, beneficiary.empresa,
        motive.category, description, priority]);
    const ticket = rows[0];
    await db.query('INSERT INTO ticket_solicitudes(actor_id,clave,huella,ticket_id) VALUES($1,$2,$3,$4)', [user.id, key, fingerprint, ticket.id]);
    await event(db, ticket.id, user, 'creado', { para: input.para, posibles_duplicados: duplicate.rows[0].total });
    await db.query(`INSERT INTO notificaciones_tickets(usuario_id,ticket_id,tipo)
      SELECT u.id,$1,'nuevo_ticket' FROM usuarios u JOIN empleados e ON e.id=u.empleado_id WHERE e.estado='activo' AND e.role IN ('admin','supervisor','tecnico')`, [ticket.id]);
    return { ticket, repetido: false, posibles_duplicados: duplicate.rows[0].total };
  });
}
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TICKET_BASE_SQL = `CASE
  WHEN UPPER(TRANSLATE(TRIM(COALESCE(COALESCE(NULLIF(TRIM(t.proyecto_nombre), ''), b_t.nombre, b_emp.nombre, eq.ciudad), '')), 'ÁÉÍÓÚÜáéíóúü', 'AEIOUUaeiouu')) IN ('PERU', 'BASE PERU') THEN 'PERU'
  WHEN UPPER(TRANSLATE(TRIM(COALESCE(COALESCE(NULLIF(TRIM(t.proyecto_nombre), ''), b_t.nombre, b_emp.nombre, eq.ciudad), '')), 'ÁÉÍÓÚÜáéíóúü', 'AEIOUUaeiouu')) IN ('YL', 'BASE YL') THEN 'YL'
  ELSE NULL
END`;

function normalizeBaseFilter(raw) {
  if (raw == null || raw === '') return null;
  const clean = String(raw).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toUpperCase();
  if (!clean || clean === 'ALL' || clean === 'TODAS' || clean === 'TODOS') return null;
  if (clean === 'PERU' || clean === 'BASE PERU') return 'PERU';
  if (clean === 'YL' || clean === 'BASE YL') return 'YL';
  throw fail(400, 'Base inválida.');
}

async function listTickets(user, db = pool, {
  before = null,
  query = '',
  state = 'todos',
  assignedOnly = false,
  base = null,
  technicianId = null,
  priority = null,
  dateFrom = null,
  dateTo = null,
  limit = 100,
} = {}) {
  if (before != null && !positive(before)) throw fail(400, 'Cursor inválido.');
  const allowedStates = ['todos', 'activos', 'cerrados', 'recibidos', 'en_proceso', 'finalizados'];
  if (typeof query !== 'string' || query.length > 100 || !allowedStates.includes(state)) throw fail(400, 'Filtro inválido.');

  const baseFilter = normalizeBaseFilter(base);

  let techMode = 'all';
  let techIdNum = null;
  if (technicianId != null && technicianId !== '' && technicianId !== 'todos') {
    if (String(technicianId).toLowerCase() === 'sin_asignar') {
      techMode = 'unassigned';
    } else if (positive(technicianId)) {
      techMode = 'id';
      techIdNum = Number(technicianId);
    } else {
      throw fail(400, 'Técnico inválido.');
    }
  }

  let priorityFilter = null;
  if (priority != null && priority !== '' && String(priority).toLowerCase() !== 'todas') {
    const pNorm = String(priority).trim().toLowerCase();
    if (!['urgente', 'alta', 'media', 'baja'].includes(pNorm)) throw fail(400, 'Prioridad inválida.');
    priorityFilter = pNorm;
  }

  const fromStr = dateFrom ? String(dateFrom).trim() : null;
  const toStr = dateTo ? String(dateTo).trim() : null;
  if (fromStr && !ISO_DATE_RE.test(fromStr)) throw fail(400, 'Fecha inicial inválida.');
  if (toStr && !ISO_DATE_RE.test(toStr)) throw fail(400, 'Fecha final inválida.');

  const safeLimit = Math.min(500, Math.max(1, Number(limit) || 100));

  const { rows } = await db.query(
    `SELECT t.id,t.folio,t.workflow_version,t.titulo,t.motivo_grupo,t.motivo_opcion,t.motivo_otro,t.observaciones_solicitante,
      t.categoria_falla,t.descripcion_problema,t.estado,t.prioridad,t.solicitante_nombre,t.area_afectada,
      t.tecnico_nombre,t.tecnico_id,t.creador_id,t.empleado_id,t.proyecto_nombre,t.empresa,t.empresa_documento,
      t.created_at,t.fecha_abierto,t.fecha_asignado,t.fecha_inicio_atencion,t.fecha_resolucion,t.updated_at,
      t.documento_estado,t.calificacion_servicio,
      ${TICKET_BASE_SQL} AS base_clave,
      EXISTS(SELECT 1 FROM reportes_tickets r WHERE r.ticket_id=t.id) AS tiene_pdf
    FROM tickets_mantenimiento t
    LEFT JOIN catalogos_bases b_t ON b_t.id = t.base_id
    LEFT JOIN empleados emp ON emp.id = t.empleado_id
    LEFT JOIN catalogos_bases b_emp ON b_emp.id = emp.base_id
    LEFT JOIN equipos eq ON eq.id = t.equipo_id
    WHERE ${visibilitySql}
      AND ($5::int IS NULL OR t.id < $5::int)
      AND ($6::text = '' OR position(lower($6) IN lower(concat_ws(' ', t.folio, t.titulo, t.motivo_grupo, t.motivo_opcion, t.categoria_falla, t.solicitante_nombre, t.tecnico_nombre, t.area_afectada, t.descripcion_problema))) > 0)
      AND (
        $7 = 'todos'
        OR ($7 = 'cerrados' AND t.estado IN ('cerrado', 'rechazado', 'cancelado'))
        OR ($7 = 'activos' AND t.estado NOT IN ('cerrado', 'rechazado', 'cancelado'))
        OR ($7 = 'recibidos' AND t.estado IN ('nuevo', 'abierto', 'pendiente_aprobacion', 'asignado'))
        OR ($7 = 'en_proceso' AND t.estado = 'en_proceso')
        OR ($7 = 'finalizados' AND t.estado IN ('cerrado', 'resuelto'))
      )
      AND (NOT $8::boolean OR t.tecnico_id = $2)
      AND ($9::text IS NULL OR ${TICKET_BASE_SQL} = $9::text)
      AND ($10::text = 'all' OR ($10::text = 'unassigned' AND t.tecnico_id IS NULL) OR ($10::text = 'id' AND t.tecnico_id = $11::int))
      AND ($12::text IS NULL OR ($12::text = 'urgente' AND lower(COALESCE(t.prioridad, '')) IN ('urgente', 'critica')) OR lower(COALESCE(t.prioridad, '')) = $12::text)
      AND ($13::date IS NULL OR (t.created_at AT TIME ZONE 'America/Mexico_City')::date >= $13::date)
      AND ($14::date IS NULL OR (t.created_at AT TIME ZONE 'America/Mexico_City')::date <= $14::date)
    ORDER BY t.id DESC
    LIMIT $15::int`,
    [
      ...visibilityParams(user),
      before,
      query.trim(),
      state,
      assignedOnly,
      baseFilter,
      techMode,
      techIdNum,
      priorityFilter,
      fromStr,
      toStr,
      safeLimit,
    ]
  );
  return rows;
}
async function summary(user, db = pool) {
  return (await db.query(`SELECT count(*) FILTER(WHERE t.estado='nuevo')::int AS nuevos,
    count(*) FILTER(WHERE t.estado NOT IN ('cerrado','rechazado','cancelado'))::int AS activos,
    count(*) FILTER(WHERE t.tecnico_id=$2 AND t.estado NOT IN ('cerrado','rechazado','cancelado'))::int AS mios
    FROM tickets_mantenimiento t WHERE ${visibilitySql}`,visibilityParams(user))).rows[0];
}
async function detail(user, id, db = pool) {
  const t = await load(db, id);
  if (!canRead(user, t)) throw fail(404, 'Ticket no encontrado.');
  // Do not return private legacy bearer hashes or inventory secrets.
  const { cliente_token_hash, ...ticket } = t;
  ticket.eventos = (await db.query('SELECT id,tipo,actor_nombre,datos,created_at FROM ticket_eventos WHERE ticket_id=$1 ORDER BY id', [id])).rows;
  ticket.tiene_pdf = (await db.query('SELECT ticket_id FROM reportes_tickets WHERE ticket_id=$1', [id])).rowCount > 0;
  ticket.equipo_detalle = ticket.equipo_id ? (await db.query(
    'SELECT id, hostname, serial, marca, modelo FROM equipos WHERE id=$1', [ticket.equipo_id]
  )).rows[0] || null : null;
  return ticket;
}
async function assign(user, id, targetId, reason, dbPool = pool) {
  if (!staff(user) || (!manager(user) && Number(targetId) !== Number(user.id))) throw fail(403, 'No puedes asignar ese responsable.');
  if (!positive(targetId)) throw fail(400, 'Responsable inválido.');
  return transaction(dbPool, async db => {
    const ticket = await load(db, id, true); editable(ticket);
    if (!manager(user) && !canRead(user,ticket)) throw fail(403, 'El ticket no está en tu ámbito de atención.');
    if (!manager(user) && ticket.tecnico_id && Number(ticket.tecnico_id) !== Number(user.id)) throw fail(403, 'El ticket está asignado a otro técnico.');
    const target = (await db.query(`SELECT u.id,e.nombre FROM usuarios u JOIN empleados e ON e.id=u.empleado_id
      WHERE u.id=$1 AND e.estado='activo' AND e.role IN ('admin','supervisor','tecnico')`, [targetId])).rows[0];
    if (!target) throw fail(400, 'Responsable inactivo o sin permisos TI.');
    const reassign = ticket.tecnico_id && Number(ticket.tecnico_id) !== Number(target.id);
    if (Number(ticket.tecnico_id) === Number(target.id)) return ticket;
    if (reassign && reason) reason = text(reason, 'Motivo', 1, 1000);
    await db.query(`UPDATE tickets_mantenimiento SET tecnico_id=$2,tecnico_nombre=$3,
      estado=CASE WHEN estado IN ('nuevo','pendiente_aprobacion','abierto') THEN 'asignado' ELSE estado END,
      fecha_asignado=COALESCE(fecha_asignado,now()),fecha_abierto=COALESCE(fecha_abierto,now()),updated_at=now() WHERE id=$1`, [id, target.id, target.nombre]);
    if (reassign) await db.query('INSERT INTO reasignaciones_tickets(ticket_id,tecnico_anterior_id,tecnico_nuevo_id,autor_id) VALUES($1,$2,$3,$4)', [id, ticket.tecnico_id, target.id, user.id]);
    await event(db, id, user, reassign ? 'reasignado' : 'asignado', { responsable: target.nombre, motivo: reason || null });
    await db.query("INSERT INTO notificaciones_tickets(usuario_id,ticket_id,tipo) VALUES($1,$2,'ticket_asignado')", [target.id, id]);
    return load(db, id);
  });
}
async function startAttention(user, id, dbPool = pool) {
  return transaction(dbPool, async db => {
    const t = await load(db, id, true); editable(t);
    if (!canWork(user, t) || Number(t.tecnico_id) !== Number(user.id)) throw fail(403, 'Inicia la atención como responsable asignado.');
    if (!['abierto','asignado'].includes(t.estado)) throw fail(409, 'Primero asigna o toma el ticket.');
    await db.query("UPDATE tickets_mantenimiento SET estado='en_proceso',fecha_inicio_atencion=COALESCE(fecha_inicio_atencion,now()),updated_at=now() WHERE id=$1", [id]);
    await event(db, id, user, 'atencion_iniciada'); return load(db, id);
  });
}
function parseQr(raw) {
  const value = text(String(raw || ''), 'QR', 1, 500);
  if (/^#\d+$/.test(value) && positive(value.slice(1))) return { id: Number(value.slice(1)) };
  if (/^\d+$/.test(value) && positive(value)) return { id: Number(value) };
  if (/^EQ:\d+$/i.test(value) && positive(value.slice(3))) return { id: Number(value.slice(3)) };
  if (/^[A-Za-z0-9][A-Za-z0-9_.-]{0,149}$/.test(value)) return { lookup: value };
  try {
    const url = new URL(value.startsWith('/') || value.startsWith('scan/') ? value.replace(/^scan\//,'/scan/') : value,'http://qr.local.invalid');
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error();
    const path = url.pathname.match(/^\/(?:equipo|equipos|scan)\/([^/]+)\/?$/)?.[1];
    const identifier = path ? decodeURIComponent(path) : url.searchParams.get('equipo');
    const serial = url.searchParams.get('sn') || url.searchParams.get('serial');
    if (serial && /^[^\s]{1,100}$/.test(serial)) return { serial: serial.trim(), id: positive(identifier) ? Number(identifier) : null };
    if (positive(identifier)) return { id: Number(identifier) };
    if (identifier && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,149}$/.test(identifier)) return { lookup: identifier };
  } catch { /* Fall through: arbitrary URLs or executable QR payloads are rejected. */ }
  throw fail(400, 'El QR no identifica un equipo válido.');
}
async function equipmentByQr(raw, db = pool) {
  const qr = parseQr(raw);
  const params = qr.id && qr.serial ? [qr.id, qr.serial] : [qr.id || qr.serial || qr.lookup];
  const where = qr.id && qr.serial ? 'id=$1 AND lower(serial)=lower($2)' : qr.id ? 'id=$1' : qr.serial ? 'lower(serial)=lower($1)' : '(lower(hostname)=lower($1) OR lower(serial)=lower($1))';
  const { rows } = await db.query(`SELECT id,hostname,serial,marca,modelo,empleado_id,estado_id FROM equipos WHERE ${where} ORDER BY id LIMIT 2`, params);
  if (!rows.length) throw fail(404, 'Equipo no encontrado.');
  if (rows.length > 1) throw fail(409, 'El hostname está duplicado. Escanea una etiqueta con ID de equipo.');
  if (rows[0].estado_id === 4) throw fail(409, 'El equipo está dado de baja.');
  return rows[0];
}
async function associate(user, id, input, dbPool = pool) {
  return transaction(dbPool, async db => {
    const ticket = await load(db, id, true); editable(ticket);
    if (!canWork(user, ticket) || ticket.estado !== 'en_proceso') throw fail(403, 'La vinculación requiere una atención en proceso y su responsable.');
    if (input.no_aplica === true) {
      const reason = text(input.motivo, 'Motivo de no aplicar equipo', 5, 1000);
      await db.query(`UPDATE tickets_mantenimiento SET equipo_id=NULL,equipo_qr=NULL,equipo_vinculado_por=NULL,equipo_vinculado_at=NULL,
        equipo_justificacion=NULL,sin_equipo_motivo=$2,updated_at=now() WHERE id=$1`, [id, reason]);
      await event(db, id, user, 'sin_equipo', { motivo: reason });
    } else {
      const equipment = await equipmentByQr(input.qr, db);
      const differs = Number(equipment.empleado_id) !== Number(ticket.empleado_id);
      const reason = input.justificacion ? text(input.justificacion, 'Justificación del equipo', 1, 1000) : null;
      await db.query(`UPDATE tickets_mantenimiento SET equipo_id=$2,equipo_qr=$3,equipo_vinculado_por=$4,equipo_vinculado_at=now(),
        equipo_justificacion=$5,sin_equipo_motivo=NULL,updated_at=now() WHERE id=$1`, [id, equipment.id, String(input.qr), user.id, reason]);
      await event(db, id, user, 'equipo_vinculado', { equipo: equipment, justificacion: reason });
    }
    return load(db, id);
  });
}
async function buildDocument(id, dbPool = pool, renderer = createTicketReportPdf) {
  try {
    return await transaction(dbPool, async db => {
      const ticket = await load(db, id, true);
      const exists = await db.query('SELECT pdf FROM reportes_tickets WHERE ticket_id=$1', [id]);
      if (exists.rows[0]) return exists.rows[0].pdf;
      if (!ticket.cierre_snapshot) throw fail(409, 'El ticket histórico no tiene una captura de cierre. Su documento se conserva sin reconstruirlo.');
      const snapshot = ticket.cierre_snapshot;
      // Preserve the original R4PTI1 template. New workflow information is
      // mapped to its existing motive, observations and solution cells.
      const printable = printableTicket(snapshot);
      const pdf = await renderer(printable, { allowUnrated: true });
      await db.query('INSERT INTO reportes_tickets(ticket_id,pdf) VALUES($1,$2)', [id, pdf]);
      await db.query("UPDATE tickets_mantenimiento SET documento_estado='listo',documento_error=NULL WHERE id=$1", [id]);
      const safeFolio = String(ticket.folio || `TCK-${id}`).replace(/[^A-Za-z0-9_-]/g, '');
      await archivePdfSafely({
        category: '01_Tickets_Mesa_Ayuda',
        date: ticket.fecha_resolucion || ticket.updated_at || new Date(),
        filename: `${safeFolio}.pdf`,
        pdfBuffer: pdf,
        metadata: { folio: ticket.folio, empresa: ticket.empresa }
      });
      return pdf;
    });
  } catch (error) {
    await dbPool.query("UPDATE tickets_mantenimiento SET documento_estado='error',documento_error='No fue posible generar el PDF. Reintenta la descarga.' WHERE id=$1 AND cierre_snapshot IS NOT NULL AND NOT EXISTS(SELECT 1 FROM reportes_tickets WHERE ticket_id=$1)", [id]);
    throw error;
  }
}

function printableTicket(snapshot) {
  if (snapshot?.workflow_version !== 2) return snapshot;
  return {
    ...snapshot,
    // The description cell must contain exactly what the requester wrote.
    descripcion_problema: snapshot.descripcion_problema,
    // Keep the original R4PTI1 cells clean: maintenance/evidence metadata
    // remains in the immutable snapshot and history, not in the PDF text.
    solucion_tecnico: snapshot.solucion_tecnico,
    observaciones_tecnico: snapshot.observaciones_tecnico || ''
  };
}
async function closeTicket(user, id, input, dbPool = pool, renderer = createTicketReportPdf) {
  const diagnosis = text(input.diagnostico, 'Diagnóstico', 5), solution = text(input.solucion, 'Solución', 5);
  const observations = input.observaciones ? text(input.observaciones, 'Observaciones', 1) : '';
  const projectName = text(input.proyecto_nombre || 'Base Peru', 'Nombre del Proyecto', 1, 150);
  if (!['Base Peru','Base YL'].includes(projectName)) throw fail(400, 'Selecciona un Nombre del Proyecto válido.');
  const documentCompany = text(input.empresa_documento || 'ITZAMNA', 'Empresa del documento', 1, 30).toUpperCase();
  if (!['ITZAMNA','MCCLICK'].includes(documentCompany)) throw fail(400, 'Selecciona una empresa válida.');
  const rating = closingRating(input.calificacion);
  const result = await transaction(dbPool, async db => {
    const t = await load(db, id, true);
    if (!canWork(user, t)) throw fail(403, 'No puedes cerrar este ticket.');
    if (t.cierre_snapshot) {
      const savedRating = t.cierre_snapshot.calificacion_servicio == null ? null : Number(t.cierre_snapshot.calificacion_servicio);
      if (t.cierre_snapshot.diagnostico_tecnico !== diagnosis || t.cierre_snapshot.solucion_tecnico !== solution || (t.cierre_snapshot.observaciones_tecnico || '') !== observations || t.cierre_snapshot.proyecto_nombre !== projectName || t.cierre_snapshot.empresa_documento !== documentCompany || (rating !== null && savedRating !== rating)) throw fail(409,'El ticket ya fue cerrado. Sus datos de cierre se conservan sin cambios.');
      return { ticket: t, repetido: true };
    }
    editable(t);
    if (t.estado !== 'en_proceso' || !t.tecnico_id) throw fail(409, 'Inicia la atención antes de cerrar.');
    if (!(t.equipo_id && t.equipo_qr && t.equipo_vinculado_por) && !t.sin_equipo_motivo) throw fail(400, 'Escanea el QR del equipo o indica el motivo de No aplica equipo.');
    const equipment = t.equipo_id ? (await db.query('SELECT id,hostname,serial,marca,modelo,empleado_id FROM equipos WHERE id=$1 FOR SHARE', [t.equipo_id])).rows[0] : null;
    if (t.equipo_id && !equipment) throw fail(409, 'El equipo vinculado ya no existe.');
    let maintenance = null;
    if (input.mantenimiento_id || t.mantenimiento_id) {
      maintenance = (await db.query(`SELECT id,equipo_id,tipo_mantenimiento,estado,fecha_realizado,trabajo_realizado,material_utilizado,
        imagenes_evidencia,firma_responsable,firma_tecnico FROM mantenimientos WHERE id=$1 AND equipo_id=$2 AND estado='completado'`, [input.mantenimiento_id || t.mantenimiento_id, t.equipo_id])).rows[0];
      if (!maintenance) throw fail(400, 'El mantenimiento debe estar finalizado y pertenecer al equipo.');
      maintenance.insumos = (await db.query(`SELECT mi.insumo_id,i.codigo,i.nombre,mi.cantidad FROM mantenimiento_insumos mi
        JOIN insumos i ON i.id=mi.insumo_id WHERE mi.mantenimiento_id=$1 ORDER BY mi.id`, [maintenance.id])).rows;
    }
    const actor = await person(db, user), ended = new Date().toISOString();
    const folioPrefix = documentCompany === 'MCCLICK' ? 'MCC' : 'ITZ';
    let finalFolio = t.folio;
    if (!finalFolio.startsWith(`${folioPrefix}-`)) {
      const sequence = folioPrefix === 'MCC' ? 'ticket_workflow_folio_mcc_seq' : 'ticket_workflow_folio_itz_seq';
      const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).replaceAll('-', '');
      finalFolio = `${folioPrefix}-${date}-${String((await db.query(`SELECT nextval('${sequence}') AS n`)).rows[0].n).padStart(6, '0')}`;
    }
    const events = (await db.query('SELECT tipo,actor_nombre,datos,created_at FROM ticket_eventos WHERE ticket_id=$1 ORDER BY id',[id])).rows;
    const snapshotRating = rating ?? t.calificacion_servicio ?? null;
    const snapshot = { ...t, folio: finalFolio, folio_original: t.folio === finalFolio ? undefined : t.folio, cliente_token_hash: undefined, cierre_snapshot: undefined, estado: 'cerrado', diagnostico_tecnico: diagnosis, proyecto_nombre: projectName, empresa_documento: documentCompany,
      solucion_tecnico: solution, observaciones_tecnico: observations, fecha_resolucion: ended, calificacion_servicio: snapshotRating,
      fecha_calificacion: rating === null ? t.fecha_calificacion : ended,
      cerrado_por: { id: user.id, ...actor }, equipo: equipment, mantenimiento: maintenance,
      eventos: [...events,{tipo:'cerrado',actor_nombre:user.nombre,created_at:ended,datos:{}}, ...(rating === null ? [] : [{tipo:'encuesta_respondida_en_cierre',actor_nombre:user.nombre,created_at:ended,datos:{calificacion:rating,origen:'cliente_presente'}}])],
      equipo_hostname: equipment?.hostname, equipo_serial: equipment?.serial, equipo_marca: equipment?.marca, equipo_modelo: equipment?.modelo };
    await db.query(`UPDATE tickets_mantenimiento SET estado='cerrado',folio=$11,diagnostico_tecnico=$2,solucion_tecnico=$3,observaciones_tecnico=$4,proyecto_nombre=$5,empresa_documento=$6,
      fecha_resolucion=$7,calificacion_servicio=$8,fecha_calificacion=CASE WHEN $8::int IS NULL THEN fecha_calificacion ELSE $7 END,
      calificacion_pendiente=false,cierre_snapshot=$9,documento_estado='pendiente',
      mantenimiento_id=COALESCE($10,mantenimiento_id),updated_at=now() WHERE id=$1`, [id, diagnosis, solution, observations, projectName, documentCompany, ended, rating, snapshot, maintenance?.id || null, finalFolio]);
    await event(db, id, user, 'cerrado', { equipo_id: t.equipo_id, sin_equipo_motivo: t.sin_equipo_motivo, folio_anterior: t.folio === finalFolio ? null : t.folio, folio_final: finalFolio });
    if (rating !== null) await event(db, id, user, 'encuesta_respondida_en_cierre', { calificacion: rating, origen: 'cliente_presente' });
    return { ticket: await load(db, id), repetido: false };
  });
  try { await buildDocument(id, dbPool, renderer); result.documento_estado = 'listo'; }
  catch { result.documento_estado = 'error'; }
  return result;
}
async function rate(user, id, rating, comment, dbPool = pool) {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw fail(400, 'Califica de 1 a 5.');
  const result = await transaction(dbPool, async db => {
    const t = await load(db, id, true);
    if (!isCreator(user,t) && Number(t.empleado_id) !== Number(user.empleado_id)) throw fail(404, 'Ticket no encontrado.');
    if (t.estado !== 'cerrado') throw fail(409, 'La encuesta está disponible después del cierre.');
    if (t.calificacion_servicio) throw fail(409, 'La encuesta ya fue respondida.');
    const comments = String(comment || '').slice(0, 2000);
    await db.query(`UPDATE tickets_mantenimiento
      SET calificacion_servicio=$2,comentarios_cierre=$3,fecha_calificacion=now(),calificacion_pendiente=false,
          cierre_snapshot = CASE WHEN cierre_snapshot IS NULL THEN cierre_snapshot ELSE jsonb_set(jsonb_set(cierre_snapshot, '{calificacion_servicio}', to_jsonb($2::int), true), '{comentarios_cierre}', to_jsonb($3::text), true) END
      WHERE id=$1`, [id, rating, comments]);
    await db.query("SET LOCAL app.allow_pdf_replace = 'true'");
    await db.query('DELETE FROM reportes_tickets WHERE ticket_id=$1', [id]);
    await event(db, id, user, 'encuesta_respondida', { calificacion: rating }); return { ok: true };
  });
  try { await buildDocument(id, dbPool); result.documento_estado = 'listo'; }
  catch { result.documento_estado = 'error'; }
  return result;
}
module.exports = { createTicket, listTickets, summary, detail, assign, startAttention, associate, closeTicket, buildDocument, rate, load,
  canRead, canWork, staff, manager, parseQr, equipmentByQr, event, text, closingRating, transaction, printableTicket };
