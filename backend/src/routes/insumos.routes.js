const express = require('express');
const pool = require('../config/db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');

const router = express.Router();
// El inventario y sus movimientos son de uso interno del personal de TI.
router.use(authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'));
const STOCK_CENTERS = new Set(['PERU', 'YL']);
const normalizeCenter = (value) => STOCK_CENTERS.has(String(value || 'PERU').toUpperCase()) ? String(value || 'PERU').toUpperCase() : null;
router.use((req, res, next) => {
  const centro = req.body?.centro_stock_id ?? req.query?.centro_stock_id;
  if (centro != null && !normalizeCenter(centro)) return res.status(400).json({ error: 'Centro de stock inválido' });
  next();
});

// Helper para generar código automático de insumo si no viene especificado
async function generarCodigoInsumo() {
  const res = await pool.query("SELECT MAX(id) as max_id FROM insumos");
  const nextId = (res.rows[0].max_id || 0) + 1;
  return `INS-${String(nextId).padStart(4, '0')}`;
}

// -------------------------------------------------------------
// 1. INSUMOS (CATÁLOGO DE MATERIALES)
// -------------------------------------------------------------

// Listar insumos con opciones de filtro
router.get('/', authenticateToken, async (req, res) => {
  try {
    const { q, categoria, bajo_stock, centro_stock_id } = req.query;
    const centro = normalizeCenter(centro_stock_id);
    let query = `
      SELECT 
        i.*,
        COALESCE(s.stock_actual, 0) AS stock_actual,
        COALESCE(s.stock_minimo, i.stock_minimo) AS stock_minimo,
        $1 AS centro_stock_id,
        CASE WHEN COALESCE(s.stock_actual, 0) <= COALESCE(s.stock_minimo, i.stock_minimo) THEN true ELSE false END as es_bajo_stock
      FROM insumos i
      LEFT JOIN stock_insumos_centros s ON s.insumo_id = i.id AND s.centro_stock_id = $1
      WHERE i.estado = 'activo'
    `;
    const params = [centro];
    let paramIdx = 2;

    if (categoria) {
      query += ` AND i.categoria = $${paramIdx++}`;
      params.push(categoria);
    }

    if (bajo_stock === 'true') {
      query += ` AND COALESCE(s.stock_actual, 0) <= COALESCE(s.stock_minimo, i.stock_minimo)`;
    }

    if (q) {
      query += ` AND (
        i.nombre ILIKE $${paramIdx} OR 
        i.codigo ILIKE $${paramIdx} OR 
        i.categoria ILIKE $${paramIdx} OR
        i.descripcion ILIKE $${paramIdx}
      )`;
      params.push(`%${q}%`);
      paramIdx++;
    }

    query += ' ORDER BY i.nombre ASC';

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error('Error al obtener insumos:', err);
    res.status(500).json({ error: 'Error al consultar catálogo de insumos' });
  }
});

router.get('/centros', authenticateToken, async (req, res) => {
  const result = await pool.query("SELECT id, nombre FROM centros_stock WHERE activo = TRUE ORDER BY id");
  res.json(result.rows);
});

// Obtener insumo individual por ID
router.get('/item/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('SELECT * FROM insumos WHERE id = $1', [parseInt(id, 10)]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Insumo no encontrado' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Error al obtener insumo:', err);
    res.status(500).json({ error: 'Error al consultar insumo' });
  }
});

// Crear nuevo insumo
router.post('/', authenticateToken, async (req, res) => {
  try {
    const {
      codigo,
      nombre,
      descripcion,
      categoria,
      unidad_medida,
      presentacion,
      stock_actual,
      stock_minimo, centro_stock_id
    } = req.body;

    if (!nombre) {
      return res.status(400).json({ error: 'El nombre del insumo es obligatorio' });
    }

    const codInsumo = codigo || (await generarCodigoInsumo());
    const stockInicial = Number(stock_actual ?? 0);
    if (!Number.isFinite(stockInicial) || stockInicial < 0 || (String(unidad_medida || 'Pza').toLowerCase() === 'pza' && !Number.isInteger(stockInicial))) {
      return res.status(400).json({ error: 'Stock inicial inválido; las piezas deben ser enteras' });
    }

    const centro = normalizeCenter(centro_stock_id);
    const client = await pool.connect();
    try {
    await client.query('BEGIN');
    const query = `
      INSERT INTO insumos (
        codigo, nombre, descripcion, categoria,
        unidad_medida, presentacion, stock_actual, stock_minimo
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *;
    `;

    const values = [
      codInsumo,
      nombre.trim(),
      descripcion || '',
      categoria || 'General',
      unidad_medida || 'Pza',
      parseFloat(presentacion) || 1.00,
      0, // El saldo real vive únicamente en stock_insumos_centros.
      parseFloat(stock_minimo) || 1.00
    ];

    const result = await client.query(query, values);
    const nuevoInsumo = result.rows[0];

    // Si inició con stock > 0, registrar movimiento de inventario inicial
    if (stockInicial > 0) {
      await client.query(`INSERT INTO lotes_insumos (insumo_id, centro_stock_id, cantidad_inicial, cantidad_disponible)
        VALUES ($1, $2, $3, $3)`, [nuevoInsumo.id, centro, stockInicial]);
      await client.query(`INSERT INTO stock_insumos_centros (insumo_id, centro_stock_id, stock_actual, stock_minimo)
        VALUES ($1, $2, $3, $4)`, [nuevoInsumo.id, centro, stockInicial, parseFloat(stock_minimo) || 1]);
      await client.query(`INSERT INTO movimientos_insumos (insumo_id, centro_stock_id, tipo_movimiento, cantidad, usuario_id, motivo)
        VALUES ($1, $2, 'entrada', $3, $4, 'Inventario inicial registrado')`, [nuevoInsumo.id, centro, stockInicial, req.user.id]);
    } else {
      await client.query(`INSERT INTO stock_insumos_centros (insumo_id, centro_stock_id, stock_actual, stock_minimo)
        VALUES ($1, $2, 0, $3)`, [nuevoInsumo.id, centro, parseFloat(stock_minimo) || 1]);
    }
    await client.query('COMMIT');
    res.status(201).json(nuevoInsumo);
    } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
  } catch (err) {
    console.error('Error al crear insumo:', err);
    if (err.code === '23505') {
      return res.status(400).json({ error: 'El código del insumo ya existe' });
    }
    res.status(500).json({ error: 'Error al crear insumo' });
  }
});

// Editar insumo existente
router.put('/:id', authenticateToken, async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const {
      codigo,
      nombre,
      descripcion,
      categoria,
      unidad_medida,
      presentacion,
      stock_actual,
      stock_minimo,
      estado, centro_stock_id
    } = req.body;

    const query = `
      UPDATE insumos SET
        codigo = $1,
        nombre = $2,
        descripcion = $3,
        categoria = $4,
        unidad_medida = $5,
        presentacion = $6,
        stock_minimo = $7,
        estado = $8,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $9
      RETURNING *;
    `;

    const values = [
      codigo,
      nombre,
      descripcion || '',
      categoria || 'General',
      unidad_medida || 'Pza',
      parseFloat(presentacion) || 1.00,
      parseFloat(stock_minimo) || 1.00,
      estado || 'activo',
      parseInt(id, 10)
    ];

    await client.query('BEGIN');
    const result = await client.query(query, values);
    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Insumo no encontrado' });
    }
    const centro = normalizeCenter(centro_stock_id);
    await client.query(`
      INSERT INTO stock_insumos_centros (insumo_id, centro_stock_id, stock_actual, stock_minimo)
      VALUES ($1, $2, 0, $3)
      ON CONFLICT (insumo_id, centro_stock_id) DO UPDATE
      SET stock_minimo = EXCLUDED.stock_minimo, updated_at = CURRENT_TIMESTAMP
    `, [parseInt(id, 10), centro, parseFloat(stock_minimo) || 1]);
    await client.query('COMMIT');
    res.json(result.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error al actualizar insumo:', err);
    res.status(500).json({ error: 'Error al actualizar insumo' });
  } finally {
    client.release();
  }
});

// Eliminar (desactivar) insumo
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query("UPDATE insumos SET estado = 'inactivo' WHERE id = $1 RETURNING *", [parseInt(id, 10)]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Insumo no encontrado' });
    }
    res.json({ message: 'Insumo desactivado correctamente', insumo: result.rows[0] });
  } catch (err) {
    console.error('Error al eliminar insumo:', err);
    res.status(500).json({ error: 'Error al eliminar insumo' });
  }
});

// Reabastecer insumo (Entrada de almacén)
router.post('/:id/reabastecer', authenticateToken, async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { cantidad, motivo, centro_stock_id, modo_cantidad, numero_lote, proveedor, fecha_caducidad } = req.body;
    const cantidadCapturada = Number(cantidad);
    const centro = normalizeCenter(centro_stock_id);

    if (!Number.isFinite(cantidadCapturada) || cantidadCapturada <= 0 || !['unidades', 'presentaciones'].includes(modo_cantidad || 'unidades')) {
      return res.status(400).json({ error: 'La cantidad a reabastecer debe ser un número mayor a cero' });
    }
    if (fecha_caducidad && !/^\d{4}-\d{2}-\d{2}$/.test(fecha_caducidad)) return res.status(400).json({ error: 'Fecha de caducidad inválida' });

    await client.query('BEGIN');

    const item = await client.query("SELECT unidad_medida, presentacion FROM insumos WHERE id = $1 AND estado = 'activo' FOR UPDATE", [parseInt(id, 10)]);
    if (!item.rows.length) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Insumo no encontrado' }); }
    const qty = cantidadCapturada * ((modo_cantidad === 'presentaciones') ? Number(item.rows[0].presentacion) : 1);
    if (!Number.isFinite(qty) || qty <= 0 || Math.abs(qty * 100 - Math.round(qty * 100)) > 1e-7 || (String(item.rows[0].unidad_medida).toLowerCase() === 'pza' && !Number.isInteger(qty))) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Cantidad inválida: máximo dos decimales y piezas enteras' });
    }
    const lote = await client.query(`INSERT INTO lotes_insumos
      (insumo_id, centro_stock_id, numero_lote, cantidad_inicial, cantidad_disponible, proveedor, fecha_caducidad)
      VALUES ($1, $2, $3, $4, $4, $5, $6) RETURNING *`,
      [parseInt(id, 10), centro, numero_lote?.trim() || null, qty, proveedor?.trim() || null, fecha_caducidad || null]);

    // Aumentar el stock actual
    const updateRes = await client.query(`
      INSERT INTO stock_insumos_centros (insumo_id, centro_stock_id, stock_actual, stock_minimo)
      VALUES ($2, $3, $1, 1)
      ON CONFLICT (insumo_id, centro_stock_id) DO UPDATE
      SET stock_actual = stock_insumos_centros.stock_actual + EXCLUDED.stock_actual,
          updated_at = CURRENT_TIMESTAMP
      RETURNING *;
    `, [qty, parseInt(id, 10), centro]);

    if (updateRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Insumo no encontrado' });
    }

    // Registrar en la bitácora de movimientos
    await client.query(`
      INSERT INTO movimientos_insumos (insumo_id, centro_stock_id, tipo_movimiento, cantidad, usuario_id, motivo)
      VALUES ($1, $2, 'entrada', $3, $4, $5)
    `, [parseInt(id, 10), centro, qty, req.user.id, motivo || 'Reabastecimiento de inventario']);

    await client.query('COMMIT');
    res.json({ message: 'Stock reabastecido con éxito', insumo: updateRes.rows[0], lote: lote.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error al reabastecer insumo:', err);
    res.status(500).json({ error: 'Error al procesar el reabastecimiento' });
  } finally {
    client.release();
  }
});

// Historial de movimientos de insumos
router.get('/historial/movimientos', authenticateToken, async (req, res) => {
  try {
    const query = `
      SELECT 
        m.*,
        i.codigo as insumo_codigo,
        i.nombre as insumo_nombre,
        i.unidad_medida,
        i.presentacion,
        c.nombre as centro_stock_nombre,
        u.nombre as usuario_nombre
      FROM movimientos_insumos m
      JOIN insumos i ON m.insumo_id = i.id
      LEFT JOIN centros_stock c ON m.centro_stock_id = c.id
      LEFT JOIN usuarios u ON m.usuario_id = u.id
      ORDER BY m.created_at DESC
      LIMIT 100;
    `;
    const result = await pool.query(query);
    res.json(result.rows);
  } catch (err) {
    console.error('Error al consultar movimientos:', err);
    res.status(500).json({ error: 'Error al consultar historial de movimientos' });
  }
});

// -------------------------------------------------------------
// 2. RECETAS DE MANTENIMIENTO (BOM - BILL OF MATERIALS)
// -------------------------------------------------------------

router.get('/servicios/list', async (req, res) => {
  try {
    const result = await pool.query('SELECT id, nombre, categoria FROM tipos_servicio_mantenimiento WHERE activo ORDER BY nombre');
    res.json(result.rows);
  } catch (err) {
    console.error('Error al consultar tipos de servicio:', err);
    res.status(500).json({ error: 'Error al consultar tipos de servicio' });
  }
});

router.post('/servicios/list', authorizeRoles('admin', 'supervisor'), async (req, res) => {
  const { nombre, categoria } = req.body;
  if (typeof nombre !== 'string' || !nombre.trim() || nombre.trim().length > 150 || !['preventivo', 'correctivo', 'especializado'].includes(categoria)) {
    return res.status(400).json({ error: 'Indica nombre y categoría válidos' });
  }
  try {
    const result = await pool.query('INSERT INTO tipos_servicio_mantenimiento (nombre, categoria) VALUES ($1, $2) RETURNING id, nombre, categoria', [nombre.trim(), categoria]);
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Ya existe un servicio con ese nombre' });
    console.error('Error al crear tipo de servicio:', err);
    res.status(500).json({ error: 'Error al crear tipo de servicio' });
  }
});

function recetaValida({ nombre, tipo_mantenimiento, insumos }) {
  return typeof nombre === 'string' && nombre.trim() && ['preventivo', 'correctivo', 'especializado'].includes(tipo_mantenimiento)
    && Array.isArray(insumos) && insumos.length > 0
    && insumos.every(item => Number.isInteger(Number(item.insumo_id)) && Number(item.insumo_id) > 0 && Number.isFinite(Number(item.cantidad)) && Number(item.cantidad) > 0)
    && new Set(insumos.map(item => Number(item.insumo_id))).size === insumos.length;
}

async function guardarVersionReceta(client, id) {
  await client.query(`
    INSERT INTO recetas_versiones (receta_id, version, nombre, tipo_mantenimiento, descripcion, insumos, servicio_nombre)
    SELECT r.id, COALESCE((SELECT MAX(v.version) FROM recetas_versiones v WHERE v.receta_id = r.id), 0) + 1,
           r.nombre, r.tipo_mantenimiento, r.descripcion,
           COALESCE((SELECT jsonb_agg(jsonb_build_object('insumo_id', ri.insumo_id, 'cantidad', ri.cantidad) ORDER BY ri.id)
                     FROM receta_insumos ri WHERE ri.receta_id = r.id), '[]'::jsonb), s.nombre
    FROM recetas_mantenimiento r LEFT JOIN tipos_servicio_mantenimiento s ON s.id = r.servicio_id WHERE r.id = $1
  `, [id]);
}

// Listar todas las recetas con sus insumos
router.get('/recetas/list', authenticateToken, async (req, res) => {
  try {
    const recetasRes = await pool.query(`
      SELECT r.*, (SELECT v.id FROM recetas_versiones v WHERE v.receta_id = r.id ORDER BY v.version DESC LIMIT 1) AS receta_version_id
      FROM recetas_mantenimiento r ORDER BY r.nombre ASC
    `);

    const recetas = recetasRes.rows;

    for (let receta of recetas) {
      const itemsRes = await pool.query(`
        SELECT 
          ri.id,
          ri.insumo_id,
          ri.cantidad,
          i.codigo as insumo_codigo,
          i.nombre as insumo_nombre,
          i.unidad_medida,
          i.presentacion,
          (SELECT COALESCE(SUM(s.stock_actual), 0) FROM stock_insumos_centros s WHERE s.insumo_id = i.id) AS stock_actual
        FROM receta_insumos ri
        JOIN insumos i ON ri.insumo_id = i.id
        WHERE ri.receta_id = $1
      `, [receta.id]);

      receta.insumos = itemsRes.rows;
    }

    res.json(recetas);
  } catch (err) {
    console.error('Error al obtener recetas:', err);
    res.status(500).json({ error: 'Error al consultar recetas' });
  }
});

// Crear una nueva receta de mantenimiento
router.post('/recetas/list', authenticateToken, async (req, res) => {
  const client = await pool.connect();
  try {
    const { nombre, tipo_mantenimiento, descripcion, insumos, servicio_id } = req.body;

    if (!recetaValida(req.body)) {
      return res.status(400).json({ error: 'Indica nombre, tipo y materiales válidos, sin duplicados' });
    }

    await client.query('BEGIN');

    if (servicio_id && !(await client.query('SELECT 1 FROM tipos_servicio_mantenimiento WHERE id = $1 AND categoria = $2 AND activo', [servicio_id, tipo_mantenimiento])).rowCount) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'El servicio no existe o no corresponde al tipo seleccionado' });
    }

    const recetaRes = await client.query(`
      INSERT INTO recetas_mantenimiento (nombre, tipo_mantenimiento, descripcion, servicio_id)
      VALUES ($1, $2, $3, $4)
      RETURNING *;
    `, [nombre.trim(), tipo_mantenimiento, descripcion || '', servicio_id || null]);

    const nuevaReceta = recetaRes.rows[0];

    if (Array.isArray(insumos) && insumos.length > 0) {
      for (const item of insumos) {
        if (item.insumo_id && item.cantidad > 0) {
          await client.query(`
            INSERT INTO receta_insumos (receta_id, insumo_id, cantidad)
            VALUES ($1, $2, $3)
          `, [nuevaReceta.id, parseInt(item.insumo_id, 10), parseFloat(item.cantidad)]);
        }
      }
    }

    await guardarVersionReceta(client, nuevaReceta.id);
    await client.query('COMMIT');

    const finalItemsRes = await pool.query(`
      SELECT 
        ri.id, ri.insumo_id, ri.cantidad,
        i.codigo as insumo_codigo, i.nombre as insumo_nombre, i.unidad_medida, i.presentacion
      FROM receta_insumos ri
      JOIN insumos i ON ri.insumo_id = i.id
      WHERE ri.receta_id = $1
    `, [nuevaReceta.id]);

    nuevaReceta.insumos = finalItemsRes.rows;
    res.status(201).json(nuevaReceta);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error al crear receta:', err);
    res.status(500).json({ error: 'Error al guardar receta de mantenimiento' });
  } finally {
    client.release();
  }
});

// Actualizar una receta existente
router.put('/recetas/list/:id', authenticateToken, async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { nombre, tipo_mantenimiento, descripcion, insumos, servicio_id } = req.body;

    if (!recetaValida(req.body)) return res.status(400).json({ error: 'Indica nombre, tipo y materiales válidos, sin duplicados' });

    await client.query('BEGIN');

    if (servicio_id && !(await client.query('SELECT 1 FROM tipos_servicio_mantenimiento WHERE id = $1 AND categoria = $2 AND activo', [servicio_id, tipo_mantenimiento])).rowCount) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'El servicio no existe o no corresponde al tipo seleccionado' });
    }

    const updateRes = await client.query(`
      UPDATE recetas_mantenimiento
      SET nombre = $1,
          tipo_mantenimiento = $2,
          descripcion = $3,
          servicio_id = $5,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $4
      RETURNING *;
    `, [nombre, tipo_mantenimiento, descripcion || '', parseInt(id, 10), servicio_id || null]);

    if (updateRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Receta no encontrada' });
    }

    await client.query('DELETE FROM receta_insumos WHERE receta_id = $1', [parseInt(id, 10)]);

    if (Array.isArray(insumos) && insumos.length > 0) {
      for (const item of insumos) {
        if (item.insumo_id && item.cantidad > 0) {
          await client.query(`
            INSERT INTO receta_insumos (receta_id, insumo_id, cantidad)
            VALUES ($1, $2, $3)
          `, [parseInt(id, 10), parseInt(item.insumo_id, 10), parseFloat(item.cantidad)]);
        }
      }
    }

    await guardarVersionReceta(client, parseInt(id, 10));
    await client.query('COMMIT');

    const finalItemsRes = await pool.query(`
      SELECT 
        ri.id, ri.insumo_id, ri.cantidad,
        i.codigo as insumo_codigo, i.nombre as insumo_nombre, i.unidad_medida, i.presentacion
      FROM receta_insumos ri
      JOIN insumos i ON ri.insumo_id = i.id
      WHERE ri.receta_id = $1
    `, [parseInt(id, 10)]);

    const recetaActualizada = updateRes.rows[0];
    recetaActualizada.insumos = finalItemsRes.rows;
    res.json(recetaActualizada);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error al actualizar receta:', err);
    res.status(500).json({ error: 'Error al actualizar receta' });
  } finally {
    client.release();
  }
});

// Eliminar receta
router.delete('/recetas/list/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('DELETE FROM recetas_mantenimiento WHERE id = $1 RETURNING *', [parseInt(id, 10)]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Receta no encontrada' });
    }
    res.json({ message: 'Receta eliminada correctamente' });
  } catch (err) {
    console.error('Error al eliminar receta:', err);
    res.status(500).json({ error: 'Error al eliminar la receta' });
  }
});

// -------------------------------------------------------------
// 3. REPORTE DE CONSUMO & CENTRO DE CONTROL POR PERIODO Y ÁREA
// -------------------------------------------------------------
router.get('/reportes/consumo', authenticateToken, async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin, area, empresa, tipo_mantenimiento, centro_reporte } = req.query;
    if (centro_reporte && !['PERU', 'YL', 'SIN_IDENTIFICAR'].includes(centro_reporte)) {
      return res.status(400).json({ error: 'Almacén de reporte inválido' });
    }

    let whereClause = " WHERE m.estado IN ('completado', 'realizado')";
    const params = [];
    let pIdx = 1;

    if (fecha_inicio) {
      whereClause += ` AND COALESCE(m.fecha_realizado, m.created_at)::date >= $${pIdx++}`;
      params.push(fecha_inicio);
    }
    if (fecha_fin) {
      whereClause += ` AND COALESCE(m.fecha_realizado, m.created_at)::date <= $${pIdx++}`;
      params.push(fecha_fin);
    }
    if (area) {
      whereClause += ` AND COALESCE(m.area_responsable, e.area) = $${pIdx++}`;
      params.push(area);
    }
    if (empresa) {
      whereClause += ` AND e.empresa = $${pIdx++}`;
      params.push(empresa);
    }
    if (tipo_mantenimiento) {
      whereClause += ` AND m.tipo_mantenimiento = $${pIdx++}`;
      params.push(tipo_mantenimiento);
    }
    if (centro_reporte === 'SIN_IDENTIFICAR') {
      whereClause += ' AND m.centro_stock_id IS NULL';
    } else if (centro_reporte) {
      whereClause += ` AND m.centro_stock_id = $${pIdx++}`;
      params.push(centro_reporte);
    }

    const resumenQuery = `
      SELECT 
        COUNT(DISTINCT m.id) as total_mantenimientos,
        COUNT(DISTINCT mi.id) as total_registros_consumo
      FROM mantenimientos m
      JOIN mantenimiento_insumos mi ON mi.mantenimiento_id = m.id
      LEFT JOIN equipos e ON m.equipo_id = e.id
      ${whereClause}
    `;
    const resumenRes = await pool.query(resumenQuery, params);

    const consumoPorAreaQuery = `
      SELECT 
        COALESCE(NULLIF(TRIM(m.area_responsable), ''), NULLIF(TRIM(e.area), ''), 'General') as area,
        m.centro_stock_id,
        i.id AS insumo_id, i.nombre AS insumo_nombre,
        i.unidad_medida,
        COUNT(DISTINCT m.id) as mantenimientos_count,
        COALESCE(SUM(mi.cantidad), 0) as unidades_consumidas
      FROM mantenimientos m
      JOIN mantenimiento_insumos mi ON mi.mantenimiento_id = m.id
      JOIN insumos i ON i.id = mi.insumo_id
      LEFT JOIN equipos e ON m.equipo_id = e.id
      ${whereClause}
      GROUP BY COALESCE(NULLIF(TRIM(m.area_responsable), ''), NULLIF(TRIM(e.area), ''), 'General'), m.centro_stock_id, i.id, i.nombre, i.unidad_medida
      ORDER BY area, m.centro_stock_id NULLS LAST, i.nombre;
    `;
    const areaRes = await pool.query(consumoPorAreaQuery, params);

    const consumoPorTipoQuery = `
      SELECT 
        m.tipo_mantenimiento,
        m.centro_stock_id,
        i.unidad_medida,
        COUNT(DISTINCT m.id) as mantenimientos_count,
        COALESCE(SUM(mi.cantidad), 0) as unidades_consumidas
      FROM mantenimientos m
      JOIN mantenimiento_insumos mi ON mi.mantenimiento_id = m.id
      JOIN insumos i ON i.id = mi.insumo_id
      LEFT JOIN equipos e ON m.equipo_id = e.id
      ${whereClause}
      GROUP BY m.tipo_mantenimiento, m.centro_stock_id, i.unidad_medida
      ORDER BY m.tipo_mantenimiento, m.centro_stock_id NULLS LAST, i.unidad_medida;
    `;
    const tipoRes = await pool.query(consumoPorTipoQuery, params);

    const topInsumosQuery = `
      SELECT 
        i.id as insumo_id,
        i.codigo,
        i.nombre,
        i.categoria,
        i.unidad_medida,
        i.presentacion,
        m.centro_stock_id,
        COALESCE(SUM(mi.cantidad), 0) as cantidad_consumida,
        COUNT(DISTINCT m.id) as usos_mantenimiento_count
      FROM mantenimientos m
      JOIN mantenimiento_insumos mi ON mi.mantenimiento_id = m.id
      JOIN insumos i ON mi.insumo_id = i.id
      LEFT JOIN equipos e ON m.equipo_id = e.id
      ${whereClause}
      GROUP BY i.id, i.codigo, i.nombre, i.categoria, i.unidad_medida, i.presentacion, m.centro_stock_id
      ORDER BY i.nombre, m.centro_stock_id NULLS LAST;
    `;
    const topRes = await pool.query(topInsumosQuery, params);

    res.json({
      resumen: resumenRes.rows[0],
      consumo_por_area: areaRes.rows,
      consumo_por_tipo: tipoRes.rows,
      top_insumos: topRes.rows
    });
  } catch (err) {
    console.error('Error al generar reporte de consumo:', err);
    res.status(500).json({ error: 'Error al generar reporte de consumo de insumos' });
  }
});

module.exports = router;
