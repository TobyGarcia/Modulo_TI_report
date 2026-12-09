const MONTH_NAMES = [
  'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO',
  'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'
];

/**
 * Parsea una fecha YYYY-MM-DD o Date sin desfase de zona horaria.
 */
function parseDateParts(value) {
  if (!value) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return {
      year: value.getUTCFullYear(),
      month: value.getUTCMonth() + 1,
      day: value.getUTCDate()
    };
  }
  const match = String(value).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return {
      year: Number(match[1]),
      month: Number(match[2]),
      day: Number(match[3])
    };
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return {
    year: parsed.getUTCFullYear(),
    month: parsed.getUTCMonth() + 1,
    day: parsed.getUTCDate()
  };
}

/**
 * Calcula la semana del mes (1..5) según calendario lunes-domingo.
 */
function getWeekOfMonth(value) {
  const parts = parseDateParts(value);
  if (!parts) return null;
  const firstDayOfMonth = new Date(Date.UTC(parts.year, parts.month - 1, 1));
  const mondayOffset = (firstDayOfMonth.getUTCDay() + 6) % 7;
  const week = Math.floor((parts.day - 1 + mondayOffset) / 7) + 1;
  return Math.min(5, Math.max(1, week));
}

/**
 * Devuelve las semanas reales (4 o 5) de un mes en formato lunes-domingo.
 */
function getMonthWeeks(year, month) {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstDayOfMonth = new Date(Date.UTC(year, month - 1, 1));
  const mondayOffset = (firstDayOfMonth.getUTCDay() + 6) % 7;

  const buckets = new Map();
  for (let day = 1; day <= daysInMonth; day++) {
    const semana = Math.min(5, Math.floor((day - 1 + mondayOffset) / 7) + 1);
    if (!buckets.has(semana)) {
      buckets.set(semana, { semana, startDay: day, endDay: day });
    } else {
      buckets.get(semana).endDay = day;
    }
  }

  return Array.from(buckets.values()).map((w) => {
    const mm = String(month).padStart(2, '0');
    const sd = String(w.startDay).padStart(2, '0');
    const ed = String(w.endDay).padStart(2, '0');
    return {
      ...w,
      startDate: `${year}-${mm}-${sd}`,
      endDate: `${year}-${mm}-${ed}`
    };
  });
}

/**
 * Devuelve los 12 meses del año con sus semanas lun-dom.
 */
function getYearCalendarGrid(year) {
  return MONTH_NAMES.map((nombre, index) => {
    const mes = index + 1;
    return {
      mes,
      nombre,
      semanas: getMonthWeeks(year, mes)
    };
  });
}

/**
 * Agrupa mantenimientos programados/ejecutados con fecha_programada en `anio`
 * por clave `${tipo_equipo_id}-${mes}-${semana}`.
 */
function buildPlanPorCelda(mantenimientos, anio) {
  const map = {};
  const targetYear = anio != null ? Number(anio) : null;
  for (const m of mantenimientos || []) {
    if (!m || !m.tipo_equipo_id) continue;
    const estado = String(m.estado || '').toLowerCase();
    if (!['programado', 'completado', 'realizado'].includes(estado)) continue;
    if (!m.fecha_programada) continue;
    const parts = parseDateParts(m.fecha_programada);
    if (!parts) continue;
    if (targetYear !== null && parts.year !== targetYear) continue;
    const semana = getWeekOfMonth(`${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`);
    if (!semana) continue;
    const key = `${m.tipo_equipo_id}-${parts.month}-${semana}`;
    if (!map[key]) {
      map[key] = { count: 0, mantenimientos: [] };
    }
    map[key].count += 1;
    map[key].mantenimientos.push({
      id: m.id,
      equipo_id: m.equipo_id,
      hostname: m.hostname,
      serial: m.serial,
      tipo_mantenimiento: m.tipo_mantenimiento,
      estado: m.estado,
      fecha_programada: m.fecha_programada,
      hora_programada: m.hora_programada || null,
      fecha_realizado: m.fecha_realizado || null,
      tecnico_nombre: m.tecnico_nombre,
      observaciones_equipo: m.observaciones_equipo || '',
      tarea_r1pti1: m.tarea_r1pti1 ?? null
    });
  }
  return map;
}

/**
 * Agrupa mantenimientos completados por clave `${tipo_equipo_id}-${mes}-${semana}`.
 */
function buildRealPorCelda(mantenimientos, anio) {
  const map = {};
  const targetYear = anio != null ? Number(anio) : null;
  for (const m of mantenimientos || []) {
    if (!m || !m.tipo_equipo_id) continue;
    const estado = String(m.estado || '').toLowerCase();
    if (!['completado', 'realizado'].includes(estado)) continue;
    const rawDate = m.fecha_realizado || m.fecha_programada;
    const parts = parseDateParts(rawDate);
    if (!parts) continue;
    if (targetYear !== null && parts.year !== targetYear) continue;
    const semana = getWeekOfMonth(`${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`);
    if (!semana) continue;
    const key = `${m.tipo_equipo_id}-${parts.month}-${semana}`;
    if (!map[key]) {
      map[key] = { count: 0, mantenimientos: [] };
    }
    map[key].count += 1;
    map[key].mantenimientos.push({
      id: m.id,
      equipo_id: m.equipo_id,
      hostname: m.hostname,
      serial: m.serial,
      tipo_mantenimiento: m.tipo_mantenimiento,
      tarea_r1pti1: m.tarea_r1pti1 ?? null,
      fecha_realizado: m.fecha_realizado,
      fecha_programada: m.fecha_programada,
      tecnico_nombre: m.tecnico_nombre,
      trabajo_realizado: m.trabajo_realizado
    });
  }
  return map;
}

/**
 * Calcula totales semanales, mensuales y cumplimiento anual del programa.
 */
function computeProgramaSummary({ anio, categorias = [], celdas = [], planPorCelda = {}, realPorCelda = {} }) {
  const grid = getYearCalendarGrid(anio);
  const cellMap = new Map();
  for (const c of celdas) {
    cellMap.set(`${c.tipo_equipo_id}-${c.mes}-${c.semana}`, c);
  }

  let annualPlan = 0;
  let annualReal = 0;
  let annualCumplido = 0;
  const weeklyStats = {};
  const monthlyStats = {};

  for (const monthInfo of grid) {
    let monthPlan = 0;
    let monthReal = 0;
    let monthCumplido = 0;

    for (const w of monthInfo.semanas) {
      let weekPlan = 0;
      let weekReal = 0;

      for (const cat of categorias) {
        const key = `${cat.id}-${monthInfo.mes}-${w.semana}`;
        const cell = cellMap.get(key);
        const hasManualPlan = Boolean(cell?.plan_tarea && String(cell.plan_tarea).trim() !== '');
        const hasManualReal = Boolean(cell?.real_tarea_manual && String(cell.real_tarea_manual).trim() !== '');
        const cellPlan = Math.max(hasManualPlan ? 1 : 0, Number(planPorCelda[key]?.count || 0));
        const cellReal = hasManualReal ? 1 : Number(realPorCelda[key]?.count || 0);
        const cellCumplido = Math.min(cellPlan, cellReal);

        weekPlan += cellPlan;
        weekReal += cellReal;
        monthCumplido += cellCumplido;
      }

      weeklyStats[`${monthInfo.mes}-${w.semana}`] = { plan: weekPlan, real: weekReal };
      monthPlan += weekPlan;
      monthReal += weekReal;
    }

    const cumplimiento = monthPlan > 0 ? Math.min(100, Math.round((monthCumplido / monthPlan) * 100)) : null;
    monthlyStats[monthInfo.mes] = { plan: monthPlan, real: monthReal, cumplido: monthCumplido, cumplimiento };
    annualPlan += monthPlan;
    annualReal += monthReal;
    annualCumplido += monthCumplido;
  }

  const cumplimientoAnual = annualPlan > 0 ? Math.min(100, Math.round((annualCumplido / annualPlan) * 100)) : 0;

  return {
    grid,
    weeklyStats,
    monthlyStats,
    annualPlan,
    annualReal,
    annualCumplido,
    cumplimientoAnual
  };
}

module.exports = {
  MONTH_NAMES,
  parseDateParts,
  getWeekOfMonth,
  getMonthWeeks,
  getYearCalendarGrid,
  buildPlanPorCelda,
  buildRealPorCelda,
  computeProgramaSummary
};
