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

export function formatPlanCellDisplay(cell, planEntry) {
  if (cell?.plan_tarea && String(cell.plan_tarea).trim() !== '') {
    return String(cell.plan_tarea).trim();
  }
  const count = Number(planEntry?.count || 0);
  if (count <= 0) return '';
  const list = planEntry?.mantenimientos || [];
  const codes = [...new Set(list.map((m) => String(m?.tarea_r1pti1 || 2)))];
  const codeLabel = codes.length <= 1 ? (codes[0] || '2') : codes.join('/');
  return count > 1 ? `${codeLabel}×${count}` : codeLabel;
}

export function computeProgramaSummary({ anio, categorias = [], celdas = [], planPorCelda = {}, realPorCelda = {} }) {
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
    cellMap,
    weeklyStats,
    monthlyStats,
    annualPlan,
    annualReal,
    annualCumplido,
    cumplimientoAnual
  };
}
