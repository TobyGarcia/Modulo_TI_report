const express = require('express');
const crypto = require('crypto');
const { centroPorEquipo } = require('../services/centro-stock.service');
const { consumir, devolver } = require('../services/stock-consumo.service');
const pool = require('../config/db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');
const { sendScheduledMaintenanceEmail } = require('../services/email.service');
const { buildProgramaAnualWorkbook } = require('../services/excel.service');
const { buildPlanPorCelda, buildRealPorCelda } = require('../services/programa-anual.service');

const router = express.Router();

const UNASSIGNED_LABELS = new Set(['sin asignar', 'no asignado', 'no asignado (resguardo)', 'resguardo']);
let confirmacionColumnsReady = false;
let programaAnualTablesReady = false;

function parseTareaR1PTI1(value, fallback = null) {
  if (value === undefined || value === null || value === '') return fallback;
  const parsed = Number.parseInt(value, 10);
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 4) return parsed;
  return fallback;
}

async function ensureProgramaAnualTables(db = pool) {
  if (programaAnualTablesReady) return;
  try {
    await db.query(`
      ALTER TABLE tipos_equipo ADD COLUMN IF NOT EXISTS codigo_r1pti1 VARCHAR(10);
      ALTER TABLE tipos_equipo ADD COLUMN IF NOT EXISTS seccion VARCHAR(60) DEFAULT 'INFRAESTRUCTURA';
      ALTER TABLE tipos_equipo ADD COLUMN IF NOT EXISTS frecuencia VARCHAR(40);
      ALTER TABLE tipos_equipo ADD COLUMN IF NOT EXISTS orden_programa INT;
      UPDATE tipos_equipo SET orden_programa = id WHERE orden_programa IS NULL;
      ALTER TABLE mantenimientos ADD COLUMN IF NOT EXISTS tarea_r1pti1 SMALLINT;
      CREATE INDEX IF NOT EXISTS idx_mantenimientos_estado_fechas ON mantenimientos (estado, fecha_programada, fecha_realizado);
      CREATE TABLE IF NOT EXISTS programa_mantenimiento_anual (
        id SERIAL PRIMARY KEY,
        anio INT NOT NULL,
        base VARCHAR(60) NOT NULL DEFAULT 'PERU',
        tipo_equipo_id INT NOT NULL REFERENCES tipos_equipo(id) ON DELETE CASCADE,
        mes SMALLINT NOT NULL CHECK (mes BETWEEN 1 AND 12),
        semana SMALLINT NOT NULL CHECK (semana BETWEEN 1 AND 5),
        plan_tarea VARCHAR(20),
        real_tarea_manual VARCHAR(20),
        notas TEXT,
        updated_by INT REFERENCES usuarios(id),
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE programa_mantenimiento_anual ADD COLUMN IF NOT EXISTS base VARCHAR(60) NOT NULL DEFAULT 'PERU';
      ALTER TABLE programa_mantenimiento_anual DROP CONSTRAINT IF EXISTS programa_mantenimiento_anual_anio_tipo_equipo_id_mes_semana_key;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_programa_anual_unique_base ON programa_mantenimiento_anual (anio, base, tipo_equipo_id, mes, semana);
      CREATE TABLE IF NOT EXISTS programa_mantenimiento_meta (
        anio INT NOT NULL,
        base VARCHAR(60) NOT NULL DEFAULT 'PERU',
        notas TEXT,
        updated_by INT REFERENCES usuarios(id),
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (anio, base)
      );
      ALTER TABLE programa_mantenimiento_meta ADD COLUMN IF NOT EXISTS base VARCHAR(60) NOT NULL DEFAULT 'PERU';
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'programa_mantenimiento_meta_pkey'
            AND array_length(conkey, 1) = 1
        ) THEN
          ALTER TABLE programa_mantenimiento_meta DROP CONSTRAINT programa_mantenimiento_meta_pkey;
          ALTER TABLE programa_mantenimiento_meta ADD PRIMARY KEY (anio, base);
        END IF;
      END $$;
    `);
    programaAnualTablesReady = true;
  } catch (err) {
    console.warn('No se pudieron verificar tablas de programa anual R1PTI1:', err.message);
  }
}

async function ensureConfirmacionColumns(db = pool) {
  if (confirmacionColumnsReady) return;
  try {
    await db.query(`
      ALTER TABLE mantenimientos ADD COLUMN IF NOT EXISTS confirmacion_usuario VARCHAR(30);
      ALTER TABLE mantenimientos ADD COLUMN IF NOT EXISTS confirmacion_token VARCHAR(128);
      ALTER TABLE mantenimientos ADD COLUMN IF NOT EXISTS confirmado_at TIMESTAMP;
      ALTER TABLE mantenimientos ADD COLUMN IF NOT EXISTS correo_confirmacion_enviado BOOLEAN DEFAULT FALSE;
    `);
    confirmacionColumnsReady = true;
  } catch (err) {
    console.warn('No se pudieron verificar columnas de confirmación en mantenimientos:', err.message);
  }
}

function normalizeDateOnly(value) {
  if (!value) return '';
  if (value instanceof Date) return value.toISOString().split('T')[0];
  return String(value).split('T')[0];
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolvePublicApiBaseUrl(req) {
  const configured = (
    process.env.PUBLIC_API_URL ||
    process.env.PUBLIC_APP_URL ||
    process.env.APP_URL ||
    process.env.PUBLIC_QR_BASE_URL ||
    ''
  ).trim().replace(/\/+$/, '');
  if (configured) return configured;

  if (process.env.NODE_ENV === 'production') {
    const corsHttps = (process.env.CORS_ORIGINS || '')
      .split(',')
      .map((v) => v.trim().replace(/\/+$/, ''))
      .find((v) => v.startsWith('https://'));
    if (corsHttps) return corsHttps;
  }

  const host = req.get('host');
  if (host) {
    return `${req.protocol || 'http'}://${host}`;
  }
  return 'http://localhost:3000';
}

async function findAssignedEmployeeForEquipment(db, equipoId) {
  const eqRes = await db.query(
    'SELECT id, hostname, marca, modelo, serial, personal_asignado, empleado_id FROM equipos WHERE id = $1',
    [equipoId]
  );
  const equipment = eqRes.rows[0] || null;
  if (!equipment) return { equipment: null, employee: null };

  let employee = null;
  if (equipment.empleado_id) {
    const empRes = await db.query(
      'SELECT id, nombre, email FROM empleados WHERE id = $1',
      [equipment.empleado_id]
    );
    employee = empRes.rows[0] || null;
  } else {
    const assignedName = String(equipment.personal_asignado || '').trim();
    if (assignedName && !UNASSIGNED_LABELS.has(assignedName.toLowerCase())) {
      const empRes = await db.query(
        'SELECT id, nombre, email FROM empleados WHERE LOWER(TRIM(nombre)) = LOWER(TRIM($1)) LIMIT 1',
        [assignedName]
      );
      employee = empRes.rows[0] || null;
    }
  }
  return { equipment, employee };
}

async function notifyMaintenanceConfirmation({ req, maintenance, isReschedule = false }) {
  try {
    await ensureConfirmacionColumns();
    const { equipment, employee } = await findAssignedEmployeeForEquipment(pool, maintenance.equipo_id);
    if (!equipment) {
      return { sent: false, skipped: true, recipient: null, reason: 'Equipo no encontrado' };
    }

    const email = String(employee?.email || '').trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return {
        sent: false,
        skipped: true,
        recipient: null,
        reason: employee
          ? `El usuario ${employee.nombre} no tiene un correo electrónico válido`
          : 'El equipo no tiene un usuario asignado con correo válido'
      };
    }

    const token = crypto.randomBytes(24).toString('hex');
    await pool.query(
      `UPDATE mantenimientos
       SET confirmacion_token = $1,
           confirmacion_usuario = 'pendiente',
           confirmado_at = NULL,
           correo_confirmacion_enviado = FALSE,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [token, maintenance.id]
    );
    maintenance.confirmacion_usuario = 'pendiente';
    maintenance.confirmado_at = null;
    maintenance.correo_confirmacion_enviado = false;

    const baseUrl = resolvePublicApiBaseUrl(req);
    const confirmUrl = `${baseUrl}/api/mantenimientos/confirmar/${token}`;
    const rescheduleUrl = `${baseUrl}/api/mantenimientos/confirmar/${token}?accion=reprogramar`;

    const emailResult = await sendScheduledMaintenanceEmail({
      to: { email, name: employee.nombre || equipment.personal_asignado || 'Usuario' },
      equipment,
      schedule: maintenance,
      confirmUrl,
      rescheduleUrl,
      isReschedule
    });

    if (!emailResult.skipped && !emailResult.error) {
      await pool.query(
        'UPDATE mantenimientos SET correo_confirmacion_enviado = TRUE WHERE id = $1',
        [maintenance.id]
      );
      maintenance.correo_confirmacion_enviado = true;
      return { sent: true, skipped: false, recipient: email, reason: null };
    }

    return {
      sent: false,
      skipped: Boolean(emailResult.skipped),
      recipient: email,
      reason: emailResult.error || emailResult.reason || 'No se pudo enviar el correo'
    };
  } catch (err) {
    console.warn('Error en notifyMaintenanceConfirmation:', err.message);
    return {
      sent: false,
      skipped: false,
      recipient: null,
      reason: err.message || 'Error inesperado al enviar correo'
    };
  }
}

function renderConfirmationHtml({ title, badge, message, detailRows = [], isError = false }) {
  const rowsHtml = detailRows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:8px 12px;color:#78350f;font-weight:bold;width:140px;border-bottom:1px solid #fde68a">${escapeHtml(label)}</td><td style="padding:8px 12px;color:#1c1917;border-bottom:1px solid #fde68a">${escapeHtml(value)}</td></tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)} · Mantenimiento TI</title>
</head>
<body style="margin:0;padding:24px;font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;background:#f5f5f4;color:#1c1917;">
  <div style="max-width:540px;margin:32px auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e7e5e4;box-shadow:0 10px 25px rgba(28,25,23,0.08);">
    <div style="background:#1c1917;padding:22px 24px;border-bottom:3px solid #e6b520;">
      <span style="display:inline-block;background:${isError ? '#78350f' : '#e6b520'};color:${isError ? '#fef3c7' : '#1c1917'};font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.06em;padding:4px 10px;border-radius:999px;">${escapeHtml(badge)}</span>
      <h1 style="margin:10px 0 0;font-size:20px;color:#ffffff;">${escapeHtml(title)}</h1>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 16px;font-size:15px;line-height:1.55;color:#44403c;">${escapeHtml(message)}</p>
      ${rowsHtml ? `<table style="width:100%;border-collapse:collapse;background:#fffbeb;border:1px solid #fde68a;border-radius:10px;font-size:13px;margin-bottom:16px;">${rowsHtml}</table>` : ''}
      <p style="margin:0;font-size:12px;color:#78716c;">Puedes cerrar esta ventana de forma segura.</p>
    </div>
  </div>
</body>
</html>`;
}

// Helper para calcular la siguiente fecha a 6 meses dentro del rango de Lunes a Sábado
function calcularProximaFecha6Meses(fechaBase) {
  const d = new Date(fechaBase || Date.now());
  d.setMonth(d.getMonth() + 6);
  // Si cae en Domingo (0), sumar 1 día para moverlo al Lunes (1)
  if (d.getDay() === 0) {
    d.setDate(d.getDate() + 1);
  }
  return d.toISOString().split('T')[0];
}

// La agenda preventiva se trabaja en horario laboral; se conserva compatibilidad
// con los registros históricos que almacenaban la hora como "09:00 AM".
function normalizarHoraAgenda(hora) {
  const value = String(hora || '').trim();
  const amPm = value.match(/^(0?[1-9]|1[0-2]):00\s*(AM|PM)$/i);
  let hour = null;
  if (amPm) {
    hour = Number(amPm[1]);
    if (amPm[2].toUpperCase() === 'PM' && hour !== 12) hour += 12;
    if (amPm[2].toUpperCase() === 'AM' && hour === 12) hour = 0;
  } else if (/^(0[9]|1[0-6]):00$/.test(value)) {
    hour = Number(value.slice(0, 2));
  }
  return hour !== null && hour >= 9 && hour <= 16 ? `${String(hour).padStart(2, '0')}:00` : null;
}

// Listar mantenimientos con opción de filtrado (Protegido)
router.get('/', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    const { equipo_id, estado, tipo_mantenimiento, q, mi_base } = req.query;
    let query = `
      SELECT 
        m.*,
        e.tipo_equipo_id,
        e.hostname,
        e.serial,
        e.marca,
        e.modelo,
        e.ciudad as equipo_ciudad,
        e.personal_asignado as equipo_personal_asignado,
        e.area as equipo_area,
        e.empresa as equipo_empresa,
        e.so as equipo_so,
        e.cpu as equipo_cpu,
        e.ram_capacidad as equipo_ram,
        e.disco_capacidad as equipo_disco
      FROM mantenimientos m
      JOIN equipos e ON m.equipo_id = e.id
      LEFT JOIN empleados emp ON e.empleado_id = emp.id
      WHERE 1=1
    `;
    const params = [];
    let paramIdx = 1;

    if (mi_base === 'true' && req.user?.empleado_id) {
      const techRes = await pool.query(
        `SELECT emp.base_id, b.nombre AS base_nombre
         FROM empleados emp
         LEFT JOIN catalogos_bases b ON b.id = emp.base_id
         WHERE emp.id = $1
         LIMIT 1`,
        [req.user.empleado_id]
      );
      const baseId = techRes.rows[0]?.base_id || null;
      const baseNombre = (techRes.rows[0]?.base_nombre || '').trim();
      if (baseId) {
        const baseIdx = paramIdx++;
        params.push(baseId);
        const nameIdx = paramIdx++;
        params.push(baseNombre);
        const empIdx = paramIdx++;
        params.push(req.user.empleado_id);
        query += ` AND (
          emp.base_id = $${baseIdx} OR
          (TRIM($${nameIdx}) <> '' AND LOWER(TRIM(COALESCE(e.ciudad, ''))) = LOWER(TRIM($${nameIdx}))) OR
          m.tecnico_id = $${empIdx}
        )`;
      } else if (req.user.role === 'tecnico') {
        query += ` AND m.tecnico_id = $${paramIdx++}`;
        params.push(req.user.empleado_id);
      }
    }

    if (equipo_id) {
      query += ` AND m.equipo_id = $${paramIdx++}`;
      params.push(parseInt(equipo_id, 10));
    }

    if (estado) {
      query += ` AND LOWER(m.estado) = LOWER($${paramIdx++})`;
      params.push(estado);
    }

    if (tipo_mantenimiento) {
      query += ` AND m.tipo_mantenimiento = $${paramIdx++}`;
      params.push(tipo_mantenimiento);
    }

    if (q) {
      query += ` AND (
        e.hostname ILIKE $${paramIdx} OR 
        e.serial ILIKE $${paramIdx} OR 
        m.tecnico_nombre ILIKE $${paramIdx} OR 
        m.empleado_responsable ILIKE $${paramIdx} OR
        m.trabajo_realizado ILIKE $${paramIdx}
      )`;
      params.push(`%${q}%`);
      paramIdx++;
    }

    query += ' ORDER BY COALESCE(m.fecha_realizado, m.fecha_programada, m.created_at) DESC';

    const result = await pool.query(query, params);
    const mantenimientos = result.rows;

    if (mantenimientos.length > 0) {
      const ids = mantenimientos.map(m => m.id);
      const insumosRes = await pool.query(`
        SELECT 
          mi.id,
          mi.mantenimiento_id,
          mi.insumo_id,
          mi.cantidad,
          i.codigo as insumo_codigo,
          i.nombre as insumo_nombre,
          i.unidad_medida,
          i.presentacion
        FROM mantenimiento_insumos mi
        JOIN insumos i ON mi.insumo_id = i.id
        WHERE mi.mantenimiento_id = ANY($1::int[])
      `, [ids]);

      const insumosMap = {};
      for (const item of insumosRes.rows) {
        if (!insumosMap[item.mantenimiento_id]) {
          insumosMap[item.mantenimiento_id] = [];
        }
        insumosMap[item.mantenimiento_id].push(item);
      }

      for (const m of mantenimientos) {
        m.insumos_usados = insumosMap[m.id] || [];
      }
    }

    res.json(mantenimientos);
  } catch (err) {
    console.error('Error al obtener mantenimientos:', err);
    res.status(500).json({ error: 'Error al consultar mantenimientos' });
  }
});

// Obtener mantenimientos por equipo especifico
router.get('/equipo/:equipoId', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    const { equipoId } = req.params;
    const query = `
      SELECT 
        m.*,
        e.tipo_equipo_id,
        e.hostname,
        e.serial,
        e.marca,
        e.modelo
      FROM mantenimientos m
      JOIN equipos e ON m.equipo_id = e.id
      WHERE m.equipo_id = $1
      ORDER BY COALESCE(m.fecha_realizado, m.fecha_programada, m.created_at) DESC
    `;
    const result = await pool.query(query, [parseInt(equipoId, 10)]);
    res.json(result.rows);
  } catch (err) {
    console.error('Error al obtener historial de mantenimientos:', err);
    res.status(500).json({ error: 'Error al obtener historial del equipo' });
  }
});

// Endpoint público de confirmación con 1 clic (declarado antes de /:id)
router.get('/confirmar/:token', async (req, res) => {
  try {
    await ensureConfirmacionColumns();
    const token = String(req.params.token || '').trim();
    if (!/^[a-f0-9]{48}$/i.test(token)) {
      return res.status(404).type('html').send(
        renderConfirmationHtml({
          title: 'Enlace inválido',
          badge: 'No encontrado',
          message: 'El enlace de confirmación no es válido o ha expirado. Si necesitas confirmar o cambiar tu cita, contacta al área de TI.',
          isError: true
        })
      );
    }

    const result = await pool.query(
      `SELECT m.id, m.fecha_programada, m.hora_programada, m.tecnico_nombre, m.estado,
              e.hostname, e.marca, e.modelo, e.serial
       FROM mantenimientos m
       JOIN equipos e ON e.id = m.equipo_id
       WHERE m.confirmacion_token = $1
       LIMIT 1`,
      [token]
    );

    if (result.rows.length === 0) {
      return res.status(404).type('html').send(
        renderConfirmationHtml({
          title: 'Enlace inválido o expirado',
          badge: 'No encontrado',
          message: 'No encontramos una cita de mantenimiento asociada a este enlace. Es posible que haya sido reprogramada con un enlace más reciente.',
          isError: true
        })
      );
    }

    const maint = result.rows[0];
    const accion = String(req.query.accion || '').trim().toLowerCase();
    const isReschedule = accion === 'reprogramar';

    if (isReschedule) {
      await pool.query(
        `UPDATE mantenimientos
         SET confirmacion_usuario = 'reprogramar_solicitado',
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [maint.id]
      );
    } else {
      await pool.query(
        `UPDATE mantenimientos
         SET confirmacion_usuario = 'confirmado',
             confirmado_at = NOW(),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [maint.id]
      );
    }

    const equipoLabel = [maint.hostname || 'Equipo', [maint.marca, maint.modelo].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
    const detailRows = [
      ['Equipo', equipoLabel],
      ['No. de Serie', maint.serial || 'N/A'],
      ['Fecha', normalizeDateOnly(maint.fecha_programada) || 'Por definir'],
      ['Horario', maint.hora_programada ? `${maint.hora_programada} h` : 'Por definir'],
      ['Técnico', maint.tecnico_nombre || 'Equipo de TI']
    ];

    if (isReschedule) {
      return res.status(200).type('html').send(
        renderConfirmationHtml({
          title: 'Solicitud de cambio de horario registrada',
          badge: 'Cambio solicitado',
          message: 'Hemos notificado al equipo de TI que necesitas reprogramar este mantenimiento. Se pondrán en contacto contigo para acordar un nuevo horario.',
          detailRows
        })
      );
    }

    return res.status(200).type('html').send(
      renderConfirmationHtml({
        title: 'Cita de mantenimiento confirmada',
        badge: 'Confirmado',
        message: 'Gracias por confirmar tu disponibilidad. El equipo de TI atenderá tu equipo en la fecha y horario indicados.',
        detailRows
      })
    );
  } catch (err) {
    console.error('Error al confirmar mantenimiento por token:', err);
    return res.status(500).type('html').send(
      renderConfirmationHtml({
        title: 'Error al procesar confirmación',
        badge: 'Error',
        message: 'Ocurrió un problema al registrar tu respuesta. Por favor intenta nuevamente o contacta al área de TI.',
        isError: true
      })
    );
  }
});

function normalizeProgramaBase(rawBase) {
  const value = String(rawBase || '').trim().toUpperCase();
  if (!value) return 'PERU';
  if (value === 'PERÚ') return 'PERU';
  return value.slice(0, 60);
}

async function loadProgramaAnualData(anio, baseParam = 'PERU') {
  await ensureProgramaAnualTables(pool);
  const base = normalizeProgramaBase(baseParam);
  const [categoriasRes, celdasRes, mantRes, metaRes, basesRes] = await Promise.all([
    pool.query('SELECT id, nombre, descripcion, codigo_r1pti1, seccion, frecuencia, orden_programa FROM tipos_equipo ORDER BY orden_programa NULLS LAST, id ASC'),
    pool.query('SELECT id, anio, base, tipo_equipo_id, mes, semana, plan_tarea, real_tarea_manual, notas, updated_by, updated_at FROM programa_mantenimiento_anual WHERE anio = $1 AND UPPER(base) = $2 ORDER BY tipo_equipo_id ASC, mes ASC, semana ASC', [anio, base]),
    pool.query(
      `SELECT m.id, m.equipo_id, m.tipo_mantenimiento, m.estado, m.fecha_programada, m.hora_programada,
              m.fecha_realizado, m.tecnico_nombre, m.trabajo_realizado, m.observaciones_equipo, m.tarea_r1pti1,
              e.hostname, e.serial, e.tipo_equipo_id, e.ciudad
       FROM mantenimientos m
       JOIN equipos e ON m.equipo_id = e.id
       WHERE m.estado IN ('programado', 'completado', 'realizado')
         AND (EXTRACT(YEAR FROM m.fecha_programada) = $1 OR EXTRACT(YEAR FROM m.fecha_realizado) = $1)
         AND UPPER(TRIM(COALESCE(e.ciudad, ''))) = $2
       ORDER BY COALESCE(m.fecha_programada, m.fecha_realizado) ASC, m.id ASC`,
      [anio, base]
    ),
    pool.query('SELECT anio, base, notas, updated_by, updated_at FROM programa_mantenimiento_meta WHERE anio = $1 AND UPPER(base) = $2', [anio, base]),
    pool.query("SELECT DISTINCT UPPER(TRIM(ciudad)) AS base FROM equipos WHERE ciudad IS NOT NULL AND TRIM(ciudad) <> '' ORDER BY base ASC")
  ]);

  const basesSet = new Set(['PERU', 'YL']);
  for (const row of basesRes.rows || []) {
    if (row.base) basesSet.add(normalizeProgramaBase(row.base));
  }

  const mantRows = mantRes.rows || [];

  return {
    anio,
    base,
    basesDisponibles: [...basesSet],
    categorias: categoriasRes.rows || [],
    celdas: celdasRes.rows || [],
    planPorCelda: buildPlanPorCelda(mantRows, anio),
    realPorCelda: buildRealPorCelda(mantRows, anio),
    notas: metaRes.rows?.[0]?.notas || ''
  };
}

// Programa Anual de Mantenimiento TI (SGI R1PTI1)
router.get('/programa-anual', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    const anio = Number.parseInt(req.query.anio, 10) || new Date().getFullYear();
    if (anio < 2000 || anio > 2100) {
      return res.status(400).json({ error: 'Año inválido' });
    }
    const base = normalizeProgramaBase(req.query.base);
    const data = await loadProgramaAnualData(anio, base);
    res.json(data);
  } catch (err) {
    console.error('Error al consultar programa anual:', err);
    res.status(500).json({ error: 'Error al consultar el programa anual de mantenimiento' });
  }
});

router.put('/programa-anual/celda', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    await ensureProgramaAnualTables(pool);
    const anio = Number.parseInt(req.body.anio, 10);
    const base = normalizeProgramaBase(req.body.base);
    const tipoEquipoId = Number.parseInt(req.body.tipo_equipo_id, 10);
    const mes = Number.parseInt(req.body.mes, 10);
    const semana = Number.parseInt(req.body.semana, 10);

    if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) {
      return res.status(400).json({ error: 'Año inválido' });
    }
    if (!Number.isInteger(tipoEquipoId) || tipoEquipoId <= 0) {
      return res.status(400).json({ error: 'tipo_equipo_id inválido' });
    }
    if (!Number.isInteger(mes) || mes < 1 || mes > 12) {
      return res.status(400).json({ error: 'mes debe estar entre 1 y 12' });
    }
    if (!Number.isInteger(semana) || semana < 1 || semana > 5) {
      return res.status(400).json({ error: 'semana debe estar entre 1 y 5' });
    }

    const planTarea = req.body.plan_tarea != null && String(req.body.plan_tarea).trim() !== ''
      ? String(req.body.plan_tarea).trim().slice(0, 20)
      : null;
    const realTareaManual = req.body.real_tarea_manual != null && String(req.body.real_tarea_manual).trim() !== ''
      ? String(req.body.real_tarea_manual).trim().slice(0, 20)
      : null;
    const notas = req.body.notas != null && String(req.body.notas).trim() !== ''
      ? String(req.body.notas).trim()
      : null;
    const updatedBy = req.user?.id || null;

    const result = await pool.query(
      `INSERT INTO programa_mantenimiento_anual
         (anio, base, tipo_equipo_id, mes, semana, plan_tarea, real_tarea_manual, notas, updated_by, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CURRENT_TIMESTAMP)
       ON CONFLICT (anio, base, tipo_equipo_id, mes, semana)
       DO UPDATE SET
         plan_tarea = EXCLUDED.plan_tarea,
         real_tarea_manual = EXCLUDED.real_tarea_manual,
         notas = EXCLUDED.notas,
         updated_by = EXCLUDED.updated_by,
         updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [anio, base, tipoEquipoId, mes, semana, planTarea, realTareaManual, notas, updatedBy]
    );

    res.json({ celda: result.rows[0] });
  } catch (err) {
    console.error('Error al guardar celda del programa anual:', err);
    res.status(500).json({ error: 'Error al guardar la celda del programa anual' });
  }
});

router.put('/programa-anual/notas', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    await ensureProgramaAnualTables(pool);
    const anio = Number.parseInt(req.body.anio, 10);
    const base = normalizeProgramaBase(req.body.base);
    if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) {
      return res.status(400).json({ error: 'Año inválido' });
    }
    const notas = req.body.notas != null ? String(req.body.notas) : '';
    const updatedBy = req.user?.id || null;

    const result = await pool.query(
      `INSERT INTO programa_mantenimiento_meta (anio, base, notas, updated_by, updated_at)
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
       ON CONFLICT (anio, base)
       DO UPDATE SET
         notas = EXCLUDED.notas,
         updated_by = EXCLUDED.updated_by,
         updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [anio, base, notas, updatedBy]
    );

    res.json({ meta: result.rows[0] });
  } catch (err) {
    console.error('Error al guardar notas del programa anual:', err);
    res.status(500).json({ error: 'Error al guardar las notas del programa anual' });
  }
});

router.get('/programa-anual/excel', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    const anio = Number.parseInt(req.query.anio, 10) || new Date().getFullYear();
    if (anio < 2000 || anio > 2100) {
      return res.status(400).json({ error: 'Año inválido' });
    }
    const base = normalizeProgramaBase(req.query.base);
    const data = await loadProgramaAnualData(anio, base);
    const buffer = buildProgramaAnualWorkbook(data);
    res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.set('Content-Disposition', `attachment; filename="Programa_Anual_R1PTI1_${base}_${anio}.xlsx"`);
    res.send(buffer);
  } catch (err) {
    console.error('Error al exportar Excel de programa anual:', err);
    res.status(500).json({ error: 'Error al generar el Excel del programa anual' });
  }
});

// Obtener un registro de mantenimiento por ID
router.get('/:id', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    const { id } = req.params;
    const query = `
      SELECT 
        m.*,
        e.tipo_equipo_id,
        e.hostname,
        e.serial,
        e.marca,
        e.modelo,
        e.personal_asignado as equipo_personal_asignado,
        e.area as equipo_area,
        e.empresa as equipo_empresa,
        e.so as equipo_so,
        e.cpu as equipo_cpu,
        e.ram_capacidad as equipo_ram,
        e.disco_capacidad as equipo_disco
      FROM mantenimientos m
      JOIN equipos e ON m.equipo_id = e.id
      WHERE m.id = $1
    `;
    const result = await pool.query(query, [parseInt(id, 10)]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Mantenimiento no encontrado' });
    }

    const mantenimiento = result.rows[0];

    // Obtener insumos consumidos en este mantenimiento
    const insumosRes = await pool.query(`
      SELECT 
        mi.id,
        mi.insumo_id,
        mi.cantidad,
        i.codigo as insumo_codigo,
        i.nombre as insumo_nombre,
        i.unidad_medida,
        i.presentacion
      FROM mantenimiento_insumos mi
      JOIN insumos i ON mi.insumo_id = i.id
      WHERE mi.mantenimiento_id = $1
    `, [mantenimiento.id]);

    mantenimiento.insumos_usados = insumosRes.rows;
    res.json(mantenimiento);
  } catch (err) {
    console.error('Error al obtener mantenimiento:', err);
    res.status(500).json({ error: 'Error al consultar mantenimiento' });
  }
});

// Programar mantenimiento futuro (Estado: 'programado')
router.post('/programar', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    await ensureConfirmacionColumns();
    await ensureProgramaAnualTables();
    const {
      equipo_id,
      tipo_mantenimiento,
      fecha_programada,
      hora_programada,
      turno,
      tecnico_nombre,
      observaciones_equipo,
      tarea_r1pti1
    } = req.body;

    if (!equipo_id || !fecha_programada || !tipo_mantenimiento) {
      return res.status(400).json({ error: 'El equipo, la fecha programada y el tipo de mantenimiento son obligatorios' });
    }
    if (tipo_mantenimiento !== 'preventivo') {
      return res.status(400).json({ error: 'La agenda sólo permite programar mantenimientos preventivos' });
    }
    const horaAgenda = normalizarHoraAgenda(hora_programada);
    if (!horaAgenda) {
      return res.status(400).json({ error: 'La hora programada debe estar entre las 09:00 y las 16:00' });
    }

    const tareaR1pti1 = parseTareaR1PTI1(tarea_r1pti1, 2);

    const query = `
      INSERT INTO mantenimientos (
        equipo_id, tipo_mantenimiento, estado, fecha_programada,
        hora_programada, turno, tecnico_nombre, observaciones_equipo, tarea_r1pti1
      ) VALUES ($1, $2, 'programado', $3, $4, $5, $6, $7, $8)
      RETURNING *;
    `;

    const values = [
      parseInt(equipo_id, 10),
      tipo_mantenimiento,
      fecha_programada,
      horaAgenda,
      turno || 'Matutino',
      tecnico_nombre || req.user.nombre,
      observaciones_equipo || '',
      tareaR1pti1
    ];

    const result = await pool.query(query, values);
    const savedRecord = result.rows[0];

    const emailNotification = req.body.enviar_correo !== false
      ? await notifyMaintenanceConfirmation({ req, maintenance: savedRecord, isReschedule: false })
      : { sent: false, skipped: true, recipient: null, reason: 'Envío de correo desactivado' };

    res.status(201).json({ ...savedRecord, emailNotification });
  } catch (err) {
    console.error('Error al agendar mantenimiento:', err);
    res.status(500).json({ error: 'Error al agendar el mantenimiento' });
  }
});

// Levantar reporte de mantenimiento completado (Estado: 'completado')
router.post('/reporte', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  let client;
  try {
    const {
      id, // Opcional: Si se está completando una programación existente
      equipo_id,
      tipo_mantenimiento,
      fecha_realizado,
      turno,
      empleado_responsable,
      area_responsable,
      tecnico_nombre,
      tecnico_no_empleado,
      obs_procesador,
      obs_ram,
      obs_storage,
      obs_cargador,
      observaciones_equipo,
      trabajo_realizado,
      material_utilizado,
      imagenes_evidencia,
      firma_responsable,
      firma_tecnico,
      ticket_id,
      auto_programar_siguiente = true // Habilitado por defecto según requerimiento 3
    } = req.body;

    if (!equipo_id || !tipo_mantenimiento) {
      return res.status(400).json({ error: 'Equipo y tipo de mantenimiento son obligatorios' });
    }

    const ticketId = ticket_id == null ? null : Number(ticket_id);
    if (ticketId !== null && (!Number.isInteger(ticketId) || ticketId <= 0)) {
      return res.status(400).json({ error: 'Ticket inválido' });
    }
    client = await pool.connect();
    await ensureProgramaAnualTables(client);
    await client.query('BEGIN');
    let recetaVersionId = null;
    if (req.body.receta_version_id != null && req.body.receta_version_id !== '') {
      recetaVersionId = Number(req.body.receta_version_id);
      if (!Number.isInteger(recetaVersionId) || recetaVersionId <= 0) throw Object.assign(new Error('Versión de receta inválida'), { status: 400 });
      const receta = await client.query('SELECT id FROM recetas_versiones WHERE id = $1 AND tipo_mantenimiento = $2', [recetaVersionId, tipo_mantenimiento]);
      if (!receta.rowCount) throw Object.assign(new Error('La receta no corresponde al tipo de mantenimiento'), { status: 400 });
    }
    if (ticketId !== null) {
      const ticketResult = await client.query('SELECT id, equipo_id, tecnico_id, estado, mantenimiento_id FROM tickets_mantenimiento WHERE id = $1 FOR UPDATE', [ticketId]);
      const ticket = ticketResult.rows[0];
      if (!ticket) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Ticket no encontrado' });
      }
      if (req.user.role === 'tecnico' && ticket.tecnico_id !== req.user.id) {
        await client.query('ROLLBACK');
        return res.status(403).json({ error: 'Sólo el técnico asignado puede registrar el reporte' });
      }
      if (ticket.estado !== 'en_proceso' || ticket.mantenimiento_id || Number(ticket.equipo_id) !== Number(equipo_id)) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'El ticket debe estar en proceso, sin reporte y corresponder al equipo' });
      }
    }

    const fechaReal = fecha_realizado || new Date();
    const imgsJson = JSON.stringify(imagenes_evidencia || []);
    const tareaR1pti1Input = parseTareaR1PTI1(req.body.tarea_r1pti1, null);
    const tareaR1pti1Default = tipo_mantenimiento === 'preventivo' ? 2 : null;
    let reportRecord;

    if (id) {
      // Actualizar mantenimiento existente programado a completado
      const updateQuery = `
        UPDATE mantenimientos SET
          tipo_mantenimiento = $1,
          estado = 'completado',
          fecha_realizado = $2,
          turno = $3,
          empleado_responsable = $4,
          area_responsable = $5,
          tecnico_nombre = $6,
          tecnico_no_empleado = $7,
          obs_procesador = $8,
          obs_ram = $9,
          obs_storage = $10,
          obs_cargador = $11,
          observaciones_equipo = $12,
          trabajo_realizado = $13,
          material_utilizado = $14,
          imagenes_evidencia = $15,
          firma_responsable = $16,
          firma_tecnico = $17,
          checklist_estado = $20,
          tarea_r1pti1 = COALESCE($21, tarea_r1pti1, CASE WHEN $1 = 'preventivo' THEN 2 ELSE NULL END),
          updated_at = CURRENT_TIMESTAMP
        WHERE id = $18 AND estado = 'programado' AND equipo_id = $19
        RETURNING *;
      `;

      const values = [
        tipo_mantenimiento,
        fechaReal,
        turno || 'Matutino',
        empleado_responsable || '',
        area_responsable || '',
        tecnico_nombre || req.user.nombre,
        tecnico_no_empleado || '',
        obs_procesador || '',
        obs_ram || '',
        obs_storage || '',
        obs_cargador || '',
        observaciones_equipo || '',
        trabajo_realizado || '',
        material_utilizado || '',
        imgsJson,
        firma_responsable || null,
        firma_tecnico || null,
        parseInt(id, 10),
        parseInt(equipo_id, 10),
        req.body.checklist_estado == null ? null : JSON.stringify(req.body.checklist_estado),
        tareaR1pti1Input
      ];

      const result = await client.query(updateQuery, values);
      reportRecord = result.rows[0];
      if (!reportRecord) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'El mantenimiento no está programado para este equipo o ya fue completado' });
      }
    } else {
      // Crear un nuevo reporte directo
      const insertQuery = `
        INSERT INTO mantenimientos (
          equipo_id, tipo_mantenimiento, estado, fecha_realizado,
          turno, empleado_responsable, area_responsable, tecnico_nombre, tecnico_no_empleado,
          obs_procesador, obs_ram, obs_storage, obs_cargador,
          observaciones_equipo, trabajo_realizado, material_utilizado,
          imagenes_evidencia, firma_responsable, firma_tecnico, checklist_estado, tarea_r1pti1
        ) VALUES (
          $1, $2, 'completado', $3,
          $4, $5, $6, $7, $8,
          $9, $10, $11, $12,
          $13, $14, $15,
          $16, $17, $18, $19, $20
        )
        RETURNING *;
      `;

      const values = [
        parseInt(equipo_id, 10),
        tipo_mantenimiento,
        fechaReal,
        turno || 'Matutino',
        empleado_responsable || '',
        area_responsable || '',
        tecnico_nombre || req.user.nombre,
        tecnico_no_empleado || '',
        obs_procesador || '',
        obs_ram || '',
        obs_storage || '',
        obs_cargador || '',
        observaciones_equipo || '',
        trabajo_realizado || '',
        material_utilizado || '',
        imgsJson,
        firma_responsable || null,
        firma_tecnico || null,
        req.body.checklist_estado == null ? null : JSON.stringify(req.body.checklist_estado),
        tareaR1pti1Input ?? tareaR1pti1Default
      ];

      const result = await client.query(insertQuery, values);
      reportRecord = result.rows[0];
    }

    if (ticketId !== null) {
      await client.query('UPDATE tickets_mantenimiento SET mantenimiento_id = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [reportRecord.id, ticketId]);
    }
    if (recetaVersionId) {
      await client.query('UPDATE mantenimientos SET receta_version_id = $1 WHERE id = $2', [recetaVersionId, reportRecord.id]);
      reportRecord.receta_version_id = recetaVersionId;
    }

    // --- Procesar insumos_usados y descontar inventario ---
    const { insumos_usados } = req.body;
    if (Array.isArray(insumos_usados) && insumos_usados.length > 0) {
      const centroStockId = await centroPorEquipo(client, equipo_id);
      await client.query('UPDATE mantenimientos SET centro_stock_id = $1 WHERE id = $2', [centroStockId, reportRecord.id]);
      for (const item of [...insumos_usados].sort((a, b) => Number(a.insumo_id) - Number(b.insumo_id))) {
        const insumoId = Number(item.insumo_id);
        const cant = Number(item.cantidad);
        if (!Number.isInteger(insumoId) || insumoId <= 0 || !Number.isFinite(cant) || cant <= 0) {
          const error = new Error('Insumo o cantidad inválidos');
          error.status = 400;
          throw error;
        }
        await consumir(client, reportRecord.id, insumoId, centroStockId, cant, req.user.id);
      }
    }

    // --- REQUERIMIENTO 3: Ciclo de vida automático a 6 meses (Lunes a Sábado, hora pendiente) ---
    let siguienteMantenimiento = null;
    if (auto_programar_siguiente) {
      const fechaProxima = calcularProximaFecha6Meses(fechaReal);
      const tareaCiclo = parseTareaR1PTI1(reportRecord?.tarea_r1pti1, 2);
      const queryCiclo = `
        INSERT INTO mantenimientos (
          equipo_id, tipo_mantenimiento, estado, fecha_programada,
          hora_programada, turno, tecnico_nombre, observaciones_equipo, tarea_r1pti1
        ) VALUES ($1, 'preventivo', 'programado', $2, 'Pendiente', $3, $4, $5, $6)
        RETURNING *;
      `;
      const valuesCiclo = [
        parseInt(equipo_id, 10),
        fechaProxima,
        turno || 'Matutino',
        tecnico_nombre || req.user.nombre,
        'Ciclo automático programado a 6 meses (Lunes a Sábado).',
        tareaCiclo
      ];
      const resCiclo = await client.query(queryCiclo, valuesCiclo);
      siguienteMantenimiento = resCiclo.rows[0];
    }

    await client.query('COMMIT');
    return res.status(201).json({
      reporte: reportRecord,
      siguiente_ciclo: siguienteMantenimiento
    });
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    console.error('Error al guardar reporte de mantenimiento:', err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Error al registrar el reporte de mantenimiento' });
  } finally {
    if (client) client.release();
  }
});

// Editar un mantenimiento por ID
router.put('/:id', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  const client = await pool.connect();
  try {
    await ensureConfirmacionColumns(client);
    await ensureProgramaAnualTables(client);
    await client.query('BEGIN');
    const { id } = req.params;
    const {
      tipo_mantenimiento,
      estado,
      fecha_programada,
      hora_programada,
      fecha_realizado,
      turno,
      empleado_responsable,
      area_responsable,
      tecnico_nombre,
      tecnico_no_empleado,
      obs_procesador,
      obs_ram,
      obs_storage,
      obs_cargador,
      observaciones_equipo,
      trabajo_realizado,
      material_utilizado,
      imagenes_evidencia,
      firma_responsable,
      firma_tecnico
    } = req.body;

    const esProgramacionPreventiva = estado === 'programado' && fecha_programada;
    const horaAgenda = esProgramacionPreventiva ? normalizarHoraAgenda(hora_programada) : hora_programada;
    if (esProgramacionPreventiva && (tipo_mantenimiento !== 'preventivo' || !horaAgenda)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Las programaciones preventivas deben usar una hora entre las 09:00 y las 16:00' });
    }

    const existingRes = await client.query(
      'SELECT id, equipo_id, fecha_programada, hora_programada FROM mantenimientos WHERE id = $1',
      [parseInt(id, 10)]
    );
    if (existingRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Mantenimiento no encontrado' });
    }
    const existingMaint = existingRes.rows[0];

    const query = `
      UPDATE mantenimientos SET
        tipo_mantenimiento = $1,
        estado = $2,
        fecha_programada = $3,
        hora_programada = $4,
        fecha_realizado = $5,
        turno = $6,
        empleado_responsable = $7,
        area_responsable = $8,
        tecnico_nombre = $9,
        tecnico_no_empleado = $10,
        obs_procesador = $11,
        obs_ram = $12,
        obs_storage = $13,
        obs_cargador = $14,
        observaciones_equipo = $15,
        trabajo_realizado = $16,
        material_utilizado = $17,
        imagenes_evidencia = $18,
        firma_responsable = $19,
        firma_tecnico = $20,
        checklist_estado = COALESCE($22::jsonb, checklist_estado),
        tarea_r1pti1 = COALESCE($23, tarea_r1pti1, $24::integer),
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $21
      RETURNING *;
    `;

    const values = [
      tipo_mantenimiento,
      estado,
      fecha_programada || null,
      horaAgenda || 'Pendiente',
      fecha_realizado || null,
      turno,
      empleado_responsable,
      area_responsable,
      tecnico_nombre,
      tecnico_no_empleado,
      obs_procesador,
      obs_ram,
      obs_storage,
      obs_cargador,
      observaciones_equipo,
      trabajo_realizado,
      material_utilizado,
      JSON.stringify(imagenes_evidencia || []),
      firma_responsable,
      firma_tecnico,
      parseInt(id, 10),
      req.body.checklist_estado == null ? null : JSON.stringify(req.body.checklist_estado),
      parseTareaR1PTI1(req.body.tarea_r1pti1, null),
      tipo_mantenimiento === 'preventivo' ? 2 : null
    ];

    const result = await client.query(query, values);
    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Mantenimiento no encontrado' });
    }

    const updatedMaint = result.rows[0];
    const { insumos_usados } = req.body;
    if (Object.prototype.hasOwnProperty.call(req.body, 'receta_version_id')) {
      const versionId = req.body.receta_version_id == null || req.body.receta_version_id === '' ? null : Number(req.body.receta_version_id);
      if (versionId !== null) {
        if (!Number.isInteger(versionId) || versionId <= 0) throw Object.assign(new Error('Versión de receta inválida'), { status: 400 });
        const receta = await client.query('SELECT id FROM recetas_versiones WHERE id = $1 AND tipo_mantenimiento = $2', [versionId, tipo_mantenimiento]);
        if (!receta.rowCount) throw Object.assign(new Error('La receta no corresponde al tipo de mantenimiento'), { status: 400 });
      }
      await client.query('UPDATE mantenimientos SET receta_version_id = $1 WHERE id = $2', [versionId, updatedMaint.id]);
      updatedMaint.receta_version_id = versionId;
    }

    if (Array.isArray(insumos_usados)) {
      const previous = await client.query('SELECT insumo_id, SUM(cantidad) AS cantidad FROM mantenimiento_insumos WHERE mantenimiento_id = $1 GROUP BY insumo_id', [updatedMaint.id]);
      const centroStockId = updatedMaint.centro_stock_id || (!previous.rows.length && insumos_usados.length ? await centroPorEquipo(client, updatedMaint.equipo_id) : null);
      if ((previous.rows.length || insumos_usados.length) && !['PERU', 'YL'].includes(centroStockId)) throw Object.assign(new Error('El centro original no está identificado; requiere conciliación'), { status: 409 });
      if (!updatedMaint.centro_stock_id && centroStockId && insumos_usados.length) await client.query('UPDATE mantenimientos SET centro_stock_id = $1 WHERE id = $2', [centroStockId, updatedMaint.id]);
      const changes = new Map(previous.rows.map(item => [item.insumo_id, -Number(item.cantidad)]));
      for (const item of insumos_usados) {
        const insumoId = Number(item.insumo_id), cantidad = Number(item.cantidad);
        if (!Number.isInteger(insumoId) || insumoId <= 0 || !Number.isFinite(cantidad) || cantidad <= 0 || Math.abs(cantidad * 100 - Math.round(cantidad * 100)) > 0.000001) throw Object.assign(new Error('Insumo o cantidad inválidos'), { status: 400 });
        changes.set(insumoId, (changes.get(insumoId) || 0) + cantidad);
      }
      for (const [insumoId, delta] of [...changes.entries()].sort((a, b) => a[0] - b[0])) {
        if (Math.abs(delta) < 0.000001) continue;
        if (delta > 0) await consumir(client, updatedMaint.id, insumoId, centroStockId, Math.round(delta * 100) / 100, req.user.id);
        else await devolver(client, updatedMaint.id, insumoId, centroStockId, Math.round(-delta * 100) / 100, req.user.id);
      }
    }

    await client.query('COMMIT');

    const fechaChanged = normalizeDateOnly(existingMaint.fecha_programada) !== normalizeDateOnly(updatedMaint.fecha_programada);
    const horaChanged = String(existingMaint.hora_programada || '') !== String(updatedMaint.hora_programada || '');
    const solicitaReenviar = req.body.reenviar_correo === true;

    let emailNotification;
    if (esProgramacionPreventiva && req.body.enviar_correo !== false && (fechaChanged || horaChanged || solicitaReenviar)) {
      emailNotification = await notifyMaintenanceConfirmation({
        req,
        maintenance: updatedMaint,
        isReschedule: true
      });
    } else {
      if (esProgramacionPreventiva && (fechaChanged || horaChanged)) {
        await pool.query(
          `UPDATE mantenimientos
           SET confirmacion_usuario = 'pendiente',
               confirmado_at = NULL,
               correo_confirmacion_enviado = FALSE
           WHERE id = $1`,
          [updatedMaint.id]
        ).catch(() => {});
        updatedMaint.confirmacion_usuario = 'pendiente';
        updatedMaint.confirmado_at = null;
        updatedMaint.correo_confirmacion_enviado = false;
      }
      emailNotification = {
        sent: false,
        skipped: true,
        recipient: null,
        reason: !esProgramacionPreventiva
          ? 'No aplica para este estado o tipo de mantenimiento'
          : req.body.enviar_correo === false
            ? 'Envío de correo desactivado'
            : 'Sin cambios en fecha u horario'
      };
    }

    res.json({ ...updatedMaint, emailNotification });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error al actualizar mantenimiento:', err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Error al actualizar registro de mantenimiento' });
  } finally {
    client.release();
  }
});

// Eliminar un mantenimiento por ID
router.delete('/:id', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    await client.query('BEGIN');
    const locked = await client.query('SELECT id FROM mantenimientos WHERE id = $1 FOR UPDATE', [parseInt(id, 10)]);
    if (!locked.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Mantenimiento no encontrado' }); }
    const used = await client.query('SELECT 1 FROM mantenimiento_insumos WHERE mantenimiento_id = $1 LIMIT 1', [parseInt(id, 10)]);
    if (used.rowCount) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Devuelve los insumos antes de eliminar el mantenimiento' }); }
    const movements = await client.query('SELECT 1 FROM movimientos_insumos WHERE mantenimiento_id = $1 LIMIT 1', [parseInt(id, 10)]);
    if (movements.rowCount) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'No se puede eliminar un mantenimiento con movimientos de inventario; conserva su historial' }); }
    const result = await client.query('DELETE FROM mantenimientos WHERE id = $1 RETURNING *', [parseInt(id, 10)]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Mantenimiento no encontrado' });
    }
    await client.query('COMMIT');
    res.json({ message: 'Mantenimiento eliminado correctamente', mantenimiento: result.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Error al eliminar mantenimiento:', err);
    res.status(500).json({ error: 'Error al eliminar registro de mantenimiento' });
  } finally {
    client.release();
  }
});

router.ensureProgramaAnualTables = ensureProgramaAnualTables;
module.exports = router;
