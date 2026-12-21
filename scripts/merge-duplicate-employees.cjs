#!/usr/bin/env node
/*
 * Consolida empleados duplicados de forma controlada.
 *
 * Por defecto es SOLO LECTURA y genera una previsualización. No cambia
 * empleados, equipos, tickets, asignaciones, usuarios ni historial.
 *
 * Uso:
 *   node scripts/merge-duplicate-employees.cjs --map ruta/mapa.json
 *   node scripts/merge-duplicate-employees.cjs --map ruta/mapa.json --allow-fuzzy
 *   MERGE_EMPLOYEES_ALLOW_MUTATION=LOCAL_ONLY \
 *     node scripts/merge-duplicate-employees.cjs --map ruta/mapa.json --apply
 *
 * El modo --apply exige la variable explícita LOCAL_ONLY para evitar una
 * mutación accidental contra un servidor. Antes de usarlo se debe restaurar
 * y validar una copia de la base, y contar con una aprobación operativa.
 */
const fs = require('node:fs');
const path = require('node:path');
const pool = require('../backend/src/config/db');

function quoteIdentifier(value) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

function normalized(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function parseArgs(argv) {
  const args = { apply: false, allowFuzzy: false, map: null, output: null };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--apply') args.apply = true;
    else if (value === '--allow-fuzzy') args.allowFuzzy = true;
    else if (value === '--map') args.map = argv[++index];
    else if (value === '--output') args.output = argv[++index];
    else if (value === '--help' || value === '-h') args.help = true;
    else throw new Error(`Argumento no reconocido: ${value}`);
  }
  return args;
}

function readMapping(file) {
  if (!file) throw new Error('Indica --map con un JSON de pares duplicate_id/canonical_id.');
  const absolute = path.resolve(file);
  const parsed = JSON.parse(fs.readFileSync(absolute, 'utf8'));
  if (!Array.isArray(parsed) || parsed.length === 0) throw new Error('El mapa debe ser un arreglo no vacío.');
  const duplicateIds = new Set();
  const canonicalIds = new Set();
  return parsed.map((item, index) => {
    const duplicateId = Number(item.duplicate_id);
    const canonicalId = Number(item.canonical_id);
    if (!Number.isInteger(duplicateId) || !Number.isInteger(canonicalId) || duplicateId <= 0 || canonicalId <= 0) {
      throw new Error(`Mapa inválido en la posición ${index}: los IDs deben ser enteros positivos.`);
    }
    if (duplicateId === canonicalId) throw new Error(`El par ${duplicateId} no puede apuntar a sí mismo.`);
    if (duplicateIds.has(duplicateId)) throw new Error(`El duplicado ${duplicateId} aparece más de una vez.`);
    if (canonicalIds.has(duplicateId)) throw new Error(`El ID ${duplicateId} aparece como canónico y duplicado.`);
    duplicateIds.add(duplicateId);
    canonicalIds.add(canonicalId);
    return { duplicateId, canonicalId, reason: item.reason || null };
  });
}

async function foreignKeysToEmployees(client) {
  const result = await client.query(`
    SELECT DISTINCT tc.table_schema, tc.table_name, kcu.column_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON kcu.constraint_name = tc.constraint_name
     AND kcu.constraint_schema = tc.constraint_schema
    JOIN information_schema.constraint_column_usage ccu
      ON ccu.constraint_name = tc.constraint_name
     AND ccu.constraint_schema = tc.constraint_schema
    WHERE tc.constraint_type = 'FOREIGN KEY'
      AND tc.table_schema = 'public'
      AND ccu.table_schema = 'public'
      AND ccu.table_name = 'empleados'
      AND ccu.column_name = 'id'
      AND tc.table_name <> 'empleados'
    ORDER BY tc.table_schema, tc.table_name, kcu.column_name
  `);
  return result.rows;
}

async function employeeRows(client, ids) {
  return (await client.query(`
    SELECT id, nombre, email, no_empleado, estado
    FROM empleados
    WHERE id = ANY($1::int[])
    ORDER BY id
  `, [ids])).rows;
}

async function referenceCounts(client, foreignKeys, employeeId) {
  const counts = [];
  for (const key of foreignKeys) {
    const table = `${quoteIdentifier(key.table_schema)}.${quoteIdentifier(key.table_name)}`;
    const column = quoteIdentifier(key.column_name);
    const result = await client.query(`SELECT COUNT(*)::int AS count FROM ${table} WHERE ${column} = $1`, [employeeId]);
    if (result.rows[0].count > 0) counts.push({ ...key, count: result.rows[0].count });
  }
  return counts;
}

function buildPairResult(pair, canonical, duplicate, references, users, allowFuzzy) {
  const duplicateUsers = users.filter(item => Number(item.empleado_id) === pair.duplicateId);
  const canonicalUsers = users.filter(item => Number(item.empleado_id) === pair.canonicalId);
  const conflicts = [];
  if (normalized(canonical.email) && normalized(duplicate.email) && normalized(canonical.email) !== normalized(duplicate.email)) {
    conflicts.push('correos distintos');
  }
  if (normalized(canonical.no_empleado) && normalized(duplicate.no_empleado) && normalized(canonical.no_empleado) !== normalized(duplicate.no_empleado)) {
    conflicts.push('números de empleado distintos');
  }
  if (duplicateUsers.length > 0) conflicts.push('el duplicado tiene cuentas de usuario; requiere revisión');
  return {
    duplicate_id: pair.duplicateId,
    canonical_id: pair.canonicalId,
    reason: pair.reason,
    canonical: { nombre: canonical.nombre, email: canonical.email, no_empleado: canonical.no_empleado, estado: canonical.estado },
    duplicate: { nombre: duplicate.nombre, email: duplicate.email, no_empleado: duplicate.no_empleado, estado: duplicate.estado },
    nombre_normalizado_igual: normalized(canonical.nombre) === normalized(duplicate.nombre),
    cuentas_canonico: canonicalUsers.length,
    cuentas_duplicado: duplicateUsers.length,
    referencias: references,
    bloqueos: conflicts,
    aplicable: conflicts.length === 0 && (allowFuzzy || normalized(canonical.nombre) === normalized(duplicate.nombre)),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Uso: node scripts/merge-duplicate-employees.cjs --map mapa.json [--output reporte.json] [--allow-fuzzy] [--apply]');
    return;
  }
  if (args.apply && process.env.MERGE_EMPLOYEES_ALLOW_MUTATION !== 'LOCAL_ONLY') {
    throw new Error('Por seguridad --apply requiere MERGE_EMPLOYEES_ALLOW_MUTATION=LOCAL_ONLY.');
  }
  const mapping = readMapping(args.map);
  const client = await pool.connect();
  let transactionOpen = false;
  try {
    await client.query(args.apply ? 'BEGIN' : 'BEGIN TRANSACTION READ ONLY');
    transactionOpen = true;
    await client.query('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE');

    const ids = [...new Set(mapping.flatMap(item => [item.duplicateId, item.canonicalId]))];
    const rows = await employeeRows(client, ids);
    const byId = new Map(rows.map(row => [Number(row.id), row]));
    const missing = ids.filter(id => !byId.has(id));
    if (missing.length > 0) throw new Error(`No existen empleados para los IDs: ${missing.join(', ')}`);
    const foreignKeys = await foreignKeysToEmployees(client);
    const users = (await client.query(`
      SELECT id, empleado_id, username, role
      FROM usuarios
      WHERE empleado_id = ANY($1::int[])
      ORDER BY id
    `, [ids])).rows;
    const pairs = [];
    for (const pair of mapping) {
      const canonical = byId.get(pair.canonicalId);
      const duplicate = byId.get(pair.duplicateId);
      const references = await referenceCounts(client, foreignKeys, pair.duplicateId);
      pairs.push(buildPairResult(pair, canonical, duplicate, references, users, args.allowFuzzy));
    }
    const blocked = pairs.filter(item => !item.aplicable);
    if (args.apply && blocked.length > 0) {
      throw new Error(`La consolidación fue detenida: ${blocked.length} par(es) requieren revisión.`);
    }

    if (args.apply) {
      for (const pair of mapping) {
        for (const key of foreignKeys) {
          const table = `${quoteIdentifier(key.table_schema)}.${quoteIdentifier(key.table_name)}`;
          const column = quoteIdentifier(key.column_name);
          await client.query(`UPDATE ${table} SET ${column} = $1 WHERE ${column} = $2`, [pair.canonicalId, pair.duplicateId]);
        }
        await client.query(`UPDATE ${quoteIdentifier('public')}.${quoteIdentifier('empleados')}
          SET estado = 'inactivo'
          WHERE id = $1 AND estado <> 'inactivo'`, [pair.duplicateId]);
      }
      await client.query('COMMIT');
      transactionOpen = false;
    } else {
      await client.query('ROLLBACK');
      transactionOpen = false;
    }

    const report = {
      generated_at: new Date().toISOString(),
      mode: args.apply ? 'apply' : 'dry-run',
      read_only: !args.apply,
      foreign_keys_to_empleados: foreignKeys,
      totals: {
        pares: pairs.length,
        aplicables: pairs.filter(item => item.aplicable).length,
        bloqueados: blocked.length,
        referencias_a_mover: pairs.reduce((total, item) => total + item.referencias.reduce((sum, ref) => sum + ref.count, 0), 0),
      },
      pairs,
    };
    const output = JSON.stringify(report, null, 2);
    if (args.output) {
      const destination = path.resolve(args.output);
      fs.writeFileSync(destination, `${output}\n`, { encoding: 'utf8', mode: 0o600 });
      console.log(`Reporte escrito en ${destination}`);
    } else {
      console.log(output);
    }
  } catch (error) {
    if (transactionOpen) await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
    await pool.end().catch(() => {});
  }
}

main().catch(error => {
  console.error(`No fue posible preparar la consolidación: ${error.message}`);
  process.exitCode = 1;
});
