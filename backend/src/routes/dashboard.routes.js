const express = require('express');
const pool = require('../config/db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');
const { centroPorBase } = require('../services/centro-stock.service');

const router = express.Router();

// Todas las rutas de dashboard requieren autenticación
router.use(authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'));

function baseCaseSql(expr) {
  return `CASE
    WHEN UPPER(TRANSLATE(TRIM(COALESCE(${expr}, '')), 'ÁÉÍÓÚÜáéíóúü', 'AEIOUUaeiouu')) IN ('PERU', 'BASE PERU') THEN 'PERU'
    WHEN UPPER(TRANSLATE(TRIM(COALESCE(${expr}, '')), 'ÁÉÍÓÚÜáéíóúü', 'AEIOUUaeiouu')) IN ('YL', 'BASE YL') THEN 'YL'
    ELSE NULL
  END`;
}

function normalizeRequestedBase(rawBase) {
  const clean = String(rawBase || '').trim();
  if (!clean || ['ALL', 'TODAS', 'TODOS'].includes(clean.toUpperCase())) return null;
  return centroPorBase(clean);
}

// Obtener estadísticas y KPIs para el Dashboard de Inicio (con filtro opcional ?base=PERU|YL)
router.get('/stats', async (req, res) => {
  try {
    const selectedBase = normalizeRequestedBase(req.query.base);
    const params = selectedBase ? [selectedBase] : [];

    const equipoBaseSql = baseCaseSql('e.ciudad');
    const empleadoBaseSql = baseCaseSql('cb.nombre');
    const mantBaseSql = baseCaseSql("COALESCE(NULLIF(TRIM(m.centro_stock_id), ''), e.ciudad)");
    const ticketBaseSql = baseCaseSql("COALESCE(NULLIF(TRIM(t.proyecto_nombre), ''), b_t.nombre, b_emp.nombre, eq.ciudad)");

    // 1. Resumen General (Equipos, Personal, Mantenimientos)
    const totalEquiposQuery = selectedBase
      ? pool.query(
          `SELECT COUNT(*) FROM equipos e WHERE (e.estado_id != 4 OR e.estado_id IS NULL) AND ${equipoBaseSql} = $1`,
          params
        )
      : pool.query('SELECT COUNT(*) FROM equipos WHERE estado_id != 4 OR estado_id IS NULL');

    const totalEmpleadosQuery = selectedBase
      ? pool.query(
          `SELECT COUNT(*)
           FROM empleados emp
           LEFT JOIN catalogos_bases cb ON cb.id = emp.base_id
           WHERE (emp.estado = 'activo' OR emp.estado IS NULL) AND ${empleadoBaseSql} = $1`,
          params
        )
      : pool.query("SELECT COUNT(*) FROM empleados WHERE estado = 'activo' OR estado IS NULL");

    const totalMantenimientosQuery = selectedBase
      ? pool.query(
          `SELECT COUNT(*)
           FROM mantenimientos m
           LEFT JOIN equipos e ON m.equipo_id = e.id
           WHERE ${mantBaseSql} = $1`,
          params
        )
      : pool.query('SELECT COUNT(*) FROM mantenimientos');

    const mantenimientosMesQuery = selectedBase
      ? pool.query(
          `SELECT COUNT(*)
           FROM mantenimientos m
           LEFT JOIN equipos e ON m.equipo_id = e.id
           WHERE m.estado IN ('realizado', 'completado')
             AND m.fecha_realizado >= date_trunc('month', CURRENT_DATE)
             AND m.fecha_realizado < date_trunc('month', CURRENT_DATE) + interval '1 month'
             AND ${mantBaseSql} = $1`,
          params
        )
      : pool.query(`
          SELECT COUNT(*)
          FROM mantenimientos
          WHERE estado IN ('realizado', 'completado')
            AND fecha_realizado >= date_trunc('month', CURRENT_DATE)
            AND fecha_realizado < date_trunc('month', CURRENT_DATE) + interval '1 month'
        `);

    // 2. Conteo de Equipos por Categoría con desglose granular por estado (Asignado / Resguardo / Mantenimiento / Baja)
    const porCategoriaQuery = pool.query(
      `SELECT
        te.id as tipo_id,
        te.nombre as tipo_nombre,
        COUNT(e.id) FILTER (WHERE e.estado_id != 4 OR e.estado_id IS NULL)::int as cantidad,
        COUNT(e.id) FILTER (WHERE LOWER(COALESCE(se.nombre, '')) LIKE '%asignado%')::int as asignados,
        COUNT(e.id) FILTER (WHERE LOWER(COALESCE(se.nombre, '')) LIKE '%resguardo%')::int as resguardo,
        COUNT(e.id) FILTER (WHERE LOWER(COALESCE(se.nombre, '')) LIKE '%mantenimiento%')::int as mantenimiento,
        COUNT(e.id) FILTER (WHERE LOWER(COALESCE(se.nombre, '')) LIKE '%baja%' OR e.estado_id = 4)::int as bajas,
        COUNT(e.id) FILTER (WHERE LOWER(COALESCE(se.nombre, '')) LIKE '%validar%')::int as por_validar
      FROM tipos_equipo te
      LEFT JOIN equipos e
        ON e.tipo_equipo_id = te.id
       ${selectedBase ? `AND ${equipoBaseSql} = $1` : ''}
      LEFT JOIN estados_equipo se
        ON se.id = e.estado_id
      GROUP BY te.id, te.nombre
      ORDER BY cantidad DESC, te.nombre ASC`,
      params
    );

    // 3. Conteo de Equipos por Estado
    const porEstadoQuery = pool.query(
      `SELECT
        se.id as estado_id,
        se.nombre as estado_nombre,
        COUNT(e.id)::int as cantidad
      FROM estados_equipo se
      LEFT JOIN equipos e
        ON e.estado_id = se.id
       ${selectedBase ? `AND ${equipoBaseSql} = $1` : ''}
      GROUP BY se.id, se.nombre
      ORDER BY se.id ASC`,
      params
    );

    // 4. KPIs de Mantenimiento
    const kpisMantenimientoQuery = pool.query(
      `SELECT
        COUNT(CASE WHEN m.tipo_mantenimiento ILIKE 'preventivo%' THEN 1 END)::int as preventivos,
        COUNT(CASE WHEN m.tipo_mantenimiento ILIKE 'correctivo%' THEN 1 END)::int as correctivos,
        COUNT(CASE WHEN m.estado IN ('realizado', 'completado') THEN 1 END)::int as realizados,
        COUNT(CASE WHEN m.estado = 'programado' OR m.estado = 'pendiente' THEN 1 END)::int as programados,
        COUNT(CASE WHEN m.estado = 'en_proceso' THEN 1 END)::int as en_proceso,
        COUNT(*) FILTER (WHERE m.tipo_mantenimiento ILIKE 'preventivo%' AND m.estado IN ('realizado', 'completado'))::int AS preventivos_completados,
        COUNT(*) FILTER (WHERE m.tipo_mantenimiento ILIKE 'preventivo%' AND m.estado IN ('realizado', 'completado', 'programado', 'pendiente', 'en_proceso'))::int AS preventivos_evaluados
      FROM mantenimientos m
      LEFT JOIN equipos e ON m.equipo_id = e.id
      ${selectedBase ? `WHERE ${mantBaseSql} = $1` : ''}`,
      params
    );

    // 5. Próximos Mantenimientos (Programados o Pendientes)
    const proximosMantenimientosQuery = pool.query(
      `SELECT
        m.id,
        m.equipo_id,
        m.tipo_mantenimiento,
        m.estado,
        m.fecha_programada,
        m.hora_programada,
        m.turno,
        m.tecnico_nombre,
        m.observaciones_equipo,
        e.hostname,
        e.serial,
        e.marca,
        e.modelo,
        e.ciudad as equipo_base,
        e.area as equipo_area,
        e.personal_asignado as equipo_personal_asignado
      FROM mantenimientos m
      JOIN equipos e ON m.equipo_id = e.id
      WHERE m.estado IN ('programado', 'pendiente', 'en_proceso')
        ${selectedBase ? `AND ${mantBaseSql} = $1` : ''}
      ORDER BY m.fecha_programada ASC NULLS LAST, m.id DESC
      LIMIT 10`,
      params
    );

    // 6. Consumo de materiales por insumo, unidad y centro (sin sumar unidades incompatibles)
    const consumoMaterialesQuery = pool.query(
      `SELECT COALESCE(NULLIF(TRIM(m.area_responsable), ''), 'Sin área') AS area,
             COALESCE(NULLIF(TRIM(m.empleado_responsable), ''), 'Sin responsable') AS responsable,
             COALESCE(m.centro_stock_id, 'Sin identificar') AS centro,
             i.id AS insumo_id, i.nombre AS insumo, i.unidad_medida,
             SUM(mi.cantidad) AS cantidad
      FROM mantenimiento_insumos mi
      JOIN mantenimientos m ON m.id = mi.mantenimiento_id
      LEFT JOIN equipos e ON m.equipo_id = e.id
      JOIN insumos i ON i.id = mi.insumo_id
      WHERE m.estado IN ('realizado', 'completado')
        ${selectedBase ? `AND ${mantBaseSql} = $1` : ''}
      GROUP BY 1, 2, 3, i.id, i.nombre, i.unidad_medida
      ORDER BY area, responsable, centro, i.nombre`,
      params
    );

    // 7. KPIs de Mesa de Ayuda alineados al flujo v2 (Recibidos / Asignados / En proceso / Finalizados)
    const mesaResumenQuery = pool.query(
      `SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE t.estado IN ('nuevo', 'abierto', 'pendiente_aprobacion'))::int AS recibidos,
        COUNT(*) FILTER (WHERE t.estado IN ('nuevo', 'abierto', 'pendiente_aprobacion') AND t.tecnico_id IS NULL)::int AS sin_asignar,
        COUNT(*) FILTER (WHERE t.estado = 'asignado')::int AS asignados,
        COUNT(*) FILTER (WHERE t.estado = 'en_proceso')::int AS en_proceso,
        COUNT(*) FILTER (WHERE t.estado NOT IN ('cerrado', 'rechazado', 'cancelado'))::int AS activos,
        COUNT(*) FILTER (WHERE t.estado IN ('cerrado', 'resuelto'))::int AS finalizados,
        COUNT(*) FILTER (WHERE t.estado IN ('rechazado', 'cancelado'))::int AS rechazados,
        COUNT(*) FILTER (WHERE t.prioridad IN ('urgente', 'critica', 'alta') AND t.estado NOT IN ('cerrado', 'rechazado', 'cancelado'))::int AS prioritarios_activos,
        COUNT(*) FILTER (WHERE t.estado IN ('cerrado', 'resuelto') AND t.fecha_resolucion >= date_trunc('month', CURRENT_DATE) AND t.fecha_resolucion < date_trunc('month', CURRENT_DATE) + interval '1 month')::int AS finalizados_mes,
        COUNT(*) FILTER (WHERE t.documento_estado = 'listo' OR EXISTS (SELECT 1 FROM reportes_tickets r WHERE r.ticket_id = t.id))::int AS con_reporte_pdf,
        COUNT(*) FILTER (WHERE t.calificacion_servicio IS NOT NULL)::int AS total_calificados,
        ROUND(AVG(t.calificacion_servicio) FILTER (WHERE t.calificacion_servicio IS NOT NULL), 1) AS promedio_satisfaccion
      FROM tickets_mantenimiento t
      LEFT JOIN catalogos_bases b_t ON b_t.id = t.base_id
      LEFT JOIN empleados emp ON emp.id = t.empleado_id
      LEFT JOIN catalogos_bases b_emp ON b_emp.id = emp.base_id
      LEFT JOIN equipos eq ON eq.id = t.equipo_id
      ${selectedBase ? `WHERE ${ticketBaseSql} = $1` : ''}`,
      params
    ).catch(() => ({ rows: [] }));

    // 8. Tickets v2 recientes / serie para tiempos, motivos y técnicos filtrados por base
    const mesaTicketsListQuery = pool.query(
      `SELECT
        t.id,
        t.folio,
        t.estado,
        t.prioridad,
        t.titulo,
        t.motivo_grupo,
        t.motivo_opcion,
        t.categoria_falla,
        t.solicitante_nombre,
        t.tecnico_nombre,
        t.calificacion_servicio,
        t.created_at,
        t.fecha_abierto,
        t.fecha_asignado,
        t.fecha_inicio_atencion,
        t.fecha_resolucion,
        t.updated_at,
        ${ticketBaseSql} AS base_clave
      FROM tickets_mantenimiento t
      LEFT JOIN catalogos_bases b_t ON b_t.id = t.base_id
      LEFT JOIN empleados emp ON emp.id = t.empleado_id
      LEFT JOIN catalogos_bases b_emp ON b_emp.id = emp.base_id
      LEFT JOIN equipos eq ON eq.id = t.equipo_id
      ${selectedBase ? `WHERE ${ticketBaseSql} = $1` : ''}
      ORDER BY t.id DESC
      LIMIT 400`,
      params
    ).catch(() => ({ rows: [] }));

    // 9. Resumen de Insumos y Stock por Base (PERU / YL)
    const insumosResumenQuery = pool.query(
      `SELECT
        COUNT(DISTINCT i.id)::int AS total_activos,
        COUNT(*) FILTER (WHERE COALESCE(s.stock_actual, 0) <= 0)::int AS sin_stock,
        COUNT(*) FILTER (WHERE COALESCE(s.stock_actual, 0) > 0 AND COALESCE(s.stock_actual, 0) <= COALESCE(s.stock_minimo, 0))::int AS stock_bajo
      FROM stock_insumos_centros s
      JOIN insumos i ON i.id = s.insumo_id
      WHERE i.estado = 'activo'
        ${selectedBase ? 'AND s.centro_stock_id = $1' : ''}`,
      params
    ).catch(() => ({ rows: [] }));

    const insumosAlertasQuery = pool.query(
      `SELECT
        i.id,
        i.codigo,
        i.nombre,
        i.unidad_medida,
        s.centro_stock_id AS centro,
        s.stock_actual,
        s.stock_minimo
      FROM stock_insumos_centros s
      JOIN insumos i ON i.id = s.insumo_id
      WHERE i.estado = 'activo'
        AND COALESCE(s.stock_actual, 0) <= COALESCE(s.stock_minimo, 0)
        ${selectedBase ? 'AND s.centro_stock_id = $1' : ''}
      ORDER BY COALESCE(s.stock_actual, 0) ASC, i.nombre ASC
      LIMIT 8`,
      params
    ).catch(() => ({ rows: [] }));

    const [
      totalEquiposRes,
      totalEmpleadosRes,
      totalMantenimientosRes,
      mantenimientosMesRes,
      porCategoriaRes,
      porEstadoRes,
      kpisMantenimientoRes,
      proximosMantenimientosRes,
      consumoMaterialesRes,
      mesaResumenRes,
      mesaTicketsListRes,
      insumosResumenRes,
      insumosAlertasRes
    ] = await Promise.all([
      totalEquiposQuery,
      totalEmpleadosQuery,
      totalMantenimientosQuery,
      mantenimientosMesQuery,
      porCategoriaQuery,
      porEstadoQuery,
      kpisMantenimientoQuery,
      proximosMantenimientosQuery,
      consumoMaterialesQuery,
      mesaResumenQuery,
      mesaTicketsListQuery,
      insumosResumenQuery,
      insumosAlertasQuery
    ]);

    const totalEquipos = parseInt(totalEquiposRes.rows[0]?.count, 10) || 0;
    const totalEmpleados = parseInt(totalEmpleadosRes.rows[0]?.count, 10) || 0;
    const totalMantenimientos = parseInt(totalMantenimientosRes.rows[0]?.count, 10) || 0;
    const mantenimientosMes = parseInt(mantenimientosMesRes.rows[0]?.count, 10) || 0;

    const kpisMant = kpisMantenimientoRes.rows[0] || {
      preventivos: 0,
      correctivos: 0,
      realizados: 0,
      programados: 0,
      en_proceso: 0
    };

    // Proporción histórica de preventivos completados entre preventivos activos o completados.
    const cumplimientoPreventivo = kpisMant.preventivos_evaluados > 0
      ? Math.round((kpisMant.preventivos_completados / kpisMant.preventivos_evaluados) * 100)
      : null;

    const mesaRow = mesaResumenRes.rows[0] || {};
    const mesaResumen = {
      total: Number(mesaRow.total) || 0,
      recibidos: Number(mesaRow.recibidos) || 0,
      sin_asignar: Number(mesaRow.sin_asignar) || 0,
      asignados: Number(mesaRow.asignados) || 0,
      en_proceso: Number(mesaRow.en_proceso) || 0,
      activos: Number(mesaRow.activos) || 0,
      finalizados: Number(mesaRow.finalizados) || 0,
      rechazados: Number(mesaRow.rechazados) || 0,
      prioritarios_activos: Number(mesaRow.prioritarios_activos) || 0,
      finalizados_mes: Number(mesaRow.finalizados_mes) || 0,
      con_reporte_pdf: Number(mesaRow.con_reporte_pdf) || 0,
      total_calificados: Number(mesaRow.total_calificados) || 0,
      promedio_satisfaccion: mesaRow.promedio_satisfaccion != null ? Number(mesaRow.promedio_satisfaccion) : null
    };

    const insumosRow = insumosResumenRes.rows[0] || {};
    const insumosResumen = {
      total_activos: Number(insumosRow.total_activos) || 0,
      sin_stock: Number(insumosRow.sin_stock) || 0,
      stock_bajo: Number(insumosRow.stock_bajo) || 0,
      alertas: insumosAlertasRes.rows || []
    };

    res.json({
      baseActiva: selectedBase || 'ALL',
      basesDisponibles: [
        { id: 'ALL', label: 'Todas las bases' },
        { id: 'PERU', label: 'Base Perú' },
        { id: 'YL', label: 'Base YL' }
      ],
      resumen: {
        totalEquipos,
        totalEmpleados,
        totalMantenimientos,
        mantenimientosMes
      },
      porCategoria: porCategoriaRes.rows,
      porEstado: porEstadoRes.rows,
      kpisMantenimiento: {
        ...kpisMant,
        cumplimientoPreventivo
      },
      proximosMantenimientos: proximosMantenimientosRes.rows,
      consumoMateriales: consumoMaterialesRes.rows,
      mesaTickets: {
        resumen: mesaResumen,
        tickets: mesaTicketsListRes.rows || []
      },
      insumosResumen
    });
  } catch (err) {
    console.error('Error al obtener estadísticas del dashboard:', err);
    res.status(500).json({ error: 'Error al obtener datos del dashboard' });
  }
});

module.exports = router;
