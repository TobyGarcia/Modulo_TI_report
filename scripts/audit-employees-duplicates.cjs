#!/usr/bin/env node
/*
 * Auditoría de sólo lectura para consolidación de personal.
 * No actualiza empleados, usuarios, equipos ni ninguna otra tabla.
 * Uso: node scripts/audit-employees-duplicates.cjs [ruta-salida.json]
 */
const fs = require('node:fs');
const path = require('node:path');
const pool = require('../backend/src/config/db');

function key(value) {
  return String(value || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9@._-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function similarity(left, right) {
  if (!left || !right) return 0;
  const rows = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    let diagonal = rows[0]; rows[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const above = rows[j];
      rows[j] = left[i - 1] === right[j - 1]
        ? diagonal
        : Math.min(rows[j] + 1, rows[j - 1] + 1, diagonal + 1);
      diagonal = above;
    }
  }
  return 1 - rows[right.length] / Math.max(left.length, right.length);
}

function groupBy(items, selector) {
  const groups = new Map();
  for (const item of items) {
    const value = selector(item);
    if (!value) continue;
    if (!groups.has(value)) groups.set(value, []);
    groups.get(value).push(item);
  }
  return [...groups.values()].filter(group => group.length > 1);
}

function equipmentSummary(row) {
  return {
    id: row.id,
    hostname: row.hostname,
    serial: row.serial,
    personal_asignado: row.personal_asignado,
    empleado_id: row.empleado_id,
  };
}

async function main() {
  const employees = (await pool.query(`
    SELECT e.id, e.nombre, e.email, e.no_empleado, e.empresa, e.area, e.puesto, e.estado,
      (SELECT COUNT(*)::int FROM usuarios u WHERE u.empleado_id=e.id) AS cuentas_usuario,
      COALESCE((SELECT json_agg(json_build_object(
        'id', eq.id, 'hostname', eq.hostname, 'serial', eq.serial,
        'personal_asignado', eq.personal_asignado, 'empleado_id', eq.empleado_id
      ) ORDER BY eq.id) FROM equipos eq WHERE eq.empleado_id=e.id), '[]'::json) AS equipos
    FROM empleados e
    WHERE e.estado <> 'inactivo'
    ORDER BY e.id
  `)).rows;
  const unassignedEquipment = (await pool.query(`
    SELECT id, hostname, serial, personal_asignado, empleado_id
    FROM equipos
    WHERE empleado_id IS NULL AND NULLIF(TRIM(personal_asignado), '') IS NOT NULL
    ORDER BY id
  `)).rows;

  const candidates = [];
  const seen = new Set();
  const addGroup = (group, evidence, confidence) => {
    const ids = group.map(item => item.id).sort((a, b) => a - b);
    const marker = ids.join(',');
    if (seen.has(marker)) return;
    seen.add(marker);
    candidates.push({
      ids,
      confidence,
      evidence,
      records: group.map(item => ({
        ...item,
        equipos: Array.isArray(item.equipos) ? item.equipos : [],
      })),
    });
  };

  for (const group of groupBy(employees, item => key(item.email))) addGroup(group, ['correo exacto'], 'alto');
  for (const group of groupBy(employees, item => key(item.no_empleado))) addGroup(group, ['número de empleado exacto'], 'alto');
  for (const group of groupBy(employees, item => key(item.nombre))) addGroup(group, ['nombre normalizado exacto'], 'revisión');

  for (let left = 0; left < employees.length; left += 1) {
    for (let right = left + 1; right < employees.length; right += 1) {
      const first = key(employees[left].nombre);
      const second = key(employees[right].nombre);
      const score = similarity(first, second);
      if (first.length >= 8 && second.length >= 8 && score >= 0.9) {
        addGroup([employees[left], employees[right]], [`nombre similar (${score.toFixed(3)})`], 'revisión');
      }
    }
  }

  const nameMatches = new Map();
  for (const employee of employees) {
    const employeeName = key(employee.nombre);
    if (!employeeName) continue;
    if (!nameMatches.has(employeeName)) nameMatches.set(employeeName, []);
    nameMatches.get(employeeName).push(employee);
  }
  const equipmentCandidates = unassignedEquipment.map(equipment => {
    const matches = nameMatches.get(key(equipment.personal_asignado)) || [];
    return { equipment: equipmentSummary(equipment), matches: matches.map(item => ({ id: item.id, nombre: item.nombre, email: item.email })) };
  }).filter(item => item.matches.length > 0);

  const report = {
    generated_at: new Date().toISOString(),
    read_only: true,
    totals: {
      empleados_activos: employees.length,
      candidatos_fusion: candidates.length,
      equipos_sin_empleado_con_nombre: unassignedEquipment.length,
      equipos_con_candidato_unico: equipmentCandidates.filter(item => item.matches.length === 1).length,
    },
    candidates,
    equipment_candidates: equipmentCandidates,
  };
  const output = JSON.stringify(report, null, 2);
  const destination = process.argv[2];
  if (destination) {
    const absolute = path.resolve(destination);
    fs.writeFileSync(absolute, `${output}\n`, { encoding: 'utf8', mode: 0o600 });
    console.log(`Reporte de sólo lectura escrito en ${absolute}`);
  } else {
    console.log(output);
  }
}

main().catch(error => {
  console.error(`No fue posible completar la auditoría de sólo lectura: ${error.message}`);
  process.exitCode = 1;
}).finally(() => pool.end().catch(() => {}));
