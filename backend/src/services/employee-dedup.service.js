const COMPANY_ALIAS_FALLBACKS = {
  agr: 'AGROKOOL',
  agrokool: 'AGROKOOL',
  aqr: 'AQUARIO TRANSPORTES ESPECIALIZADOS',
  aquario: 'AQUARIO TRANSPORTES ESPECIALIZADOS',
  'aquario transportes especializados': 'AQUARIO TRANSPORTES ESPECIALIZADOS',
  'aqurio transportes especializados': 'AQUARIO TRANSPORTES ESPECIALIZADOS',
  asp: 'ASPROMEX',
  aspromex: 'ASPROMEX',
  bal: 'BALAM INSPECCIONES',
  blm: 'BALAM INSPECCIONES',
  'balam inspecciones': 'BALAM INSPECCIONES',
  itz: 'ITZ OIL & GAS',
  'itz oil & gas': 'ITZ OIL & GAS',
  itzamna: 'ITZ OIL & GAS',
  'itzamna oil & gas': 'ITZ OIL & GAS',
  mos: 'MCCLICK OILFIELD SERVICES',
  macclick: 'MCCLICK OILFIELD SERVICES',
  mcclick: 'MCCLICK OILFIELD SERVICES',
  'macclick oilfield services': 'MCCLICK OILFIELD SERVICES',
  'mcclick oilfield servicies': 'MCCLICK OILFIELD SERVICES',
  'mcclick oilfield services': 'MCCLICK OILFIELD SERVICES'
};

const normalizeKey = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/**
 * Elimina empresas duplicadas de exactamente 3 letras en catalogos_empresas
 * cuando existe una empresa canónica con nombre completo asociada a ese acrónimo/alias.
 * Reasigna empleados, equipos y aliases antes de eliminar.
 */
async function cleanupDuplicateThreeLetterCompanies(client) {
  const colsRes = await client.query(`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'catalogos_empresas'
  `);
  const hasAcronimo = colsRes.rows.some((r) => r.column_name === 'acronimo');

  const empColsRes = await client.query(`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name IN ('empleados', 'equipos')
      AND column_name = 'empresa_id'
  `);
  const hasEmpEmpresaId = empColsRes.rows.some((r) => r.table_name === 'empleados');
  const hasEqEmpresaId = empColsRes.rows.some((r) => r.table_name === 'equipos');

  const aliasTableRes = await client.query(`SELECT to_regclass('catalogos_empresas_alias') AS tbl`);
  const hasAliasTable = Boolean(aliasTableRes.rows[0]?.tbl);

  const companiesRes = await client.query(
    `SELECT id, nombre${hasAcronimo ? ', acronimo' : ''} FROM catalogos_empresas ORDER BY id ASC`
  );
  const companies = companiesRes.rows;

  const byKey = new Map();
  for (const c of companies) {
    const k = normalizeKey(c.nombre);
    if (k && !byKey.has(k)) byKey.set(k, c);
  }

  let deletedCount = 0;
  for (const dup of companies) {
    const trimmedName = String(dup.nombre || '').trim();
    if (trimmedName.length !== 3) continue;

    const dupKey = normalizeKey(trimmedName);
    let canonical = null;

    if (hasAcronimo) {
      canonical = companies.find(
        (c) => c.id !== dup.id && String(c.nombre || '').trim().length > 3 && normalizeKey(c.acronimo) === dupKey
      ) || null;
    }

    if (!canonical && COMPANY_ALIAS_FALLBACKS[dupKey]) {
      const targetKey = normalizeKey(COMPANY_ALIAS_FALLBACKS[dupKey]);
      const candidate = byKey.get(targetKey);
      if (candidate && candidate.id !== dup.id && String(candidate.nombre || '').trim().length > 3) {
        canonical = candidate;
      }
    }

    if (!canonical) continue;

    const canonicalAcronym = (hasAcronimo && canonical.acronimo) ? canonical.acronimo : trimmedName.toUpperCase();

    if (hasEmpEmpresaId) {
      await client.query(
        `UPDATE empleados
         SET empresa_id = $1, empresa = $2
         WHERE empresa_id = $3 OR (empresa_id IS NULL AND LOWER(TRIM(COALESCE(empresa, ''))) = $4)`,
        [canonical.id, canonical.nombre, dup.id, dupKey]
      );
    } else {
      await client.query(
        `UPDATE empleados SET empresa = $1 WHERE LOWER(TRIM(COALESCE(empresa, ''))) = $2`,
        [canonical.nombre, dupKey]
      );
    }

    if (hasEqEmpresaId) {
      await client.query(
        `UPDATE equipos
         SET empresa_id = $1, empresa = $2
         WHERE empresa_id = $3 OR (empresa_id IS NULL AND LOWER(TRIM(COALESCE(empresa, ''))) = $4)`,
        [canonical.id, canonicalAcronym, dup.id, dupKey]
      );
    } else {
      await client.query(
        `UPDATE equipos SET empresa = $1 WHERE LOWER(TRIM(COALESCE(empresa, ''))) = $2`,
        [canonicalAcronym, dupKey]
      );
    }

    if (hasAliasTable) {
      await client.query(
        `UPDATE catalogos_empresas_alias SET empresa_id = $1 WHERE empresa_id = $2`,
        [canonical.id, dup.id]
      );
    }

    await client.query(`DELETE FROM catalogos_empresas WHERE id = $1`, [dup.id]);
    deletedCount += 1;
  }

  return deletedCount;
}

/**
 * Fusiona empleados duplicados con el mismo nombre normalizado cuando no hay
 * conflicto de no_empleado, email, cuenta de usuario ni identidad Entra.
 */
async function cleanupDuplicateEmployees(client) {
  const empColsRes = await client.query(`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'empleados'
  `);
  const empCols = new Set(empColsRes.rows.map((r) => r.column_name));
  const hasEmpresaId = empCols.has('empresa_id');
  const hasBaseId = empCols.has('base_id');

  const entraTableRes = await client.query(`SELECT to_regclass('entra_identidades') AS tbl`);
  const hasEntraTable = Boolean(entraTableRes.rows[0]?.tbl);

  const selectFields = [
    'e.id', 'e.nombre', 'e.email', 'e.no_empleado', 'e.empresa', 'e.area', 'e.puesto', 'e.estado', 'e.identidad_provisional',
    hasEmpresaId ? 'e.empresa_id' : 'NULL::int AS empresa_id',
    hasBaseId ? 'e.base_id' : 'NULL::int AS base_id',
    '(SELECT COUNT(*)::int FROM usuarios u WHERE u.empleado_id = e.id) AS user_count',
    hasEntraTable
      ? '(SELECT COUNT(*)::int FROM entra_identidades ei WHERE ei.empleado_id = e.id) AS entra_count'
      : '0::int AS entra_count'
  ];

  const rowsRes = await client.query(`SELECT ${selectFields.join(', ')} FROM empleados e ORDER BY e.id ASC`);
  const groups = new Map();
  for (const row of rowsRes.rows) {
    if (row.identidad_provisional) continue;
    const key = normalizeKey(row.nombre);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  const fkRefsRes = await client.query(`
    SELECT DISTINCT con.conrelid::regclass AS relation_name, a.attname AS column_name
    FROM pg_constraint con
    JOIN LATERAL unnest(con.conkey) WITH ORDINALITY ck(attnum, ord) ON TRUE
    JOIN LATERAL unnest(con.confkey) WITH ORDINALITY fk(attnum, ord) ON fk.ord = ck.ord
    JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = ck.attnum
    JOIN pg_attribute ra ON ra.attrelid = con.confrelid AND ra.attnum = fk.attnum
    WHERE con.contype = 'f'
      AND con.confrelid = 'empleados'::regclass
      AND ra.attname = 'id'
  `);
  const fkRefs = fkRefsRes.rows;

  let mergedCount = 0;

  for (const candidates of groups.values()) {
    if (candidates.length < 2) continue;

    const distinctNoEmp = new Set(candidates.map((c) => normalizeKey(c.no_empleado)).filter(Boolean));
    const distinctEmail = new Set(candidates.map((c) => String(c.email || '').trim().toLowerCase()).filter(Boolean));
    const totalUsers = candidates.reduce((acc, c) => acc + Number(c.user_count || 0), 0);
    const totalEntra = candidates.reduce((acc, c) => acc + Number(c.entra_count || 0), 0);

    // No fusionar homónimos reales con distinto número de empleado, distinto correo o múltiples cuentas.
    if (distinctNoEmp.size > 1 || distinctEmail.size > 1 || totalUsers > 1 || totalEntra > 1) {
      continue;
    }

    const sorted = [...candidates].sort((a, b) => {
      const score = (item) =>
        (item.user_count > 0 ? 1000 : 0) +
        (item.entra_count > 0 ? 500 : 0) +
        (String(item.email || '').trim() ? 100 : 0) +
        (String(item.no_empleado || '').trim() ? 50 : 0) +
        (item.estado !== 'inactivo' ? 10 : 0);
      const diff = score(b) - score(a);
      return diff !== 0 ? diff : a.id - b.id;
    });

    const master = sorted[0];
    const duplicates = sorted.slice(1);

    const pickFirst = (field) => {
      const masterVal = master[field];
      if (masterVal !== null && masterVal !== undefined && String(masterVal).trim() !== '') return masterVal;
      for (const dup of duplicates) {
        const val = dup[field];
        if (val !== null && val !== undefined && String(val).trim() !== '') return val;
      }
      return null;
    };

    const nextEmail = pickFirst('email');
    const nextNoEmp = pickFirst('no_empleado');
    const nextEmpresa = pickFirst('empresa');
    const nextEmpresaId = pickFirst('empresa_id');
    const nextArea = pickFirst('area');
    const nextPuesto = pickFirst('puesto');
    const nextBaseId = pickFirst('base_id');
    const nextEstado = candidates.some((c) => c.estado === 'activo') ? 'activo' : master.estado;

    const updateCols = [
      'email = $1',
      'no_empleado = $2',
      'empresa = $3',
      'area = $4',
      'puesto = $5',
      'estado = $6',
      'updated_at = CURRENT_TIMESTAMP'
    ];
    const updateParams = [nextEmail, nextNoEmp, nextEmpresa, nextArea, nextPuesto, nextEstado];
    if (hasEmpresaId) {
      updateParams.push(nextEmpresaId);
      updateCols.push(`empresa_id = $${updateParams.length}`);
    }
    if (hasBaseId) {
      updateParams.push(nextBaseId);
      updateCols.push(`base_id = $${updateParams.length}`);
    }
    updateParams.push(master.id);
    await client.query(
      `UPDATE empleados SET ${updateCols.join(', ')} WHERE id = $${updateParams.length}`,
      updateParams
    );

    for (const dup of duplicates) {
      for (const ref of fkRefs) {
        await client.query(
          `UPDATE ${ref.relation_name} SET "${ref.column_name}" = $1 WHERE "${ref.column_name}" = $2`,
          [master.id, dup.id]
        );
      }
      await client.query(`DELETE FROM empleados WHERE id = $1`, [dup.id]);
      mergedCount += 1;
    }

    await client.query(
      `UPDATE equipos SET personal_asignado = $1 WHERE empleado_id = $2`,
      [master.nombre, master.id]
    );
  }

  return mergedCount;
}

module.exports = {
  COMPANY_ALIAS_FALLBACKS,
  cleanupDuplicateThreeLetterCompanies,
  cleanupDuplicateEmployees
};
