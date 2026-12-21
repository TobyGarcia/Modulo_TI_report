#!/usr/bin/env node
/*
 * Cruce de personal local contra un export de Microsoft Entra.
 *
 * Es un proceso de sólo lectura: no crea identidades, no actualiza empleados
 * y no consolida registros. El resultado sirve para aprobar explícitamente
 * las fusiones que tengan evidencia de object_id/correo en Entra.
 *
 * Formato aceptado para --input: un arreglo JSON o una respuesta Graph con
 * la propiedad { "value": [...] }. Cada elemento puede usar los nombres de
 * Graph (id, displayName, mail, userPrincipalName, department, companyName,
 * accountEnabled) o sus equivalentes en español.
 *
 * Uso:
 *   node scripts/match-employees-entra.cjs --input entra-users.json
 *   node scripts/match-employees-entra.cjs --input entra-users.json --output cruce.json
 */
const fs = require('node:fs');
const path = require('node:path');
const pool = require('../backend/src/config/db');

function key(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9@._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function emailKey(value) {
  return String(value || '').trim().toLowerCase();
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

function parseArgs(argv) {
  const args = { input: null, output: null };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--input') args.input = argv[++index];
    else if (value === '--output') args.output = argv[++index];
    else if (value === '--help' || value === '-h') args.help = true;
    else throw new Error(`Argumento no reconocido: ${value}`);
  }
  return args;
}

function readDirectory(file) {
  if (!file) throw new Error('Indica --input con el export JSON de Microsoft Entra.');
  const absolute = path.resolve(file);
  const raw = JSON.parse(fs.readFileSync(absolute, 'utf8'));
  const values = Array.isArray(raw) ? raw : raw?.value;
  if (!Array.isArray(values)) throw new Error('El export debe ser un arreglo o una respuesta Graph con value[].');
  const invalid = [];
  const directory = values.map((item, index) => {
    const objectId = String(item.object_id || item.objectId || item.id || '').trim().toLowerCase();
    const email = emailKey(item.mail || item.email || item.userPrincipalName);
    const userPrincipalName = emailKey(item.userPrincipalName);
    const profile = {
      object_id: objectId || null,
      nombre: String(item.displayName || item.nombre || userPrincipalName || '').trim(),
      email,
      user_principal_name: userPrincipalName || null,
      area: String(item.department || item.area || '').trim(),
      empresa: String(item.companyName || item.empresa || '').trim(),
      puesto: String(item.jobTitle || item.puesto || '').trim(),
      cuenta_activa: item.accountEnabled !== false,
    };
    if (!profile.object_id || !profile.nombre || !profile.cuenta_activa) invalid.push({ index, object_id: profile.object_id, nombre: profile.nombre, motivo: !profile.cuenta_activa ? 'cuenta inactiva' : 'falta id o nombre' });
    return profile;
  }).filter(item => item.object_id && item.nombre && item.cuenta_activa);
  return { directory, invalid };
}

function addIndex(index, value, employee) {
  if (!value) return;
  if (!index.has(value)) index.set(value, []);
  index.get(value).push(employee);
}

function similarEmployees(employee, employees) {
  const current = key(employee.nombre);
  return employees
    .filter(other => Number(other.id) !== Number(employee.id))
    .map(other => ({ other, score: similarity(current, key(other.nombre)) }))
    .filter(item => item.score >= 0.9)
    .sort((a, b) => b.score - a.score)
    .map(item => ({ id: Number(item.other.id), nombre: item.other.nombre, email: item.other.email, empresa: item.other.empresa, area: item.other.area, score: Number(item.score.toFixed(3)) }));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Uso: node scripts/match-employees-entra.cjs --input entra-users.json [--output cruce.json]');
    return;
  }
  const { directory, invalid } = readDirectory(args.input);
  const employees = (await pool.query(`
    SELECT e.id, e.nombre, e.email, e.no_empleado, e.empresa, e.area, e.puesto, e.estado,
      COALESCE((SELECT COUNT(*)::int FROM equipos eq WHERE eq.empleado_id=e.id), 0) AS equipos,
      i.tenant_id, i.object_id AS entra_object_id
    FROM empleados e
    LEFT JOIN entra_identidades i ON i.empleado_id=e.id
    WHERE e.estado <> 'inactivo'
    ORDER BY e.id
  `)).rows;

  const byEmail = new Map();
  const byObjectId = new Map();
  for (const employee of employees) {
    addIndex(byEmail, emailKey(employee.email), employee);
    if (employee.entra_object_id) addIndex(byObjectId, String(employee.entra_object_id).toLowerCase(), employee);
  }

  const matches = [];
  const unmatched = [];
  const conflicts = [];
  for (const profile of directory) {
    const objectMatches = byObjectId.get(profile.object_id) || [];
    const emailMatches = byEmail.get(profile.email) || [];
    let localMatches = objectMatches;
    let matchType = 'object_id';
    if (localMatches.length === 0 && emailMatches.length === 1) {
      localMatches = emailMatches;
      matchType = 'correo_exacto';
    } else if (localMatches.length === 0 && emailMatches.length > 1) {
      conflicts.push({ profile, motivo: 'correo local asociado a varios empleados', empleado_ids: emailMatches.map(item => Number(item.id)) });
      continue;
    } else if (localMatches.length > 1) {
      conflicts.push({ profile, motivo: 'object_id asociado a varios empleados', empleado_ids: localMatches.map(item => Number(item.id)) });
      continue;
    }
    if (localMatches.length === 0) {
      unmatched.push({ profile, accion: 'sin_empleado_local' });
      continue;
    }
    for (const employee of localMatches) {
      const similar = similarEmployees(employee, employees);
      matches.push({
        profile,
        empleado: { id: Number(employee.id), nombre: employee.nombre, email: employee.email, empresa: employee.empresa, area: employee.area, equipos: Number(employee.equipos) },
        tipo_coincidencia: matchType,
        pares_similares: similar,
        accion: similar.length > 0 ? 'revisar_fusion_con_evidence_entra' : 'sin_fusion',
      });
    }
  }

  const report = {
    generated_at: new Date().toISOString(),
    read_only: true,
    source: 'Microsoft Entra export; no se consultó ni modificó el servidor',
    totals: {
      registros_entra_validos: directory.length,
      registros_entra_descartados: invalid.length,
      empleados_locales_activos: employees.length,
      coincidencias: matches.length,
      sin_empleado_local: unmatched.length,
      conflictos: conflicts.length,
      coincidencias_con_pares_similares: matches.filter(item => item.pares_similares.length > 0).length,
    },
    matches,
    unmatched,
    conflicts,
    invalid,
  };
  const output = JSON.stringify(report, null, 2);
  if (args.output) {
    const destination = path.resolve(args.output);
    fs.writeFileSync(destination, `${output}\n`, { encoding: 'utf8', mode: 0o600 });
    console.log(`Reporte de cruce escrito en ${destination}`);
  } else console.log(output);
}

main().catch(error => {
  console.error(`No fue posible cruzar el export de Entra: ${error.message}`);
  process.exitCode = 1;
}).finally(() => pool.end().catch(() => {}));
