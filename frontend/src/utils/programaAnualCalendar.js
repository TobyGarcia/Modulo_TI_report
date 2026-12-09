export const MONTH_NAMES = [
  'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO',
  'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'
];

export const MONTH_SHORT = [
  'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
  'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'
];

export const TAREAS_R1PTI1 = [
  { codigo: '1', label: '1: Revisión de estado físico', short: 'Revisión física' },
  { codigo: '2', label: '2: Mantenimiento preventivo', short: 'Preventivo' },
  { codigo: '3', label: '3: Mantenimiento predictivo', short: 'Predictivo' },
  { codigo: '4', label: '4: Depuración de información y aplicaciones', short: 'Depuración' }
];

/**
 * Devuelve las semanas reales (4 o 5) de un mes en calendario lunes-domingo.
 */
export function getMonthWeeks(year, month) {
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

export function getYearCalendarGrid(year) {
  return MONTH_NAMES.map((nombre, index) => {
    const mes = index + 1;
    return {
      mes,
      nombre,
      shortName: MONTH_SHORT[index],
      semanas: getMonthWeeks(year, mes)
    };
  });
}

export function computeProgramaSummary({ anio, categorias = [], celdas = [], realPorCelda = {} }) {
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
      let weekCumplido = 0;

      for (const cat of categorias) {
        const key = `${cat.id}-${monthInfo.mes}-${w.semana}`;
        const cell = cellMap.get(key);
        const hasPlan = Boolean(cell?.plan_tarea && String(cell.plan_tarea).trim() !== '');
        const hasManualReal = Boolean(cell?.real_tarea_manual && String(cell.real_tarea_manual).trim() !== '');
        const autoCount = Number(realPorCelda[key]?.count || 0);
        const hasReal = hasManualReal || autoCount > 0;

        if (hasPlan) weekPlan += 1;
        if (hasReal) weekReal += 1;
        if (hasPlan && hasReal) weekCumplido += 1;
      }

      weeklyStats[`${monthInfo.mes}-${w.semana}`] = { plan: weekPlan, real: weekReal, cumplido: weekCumplido };
      monthPlan += weekPlan;
      monthReal += weekReal;
      monthCumplido += weekCumplido;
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
    cellMap,
    weeklyStats,
    monthlyStats,
    annualPlan,
    annualReal,
    annualCumplido,
    cumplimientoAnual
  };
}
