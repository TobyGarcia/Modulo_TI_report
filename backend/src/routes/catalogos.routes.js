const express = require('express');
const pool = require('../config/db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');
const { validateAttributes, createDetailTable, quoteIdentifier, tableName } = require('../services/category-schema.service');

const router = express.Router();
const normalizeCompanyAlias = value => String(value || '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\s+/g, ' ').trim().toLowerCase();

async function saveCompanyAliases(client, companyId, values) {
  const aliases = [...new Set(values.map(value => String(value || '').trim()).filter(Boolean))];
  for (const alias of aliases) {
    const aliasKey = normalizeCompanyAlias(alias);
    const current = await client.query('SELECT empresa_id FROM catalogos_empresas_alias WHERE alias_key = $1', [aliasKey]);
    if (current.rows.length && Number(current.rows[0].empresa_id) !== Number(companyId)) {
      throw Object.assign(new Error(`El alias "${alias}" ya pertenece a otra empresa`), { code: '23505' });
    }
    await client.query(
      `INSERT INTO catalogos_empresas_alias (alias_key, alias, empresa_id)
       VALUES ($1, $2, $3)
       ON CONFLICT (alias_key) DO UPDATE SET alias = EXCLUDED.alias, empresa_id = EXCLUDED.empresa_id`,
      [aliasKey, alias, companyId]
    );
  }
}

// Todas las rutas de catálogos requieren autenticación previa
router.use(authenticateToken);

// Obtener todos los catálogos en un solo llamado
router.get('/', authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    const tipos = await pool.query(`
      SELECT t.*, COALESCE((
        SELECT json_agg(json_build_object('id', a.id, 'nombre', a.nombre, 'clave', a.clave,
          'tipo', a.tipo, 'requerido', a.requerido, 'orden', a.orden) ORDER BY a.orden)
        FROM atributos_tipo_equipo a WHERE a.tipo_equipo_id = t.id
      ), '[]'::json) AS atributos
      FROM tipos_equipo t ORDER BY t.id ASC
    `);
    const empresas = await pool.query('SELECT * FROM catalogos_empresas ORDER BY nombre ASC');
    const bases = await pool.query('SELECT * FROM catalogos_bases ORDER BY nombre ASC');
    const areas = await pool.query('SELECT * FROM catalogos_areas ORDER BY nombre ASC');
    const procedimientos = await pool.query('SELECT id, nombre, categoria FROM tipos_servicio_mantenimiento WHERE activo ORDER BY categoria, nombre ASC');

    res.json({
      tipos_equipo: tipos.rows,
      empresas: empresas.rows,
      bases: bases.rows,
      areas: areas.rows,
      procedimientos_mantenimiento: procedimientos.rows
    });
  } catch (err) {
    console.error('Error al obtener catálogos:', err);
    res.status(500).json({ error: 'Error al consultar los catálogos' });
  }
});

// Áreas registradas disponibles para que los clientes indiquen dónde ocurre
// una falla de red o internet.
router.get('/areas', authorizeRoles('cliente', 'admin', 'supervisor', 'tecnico'), async (_req, res) => {
  try {
    const areas = await pool.query('SELECT id, nombre FROM catalogos_areas ORDER BY nombre ASC');
    res.json(areas.rows);
  } catch (err) {
    console.error('Error al consultar las áreas disponibles:', err);
    res.status(500).json({ error: 'No fue posible consultar las áreas' });
  }
});

// La edición de catálogos continúa limitada a la administración.
router.use(authorizeRoles('admin'));

// --- CRUD TIPOS DE EQUIPO ---

router.post('/tipos-equipo', async (req, res) => {
  try {
    const { nombre, descripcion, atributos = [] } = req.body;
    if (!nombre || !nombre.trim()) {
      return res.status(400).json({ error: 'El nombre del tipo de equipo es obligatorio' });
    }

    const existing = await pool.query(
      'SELECT id, nombre FROM tipos_equipo WHERE LOWER(TRIM(nombre)) = LOWER(TRIM($1))',
      [nombre]
    );
    if (existing.rows.length) {
      return res.status(409).json({ error: `La categoría "${existing.rows[0].nombre}" ya existe` });
    }

    const normalizedAttributes = validateAttributes(atributos);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        'INSERT INTO tipos_equipo (nombre, descripcion) VALUES ($1, $2) RETURNING *',
        [nombre.trim(), descripcion ? descripcion.trim() : null]
      );
      const tipo = result.rows[0];
      for (const [orden, attribute] of normalizedAttributes.entries()) {
        await client.query(`INSERT INTO atributos_tipo_equipo
          (tipo_equipo_id, nombre, clave, tipo, requerido, orden) VALUES ($1, $2, $3, $4, $5, $6)`,
          [tipo.id, attribute.nombre, attribute.clave, attribute.tipo, attribute.requerido, orden]);
      }
      await createDetailTable(client, tipo.id, normalizedAttributes);
      await client.query('COMMIT');
      res.status(201).json({ ...tipo, atributos: normalizedAttributes, tabla_detalle: tableName(tipo.id) });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  } catch (err) {
    console.error('Error al crear tipo de equipo:', err);
    if (err.code === '23505') {
      return res.status(400).json({ error: 'Ya existe una categoría con ese nombre' });
    }
    res.status(500).json({ error: 'Error al crear tipo de equipo' });
  }
});

router.put('/tipos-equipo/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { nombre, descripcion } = req.body;
    if (!nombre || !nombre.trim()) {
      return res.status(400).json({ error: 'El nombre del tipo de equipo es obligatorio' });
    }

    const result = await pool.query(
      'UPDATE tipos_equipo SET nombre = $1, descripcion = $2 WHERE id = $3 RETURNING *',
      [nombre.trim(), descripcion ? descripcion.trim() : null, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Tipo de equipo no encontrado' });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error('Error al actualizar tipo de equipo:', err);
    res.status(500).json({ error: 'Error al actualizar tipo de equipo' });
  }
});

router.delete('/tipos-equipo/:id', async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const numericId = parseInt(id, 10);

    if (numericId === 1) {
      return res.status(400).json({ error: 'No se puede eliminar la categoría predeterminada "Equipo de Cómputo"' });
    }

    // Reasignar los equipos que usen este tipo_equipo al por defecto (1)
    await client.query('BEGIN');
    await client.query('UPDATE equipos SET tipo_equipo_id = 1 WHERE tipo_equipo_id = $1', [numericId]);

    const result = await client.query('DELETE FROM tipos_equipo WHERE id = $1 RETURNING *', [numericId]);

    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Tipo de equipo no encontrado' });
    }
    await client.query(`DROP TABLE IF EXISTS ${quoteIdentifier(tableName(numericId))}`);
    await client.query('COMMIT');
    res.json({ message: 'Tipo de equipo eliminado correctamente', tipo: result.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error al eliminar tipo de equipo:', err);
    res.status(500).json({ error: 'Error al eliminar tipo de equipo' });
  } finally { client.release(); }
});

// --- CRUD EMPRESAS ---

router.post('/empresas', async (req, res) => {
  const client = await pool.connect();
  try {
    const { nombre, acronimo } = req.body;
    if (!nombre || !nombre.trim()) {
      return res.status(400).json({ error: 'El nombre completo de la empresa es obligatorio' });
    }
    const acronym = (acronimo || '').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(acronym)) {
      return res.status(400).json({ error: 'El acrónimo debe tener exactamente 3 letras' });
    }

    await client.query('BEGIN');
    const result = await client.query(
      'INSERT INTO catalogos_empresas (nombre, acronimo) VALUES ($1, $2) RETURNING *',
      [nombre.trim(), acronym]
    );
    await saveCompanyAliases(client, result.rows[0].id, [nombre, acronym]);
    await client.query('COMMIT');

    res.status(201).json(result.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error al crear empresa:', err);
    if (err.code === '23505') {
      return res.status(400).json({ error: 'La empresa ya está registrada' });
    }
    res.status(500).json({ error: 'Error al registrar empresa' });
  } finally {
    client.release();
  }
});

router.put('/empresas/:id', async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { nombre, acronimo } = req.body;
    const fullName = (nombre || '').trim();
    const acronym = (acronimo || '').trim().toUpperCase();
    if (!fullName || !/^[A-Z]{3}$/.test(acronym)) {
      return res.status(400).json({ error: 'Indica el nombre completo y un acrónimo de 3 letras' });
    }

    await client.query('BEGIN');
    const previous = await client.query('SELECT * FROM catalogos_empresas WHERE id = $1 FOR UPDATE', [id]);
    if (previous.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Empresa no encontrada' });
    }
    const old = previous.rows[0];
    await saveCompanyAliases(client, id, [old.nombre, old.acronimo, fullName, acronym]);
    const result = await client.query(
      'UPDATE catalogos_empresas SET nombre = $1, acronimo = $2 WHERE id = $3 RETURNING *',
      [fullName, acronym, id]
    );
    // Personal muestra el nombre completo; inventario conserva sólo el acrónimo.
    await client.query('UPDATE empleados SET empresa = $1 WHERE empresa = $2', [fullName, old.nombre]);
    await client.query('UPDATE equipos SET empresa = $1 WHERE empresa = $2 OR empresa = $3', [acronym, old.acronimo, old.nombre]);
    await client.query('COMMIT');
    res.json(result.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error al actualizar empresa:', err);
    if (err.code === '23505') return res.status(400).json({ error: 'El nombre o acrónimo ya está registrado' });
    res.status(500).json({ error: 'Error al actualizar empresa' });
  } finally {
    client.release();
  }
});

router.delete('/empresas/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const company = await pool.query('SELECT id, nombre, acronimo FROM catalogos_empresas WHERE id = $1', [id]);
    if (!company.rows.length) return res.status(404).json({ error: 'Empresa no encontrada' });
    const used = await pool.query(`
      SELECT
        (SELECT count(*) FROM empleados e WHERE e.empresa_id = $1 OR lower(trim(COALESCE(e.empresa,''))) IN (
          SELECT alias_key FROM catalogos_empresas_alias WHERE empresa_id = $1
        ) OR lower(trim(COALESCE(e.empresa,''))) IN (lower(trim($2)), lower(trim($3)))) AS empleados,
        (SELECT count(*) FROM equipos q WHERE q.empresa_id = $1 OR lower(trim(COALESCE(q.empresa,''))) IN (
          SELECT alias_key FROM catalogos_empresas_alias WHERE empresa_id = $1
        ) OR lower(trim(COALESCE(q.empresa,''))) IN (lower(trim($2)), lower(trim($3)))) AS equipos
    `, [id, company.rows[0].nombre, company.rows[0].acronimo || '']);
    if (Number(used.rows[0].empleados) + Number(used.rows[0].equipos) > 0) {
      return res.status(409).json({ error: 'No se puede borrar una empresa que aún tiene empleados o equipos asociados' });
    }
    const result = await pool.query('DELETE FROM catalogos_empresas WHERE id = $1 RETURNING *', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Empresa no encontrada' });
    }

    res.json({ message: 'Empresa eliminada del catálogo correctamente' });
  } catch (err) {
    console.error('Error al eliminar empresa:', err);
    res.status(500).json({ error: 'Error al eliminar empresa' });
  }
});

async function updateSimpleCatalog(req, res, table, label) {
  try {
    const nombre = (req.body.nombre || '').trim();
    if (!nombre) return res.status(400).json({ error: `El nombre de ${label} es obligatorio` });
    const result = await pool.query(`UPDATE ${table} SET nombre = $1 WHERE id = $2 RETURNING *`, [nombre, req.params.id]);
    if (!result.rows.length) return res.status(404).json({ error: `${label} no encontrado` });
    res.json(result.rows[0]);
  } catch (err) {
    console.error(`Error al actualizar ${label}:`, err);
    if (err.code === '23505') return res.status(400).json({ error: `Ya existe ${label} con ese nombre` });
    res.status(500).json({ error: `Error al actualizar ${label}` });
  }
}

// --- CRUD BASES / CIUDADES ---

router.post('/bases', async (req, res) => {
  try {
    const { nombre } = req.body;
    if (!nombre || !nombre.trim()) {
      return res.status(400).json({ error: 'El nombre de la base/ciudad es obligatorio' });
    }

    const result = await pool.query(
      'INSERT INTO catalogos_bases (nombre) VALUES ($1) RETURNING *',
      [nombre.trim()]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('Error al crear base/ciudad:', err);
    if (err.code === '23505') {
      return res.status(400).json({ error: 'La base/ciudad ya está registrada' });
    }
    res.status(500).json({ error: 'Error al registrar base/ciudad' });
  }
});

router.delete('/bases/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('DELETE FROM catalogos_bases WHERE id = $1 RETURNING *', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Base/ciudad no encontrada' });
    }

    res.json({ message: 'Base/ciudad eliminada del catálogo correctamente' });
  } catch (err) {
    console.error('Error al eliminar base/ciudad:', err);
    res.status(500).json({ error: 'Error al eliminar base/ciudad' });
  }
});

router.put('/bases/:id', (req, res) => updateSimpleCatalog(req, res, 'catalogos_bases', 'la base/ciudad'));

// --- CRUD ÁREAS ---

router.post('/areas', async (req, res) => {
  try {
    const { nombre } = req.body;
    if (!nombre || !nombre.trim()) {
      return res.status(400).json({ error: 'El nombre del área es obligatorio' });
    }

    const result = await pool.query(
      'INSERT INTO catalogos_areas (nombre) VALUES ($1) RETURNING *',
      [nombre.trim()]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('Error al crear área:', err);
    if (err.code === '23505') {
      return res.status(400).json({ error: 'El área ya está registrada' });
    }
    res.status(500).json({ error: 'Error al registrar área' });
  }
});

router.delete('/areas/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('DELETE FROM catalogos_areas WHERE id = $1 RETURNING *', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Área no encontrada' });
    }

    res.json({ message: 'Área eliminada del catálogo correctamente' });
  } catch (err) {
    console.error('Error al eliminar área:', err);
    res.status(500).json({ error: 'Error al eliminar área' });
  }
});

router.put('/areas/:id', (req, res) => updateSimpleCatalog(req, res, 'catalogos_areas', 'el área'));

// --- CRUD PROCEDIMIENTOS DE MANTENIMIENTO ---
const PROCEDURE_CATEGORIES = ['preventivo', 'correctivo', 'especializado'];

function validateProcedure({ nombre, categoria }) {
  return typeof nombre === 'string'
    && nombre.trim().length > 0
    && nombre.trim().length <= 150
    && PROCEDURE_CATEGORIES.includes(categoria);
}

router.post('/procedimientos-mantenimiento', async (req, res) => {
  if (!validateProcedure(req.body)) {
    return res.status(400).json({ error: 'Indica un nombre y categoría válidos para el procedimiento' });
  }
  try {
    const result = await pool.query(
      'INSERT INTO tipos_servicio_mantenimiento (nombre, categoria) VALUES ($1, $2) RETURNING id, nombre, categoria',
      [req.body.nombre.trim(), req.body.categoria]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Ya existe un procedimiento con ese nombre' });
    console.error('Error al crear procedimiento de mantenimiento:', err);
    res.status(500).json({ error: 'Error al crear el procedimiento de mantenimiento' });
  }
});

router.put('/procedimientos-mantenimiento/:id', async (req, res) => {
  if (!validateProcedure(req.body)) {
    return res.status(400).json({ error: 'Indica un nombre y categoría válidos para el procedimiento' });
  }
  try {
    const result = await pool.query(
      'UPDATE tipos_servicio_mantenimiento SET nombre = $1, categoria = $2 WHERE id = $3 AND activo RETURNING id, nombre, categoria',
      [req.body.nombre.trim(), req.body.categoria, req.params.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Procedimiento no encontrado' });
    res.json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Ya existe un procedimiento con ese nombre' });
    console.error('Error al actualizar procedimiento de mantenimiento:', err);
    res.status(500).json({ error: 'Error al actualizar el procedimiento de mantenimiento' });
  }
});

module.exports = router;
