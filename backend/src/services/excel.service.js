const xlsx = require('xlsx');
const { computeProgramaSummary } = require('./programa-anual.service');

function excelValue(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  return value;
}

function safeSheetName(name, usedNames) {
  const base = String(name || 'Sin categoría').replace(/[\\\\/:?*\[\]]/g, ' ').replace(/\s+/g, ' ').trim() || 'Sin categoría';
  let candidate = base.slice(0, 31);
  let suffix = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const postfix = ` (${suffix++})`;
    candidate = `${base.slice(0, 31 - postfix.length)}${postfix}`;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function buildWorksheet(headers, rows) {
  const worksheet = xlsx.utils.aoa_to_sheet([headers, ...rows]);
  worksheet['!autofilter'] = { ref: `A1:${xlsx.utils.encode_col(Math.max(headers.length - 1, 0))}${Math.max(rows.length + 1, 1)}` };
  worksheet['!cols'] = headers.map((header, index) => ({
    wch: Math.min(42, Math.max(12, String(header).length + 2, ...rows.slice(0, 100).map(row => String(row[index] ?? '').length + 2)))
  }));
  return worksheet;
}

const { formatInventoryNumber } = require('../utils/inventoryNumber');

const GENERAL_EXPORT_COLUMNS = [
  { nombre: 'ID', clave: 'id' },
  { nombre: 'No. de inventario', clave: 'numero_inventario' },
  { nombre: 'Personal asignado', clave: 'responsable' },
  { nombre: 'Empresa', clave: 'empresa' },
  { nombre: 'Base / Ciudad', clave: 'ciudad' },
  { nombre: 'Hostname', clave: 'hostname' },
  { nombre: 'Marca', clave: 'marca' },
  { nombre: 'Modelo', clave: 'modelo' },
  { nombre: 'Número de serie', clave: 'serial' }
];

const FINAL_EXPORT_COLUMNS = [
  { nombre: 'Estado físico', clave: 'estado_fisico' },
  { nombre: 'Uso recomendado', clave: 'uso_recomendado' },
  { nombre: 'Observaciones', clave: 'observaciones' }
];

const GENERAL_KEYS = new Set(GENERAL_EXPORT_COLUMNS.map(column => column.clave));
const FINAL_KEYS = new Set(FINAL_EXPORT_COLUMNS.map(column => column.clave));

function exportValue(row, key) {
  // Los atributos de categoría son la fuente más específica; los campos de la
  // tabla principal conservan compatibilidad con inventarios anteriores.
  const detailValue = row[`detail__${key}`];
  if (key === 'numero_inventario') return formatInventoryNumber(row[key]);
  return excelValue(detailValue ?? row[key]);
}

/**
 * Crea un libro de inventario con una hoja por categoría. Recibe los datos ya
 * consultados para mantener este módulo independiente de PostgreSQL.
 */
function buildInventoryWorkbook(categories) {
  const workbook = xlsx.utils.book_new();
  const usedNames = new Set(['resumen']);
  const total = categories.reduce((sum, category) => sum + category.rows.length, 0);
  const generatedAt = new Date().toLocaleString('es-MX');
  const summaryRows = [
    ['Reporte', 'Inventario de equipos QR'],
    ['Generado', generatedAt],
    ['Total de equipos', total],
    [],
    ['Categoría', 'Equipos exportados'],
    ...categories.map(category => [category.nombre, category.rows.length])
  ];
  const summary = xlsx.utils.aoa_to_sheet(summaryRows);
  summary['!cols'] = [{ wch: 34 }, { wch: 22 }];
  xlsx.utils.book_append_sheet(workbook, summary, 'Resumen');

  for (const category of categories) {
    const technicalColumns = category.attributes.filter(attribute =>
      !GENERAL_KEYS.has(attribute.clave) && !FINAL_KEYS.has(attribute.clave)
    );
    const bitLockerColumns = Number(category.id) === 1
      ? [
        { nombre: 'BitLocker habilitado', clave: 'bitlocker_habilitado' },
        { nombre: 'Identificador BitLocker', clave: 'bitlocker_identificador' },
        { nombre: 'Clave de recuperación BitLocker', clave: 'bitlocker_clave' }
      ]
      : [];
    const columns = [...GENERAL_EXPORT_COLUMNS, ...technicalColumns, ...bitLockerColumns, ...FINAL_EXPORT_COLUMNS];
    const headers = columns.map(column => column.nombre);
    const rows = category.rows.map(row => columns.map(column => exportValue(row, column.clave)));
    xlsx.utils.book_append_sheet(workbook, buildWorksheet(headers, rows), safeSheetName(category.nombre, usedNames));
  }

  return xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx', compression: true });
}

function buildEmployeesWorkbook(employees) {
  const columns = [
    { label: 'ID', key: 'id' },
    { label: 'Nombre', key: 'nombre' },
    { label: 'No. de empleado', key: 'no_empleado' },
    { label: 'Correo', key: 'email' },
    { label: 'Empresa', key: 'empresa' },
    { label: 'Área', key: 'area' },
    { label: 'Puesto', key: 'puesto' },
    { label: 'Base', key: 'base_nombre' },
    { label: 'Rol', key: 'role' },
    { label: 'Estado', key: 'estado' },
    { label: 'Usuario', key: 'username' },
    { label: 'Equipos asignados', key: 'equipos_asignados' },
    { label: 'Fecha de alta', key: 'created_at' },
    { label: 'Última actualización', key: 'updated_at' }
  ];
  const safeText = value => {
    if (value === null || value === undefined) return '';
    const text = value instanceof Date ? value.toISOString() : String(value);
    return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  };
  const rows = employees.map(employee => columns.map(column => {
    const value = employee[column.key];
    return typeof value === 'number' ? value : safeText(value);
  }));
  const worksheet = buildWorksheet(columns.map(column => column.label), rows);
  const workbook = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(workbook, worksheet, 'Empleados');
  return xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx', compression: true });
}

// Mapeo exacto de los encabezados en español recibidos del Excel/CSV a las columnas de la tabla de PostgreSQL
const COLUMN_MAPPING = {
  'ID': 'id',
  'Item': 'item',
  'tipo_equipo': 'tipo_equipo',
  'Tipo de equipo': 'tipo_equipo',
  'Categoría': 'tipo_equipo',
  'estado': 'estado',
  'Estado': 'estado',
  'Personal Asignado': 'personal_asignado',
  'Responsable': 'personal_asignado',
  'Usuario': 'personal_asignado',
  'Empresa': 'empresa',
  'Correo': 'email',
  'Email': 'email',
  'Correo institucional': 'email',
  'Ciudad': 'ciudad',
  'Base / Ciudad': 'ciudad',
  'Base': 'ciudad',
  'Área': 'area',
  'hostname': 'hostname',
  'Marca': 'marca',
  'Fabricante': 'marca',
  'Modelo': 'modelo',
  'Serial': 'serial',
  'Serie': 'serial',
  'Número de serie': 'serial',
  'SO': 'so',
  'Sistema operativo': 'so',
  'CPU (Modelo/Generación)': 'cpu',
  'Procesador': 'cpu',
  'Capacidad de la RAM': 'ram_capacidad',
  'RAM': 'ram_capacidad',
  'Capacidad del Disco': 'disco_capacidad',
  'Almacenamiento': 'disco_capacidad',
  'GPU (Integrada/Dedicada)': 'gpu_tipo',
  'Tipo de GPU': 'gpu_tipo',
  'Modelo GPU': 'gpu_modelo',
  'Modelo de GPU': 'gpu_modelo',
  'Estado Físico': 'estado_fisico',
  'MAC WiFI': 'mac_wifi',
  'MAC Wi-Fi / red': 'mac_wifi',
  'Uso Recomendado': 'uso_recomendado',
  'Observaciones': 'observaciones',
  'Notas': 'observaciones',
  'BitLocker habilitado': 'bitlocker_habilitado',
  'Identificador BitLocker': 'bitlocker_identificador',
  'Clave de recuperación BitLocker': 'bitlocker_clave'
};

const PLACEHOLDER_SERIALS = new Set(['', 'NA', 'N/A', 'S/N', 'SN', '-', '--', '---']);
const GENERIC_HOSTNAMES = new Set([
  '', 'DESKTOP', 'LAPTOP', 'PC', 'SIN ASIGNAR', 'NO ASIGNADO',
  'RESGUARDO', 'RESGUARDO IT', 'RESGUARDO_TI', 'INFRAESTRUCTURA',
  'FINANZAS', 'GERENCIA', 'ADMIN', 'MCCLICK', 'ITZAMNA', 'DELL'
]);

function normalizeSerialKey(serial) {
  const clean = String(serial || '').trim().toUpperCase();
  if (!clean || PLACEHOLDER_SERIALS.has(clean) || /^X+$/.test(clean) || /^-+$/.test(clean)) {
    return '';
  }
  return clean;
}

function normalizeMacKey(mac) {
  const clean = String(mac || '').trim().toUpperCase().replace(/[^0-9A-F]/g, '');
  return clean.length === 12 ? clean : '';
}

function normalizeHostnameKey(hostname) {
  const clean = String(hostname || '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (!clean || GENERIC_HOSTNAMES.has(clean)) return '';
  return clean;
}

/**
 * Escudo anti-duplicados para importación de equipos desde Excel/CSV.
 * Detecta duplicados tanto dentro del mismo archivo como contra los registros
 * ya existentes en PostgreSQL (por serial normalizado, MAC o hostname cuando
 * no hay serial).
 */
function analyzeImportDuplicates(records, existingEquipos = []) {
  const dbBySerial = new Map();
  const dbByMac = new Map();
  const dbByHostname = new Map();

  for (const eq of existingEquipos) {
    const sKey = normalizeSerialKey(eq.serial);
    if (sKey && !dbBySerial.has(sKey)) dbBySerial.set(sKey, eq);
    const mKey = normalizeMacKey(eq.mac_wifi);
    if (mKey && !dbByMac.has(mKey)) dbByMac.set(mKey, eq);
    const hKey = normalizeHostnameKey(eq.hostname);
    if (hKey && !dbByHostname.has(hKey)) dbByHostname.set(hKey, eq);
  }

  const fileSerials = new Set();
  const fileMacs = new Set();
  const fileHostnames = new Set();

  const accepted = [];
  const duplicates = [];
  const skippedInvalid = [];

  records.forEach((record, idx) => {
    const rowNumber = idx + 2; // +1 encabezado, +1 índice base 1
    const sKey = normalizeSerialKey(record.serial);
    const mKey = normalizeMacKey(record.mac_wifi);
    const hKey = normalizeHostnameKey(record.hostname);
    const hasAnyIdentifier = Boolean(sKey || String(record.hostname || '').trim() || String(record.marca || '').trim());

    if (!sKey && !String(record.hostname || '').trim()) {
      skippedInvalid.push({ fila: rowNumber, motivo: 'Sin número de serie ni hostname' });
      return;
    }

    // 1. Duplicado dentro del mismo archivo
    if (sKey && fileSerials.has(sKey)) {
      duplicates.push({
        fila: rowNumber,
        serial: record.serial,
        hostname: record.hostname,
        origen: 'archivo',
        motivo: `Número de serie "${sKey}" repetido en el archivo`
      });
      return;
    }
    if (!sKey && mKey && fileMacs.has(mKey)) {
      duplicates.push({
        fila: rowNumber,
        serial: '',
        hostname: record.hostname,
        origen: 'archivo',
        motivo: `MAC Wi-Fi "${record.mac_wifi}" repetida en el archivo (sin serie)`
      });
      return;
    }
    if (!sKey && !mKey && hKey && fileHostnames.has(hKey)) {
      duplicates.push({
        fila: rowNumber,
        serial: '',
        hostname: record.hostname,
        origen: 'archivo',
        motivo: `Hostname "${record.hostname}" repetido en el archivo (sin serie)`
      });
      return;
    }

    // 2. Duplicado contra base de datos existente
    let matchedDb = null;
    let matchReason = '';
    if (sKey && dbBySerial.has(sKey)) {
      matchedDb = dbBySerial.get(sKey);
      matchReason = `Serial "${sKey}" ya existe en BD (ID #${matchedDb.id})`;
    } else if (!sKey && mKey && dbByMac.has(mKey)) {
      matchedDb = dbByMac.get(mKey);
      matchReason = `MAC Wi-Fi "${record.mac_wifi}" ya existe en BD (ID #${matchedDb.id}, sin serie)`;
    } else if (!sKey && !mKey && hKey && dbByHostname.has(hKey)) {
      matchedDb = dbByHostname.get(hKey);
      matchReason = `Hostname "${record.hostname}" ya existe en BD (ID #${matchedDb.id}, sin serie)`;
    }

    if (sKey) fileSerials.add(sKey);
    if (mKey) fileMacs.add(mKey);
    if (hKey && !sKey) fileHostnames.add(hKey);

    if (matchedDb) {
      duplicates.push({
        fila: rowNumber,
        serial: sKey || '',
        hostname: record.hostname || '',
        origen: 'bd',
        matchedId: matchedDb.id,
        motivo: matchReason,
        record: { ...record, serial: sKey || null }
      });
      return;
    }

    if (hasAnyIdentifier) {
      accepted.push({
        fila: rowNumber,
        record: { ...record, serial: sKey || null }
      });
    }
  });

  return { accepted, duplicates, skippedInvalid };
}

function parseExcelBuffer(buffer) {
  const workbook = xlsx.read(buffer, { type: 'buffer' });
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const rawData = xlsx.utils.sheet_to_json(worksheet, { defval: '' });

  return rawData.map((row) => {
    const mappedRow = {};
    for (const [excelCol, dbCol] of Object.entries(COLUMN_MAPPING)) {
      // Normalize headers so legacy seeders with lowercase labels and accents work too.
      const key = Object.keys(row).find(
        k => k.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() ===
          excelCol.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      );
      if (key && !mappedRow[dbCol]) {
        mappedRow[dbCol] = String(row[key]).trim();
      } else if (!(dbCol in mappedRow)) {
        mappedRow[dbCol] = '';
      }
    }
    return mappedRow;
  });
}

function formatPlanCellValue(cell, planEntry) {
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

/**
 * Genera el libro Excel (.xlsx) del Programa Anual de Mantenimiento TI (SGI R1PTI1, Versión 02).
 */
function buildProgramaAnualWorkbook({ anio, base = 'PERU', categorias = [], celdas = [], planPorCelda = {}, realPorCelda = {}, notas = '' }) {
  const workbook = xlsx.utils.book_new();
  const { grid, weeklyStats, monthlyStats, annualPlan, annualReal, cumplimientoAnual } = computeProgramaSummary({
    anio,
    categorias,
    celdas,
    planPorCelda,
    realPorCelda
  });

  const cellMap = new Map();
  for (const c of celdas) {
    cellMap.set(`${c.tipo_equipo_id}-${c.mes}-${c.semana}`, c);
  }

  const weekColumns = [];
  for (const m of grid) {
    for (const w of m.semanas) {
      weekColumns.push({ mes: m.mes, nombre: m.nombre, semana: w.semana });
    }
  }

  const fixedCols = 4; // Cód., Máquina/Equipos, Frec., P/R
  const totalCols = fixedCols + weekColumns.length;
  const padRow = (arr) => {
    const out = [...arr];
    while (out.length < totalCols) out.push('');
    return out;
  };

  const rows = [];
  const merges = [];

  // Encabezado SGI R1PTI1
  rows.push(padRow(['SISTEMA DE GESTIÓN INTEGRAL (SGI)', '', `PROGRAMA DE MANTENIMIENTO TI — BASE ${base}`, '', 'Código:', 'R1PTI1', 'Versión:', '02', 'AÑO:', anio]));
  rows.push(padRow(['Cumplimiento Anual:', `${cumplimientoAnual}%`, 'Total Plan:', annualPlan, 'Total Real:', annualReal]));
  rows.push([]);

  // Cabecera de 2 niveles: Meses + Semanas
  const monthHeaderRowIdx = rows.length;
  const monthRow = ['Cód.', 'Máquina / Equipos / Instalaciones', 'Frec.', 'P/R'];
  const weekRow = ['', '', '', ''];
  let colCursor = fixedCols;

  for (const m of grid) {
    const span = m.semanas.length;
    if (span > 1) {
      merges.push({ s: { r: monthHeaderRowIdx, c: colCursor }, e: { r: monthHeaderRowIdx, c: colCursor + span - 1 } });
    }
    for (let i = 0; i < span; i++) {
      monthRow.push(i === 0 ? m.nombre : '');
      weekRow.push(m.semanas[i].semana);
    }
    colCursor += span;
  }

  // Merge vertical de las 4 columnas fijas en las 2 filas de cabecera
  for (let c = 0; c < fixedCols; c++) {
    merges.push({ s: { r: monthHeaderRowIdx, c }, e: { r: monthHeaderRowIdx + 1, c } });
  }

  rows.push(monthRow);
  rows.push(weekRow);

  // Filas P y R por cada categoría
  for (const cat of categorias) {
    const code = cat.codigo_r1pti1 || `TI-${String(cat.id).padStart(2, '0')}`;
    const freq = cat.frecuencia || 'Semestral';
    const rowP = [code, cat.nombre, freq, 'P'];
    const rowR = ['', '', '', 'R'];

    const pRowIdx = rows.length;
    for (let c = 0; c < 3; c++) {
      merges.push({ s: { r: pRowIdx, c }, e: { r: pRowIdx + 1, c } });
    }

    for (const wc of weekColumns) {
      const key = `${cat.id}-${wc.mes}-${wc.semana}`;
      const cell = cellMap.get(key);
      const planVal = formatPlanCellValue(cell, planPorCelda[key]);
      const manualReal = cell?.real_tarea_manual ? String(cell.real_tarea_manual) : '';
      const autoCount = Number(realPorCelda[key]?.count || 0);
      const realVal = manualReal || (autoCount > 0 ? String(autoCount) : '');
      rowP.push(planVal);
      rowR.push(realVal);
    }

    rows.push(rowP);
    rows.push(rowR);
  }

  // Filas resumen inferiores: PLAN, REAL, TOTAL PLAN, TOTAL REAL, CUMPLIMIENTO
  const planRow = ['', 'PLAN', '', ''];
  const realRow = ['', 'REAL', '', ''];
  for (const wc of weekColumns) {
    const st = weeklyStats[`${wc.mes}-${wc.semana}`] || { plan: 0, real: 0 };
    planRow.push(st.plan);
    realRow.push(st.real);
  }
  rows.push(planRow);
  rows.push(realRow);

  const totalPlanRowIdx = rows.length;
  const totalPlanRow = ['', 'TOTAL PLAN', '', ''];
  const totalRealRow = ['', 'TOTAL REAL', '', ''];
  const compRow = ['', 'CUMPLIMIENTO (%)', '', ''];
  colCursor = fixedCols;

  for (const m of grid) {
    const span = m.semanas.length;
    const ms = monthlyStats[m.mes] || { plan: 0, real: 0, cumplimiento: null };
    if (span > 1) {
      merges.push({ s: { r: totalPlanRowIdx, c: colCursor }, e: { r: totalPlanRowIdx, c: colCursor + span - 1 } });
      merges.push({ s: { r: totalPlanRowIdx + 1, c: colCursor }, e: { r: totalPlanRowIdx + 1, c: colCursor + span - 1 } });
      merges.push({ s: { r: totalPlanRowIdx + 2, c: colCursor }, e: { r: totalPlanRowIdx + 2, c: colCursor + span - 1 } });
    }
    for (let i = 0; i < span; i++) {
      totalPlanRow.push(i === 0 ? ms.plan : '');
      totalRealRow.push(i === 0 ? ms.real : '');
      compRow.push(i === 0 ? (ms.cumplimiento !== null ? `${ms.cumplimiento}%` : 'N/A') : '');
    }
    colCursor += span;
  }

  rows.push(totalPlanRow);
  rows.push(totalRealRow);
  rows.push(compRow);

  // Leyenda, simbología y notas
  rows.push([]);
  rows.push(['LEYENDA DE TAREAS:', '1: Revisión de estado físico', '2: Mantenimiento preventivo', '3: Mantenimiento predictivo', '4: Depuración de información y aplicaciones']);
  rows.push(['SIMBOLOGÍA:', 'P: Programado / Planeado', 'R: Realizado / Ejecutado']);
  rows.push(['NOTAS:', notas || 'Sin notas registradas']);

  const sheet = xlsx.utils.aoa_to_sheet(rows);
  sheet['!merges'] = merges;
  sheet['!cols'] = [
    { wch: 10 },
    { wch: 36 },
    { wch: 14 },
    { wch: 6 },
    ...weekColumns.map(() => ({ wch: 5 }))
  ];

  xlsx.utils.book_append_sheet(workbook, sheet, `R1PTI1_${anio}`);
  return xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx', compression: true });
}

module.exports = {
  parseExcelBuffer,
  COLUMN_MAPPING,
  buildInventoryWorkbook,
  buildEmployeesWorkbook,
  buildProgramaAnualWorkbook,
  normalizeSerialKey,
  normalizeMacKey,
  normalizeHostnameKey,
  analyzeImportDuplicates
};
