-- Normaliza el catálogo de empresas y fusiona empleados duplicados seguros.
-- Primero ejecutar db/audits/20261218_normalizacion_preview.sql en Supabase.
-- Los IDs se resuelven por acrónimo oficial o, si falta, por nombre oficial;
-- nunca se usan IDs del respaldo local.
-- Toda la operación es transaccional: cualquier conflicto no previsto revierte todo.
-- IMPORTANTE: en Supabase ejecutar el archivo completo desde BEGIN hasta COMMIT
-- en una sola ejecución. No ejecutar una selección o sección aislada: usa tablas temporales.

BEGIN;

LOCK TABLE public.catalogos_empresas, public.empleados, public.equipos, public.usuarios IN SHARE ROW EXCLUSIVE MODE;

CREATE TEMP TABLE expected_company_aliases (
  alias_key TEXT PRIMARY KEY,
  alias TEXT NOT NULL,
  acronym TEXT NOT NULL
) ON COMMIT DROP;

INSERT INTO expected_company_aliases (alias_key, alias, acronym) VALUES
  ('asp', 'ASP', 'ASP'), ('aspromex', 'ASPROMEX', 'ASP'),
  ('aqr', 'AQR', 'AQR'), ('aqurio transportes especializado', 'AQURIO TRANSPORTES ESPECIALIZADO', 'AQR'),
  ('aqurio transportes especializados', 'AQURIO TRANSPORTES ESPECIALIZADOS', 'AQR'),
  ('aquario transportes especializados', 'AQUARIO TRANSPORTES ESPECIALIZADOS', 'AQR'),
  ('aquario', 'AQUARIO', 'AQR'), ('aqurio', 'AQURIO', 'AQR'),
  ('mos', 'MOS', 'MOS'), ('macclick', 'MACCLICK', 'MOS'),
  ('macclick oilfield services', 'MACCLICK OILFIELD SERVICES', 'MOS'),
  ('mcclick', 'MCCLICK', 'MOS'), ('mcclick oilfield services', 'MCCLICK OILFIELD SERVICES', 'MOS'),
  ('mcclick oilfield servicies', 'MCCLICK OILFIELD SERVICIES', 'MOS'),
  ('agr', 'AGR', 'AGR'), ('agrokool', 'AGROKOOL', 'AGR'),
  ('itz', 'ITZ', 'ITZ'), ('itz oil & gas', 'ITZ OIL & GAS', 'ITZ'),
  ('itzamna', 'ITZAMNA', 'ITZ'), ('itzamna oil & gas', 'ITZAMNA OIL & GAS', 'ITZ'),
  ('bal', 'BAL', 'BAL'), ('blm', 'BLM', 'BAL'), ('balam inspecciones', 'BALAM INSPECCIONES', 'BAL');

-- Nombre completo preferido cuando el catálogo oficial todavía no tiene el
-- acrónimo cargado. Los alias abreviados no se usan para elegir la fila canónica.
CREATE TEMP TABLE expected_company_targets (
  acronym_key TEXT PRIMARY KEY,
  acronym TEXT NOT NULL,
  canonical_name_keys TEXT[] NOT NULL
) ON COMMIT DROP;

INSERT INTO expected_company_targets (acronym_key, acronym, canonical_name_keys) VALUES
  ('asp', 'ASP', ARRAY['aspromex']),
  ('aqr', 'AQR', ARRAY['aqurio transportes especializado']),
  ('mos', 'MOS', ARRAY['macclick oilfield services']),
  ('agr', 'AGR', ARRAY['agrokool']),
  ('itz', 'ITZ', ARRAY['itzamna oil & gas']),
  ('bal', 'BAL', ARRAY['balam inspecciones']);

CREATE TEMP TABLE canonical_companies ON COMMIT DROP AS
SELECT t.acronym_key,
       coalesce(by_acronym.id, by_name.id) AS company_id,
       coalesce(by_acronym.nombre, by_name.nombre) AS company_name,
       t.acronym AS company_acronym,
       CASE WHEN coalesce(by_acronym.match_count, 0) > 0 THEN by_acronym.match_count
            ELSE coalesce(by_name.match_count, 0) END AS match_count
FROM expected_company_targets t
LEFT JOIN LATERAL (
  SELECT count(*)::INT AS match_count, min(id) AS id, min(nombre) AS nombre
  FROM public.catalogos_empresas
  WHERE lower(trim(acronimo)) = t.acronym_key
) by_acronym ON TRUE
LEFT JOIN LATERAL (
  SELECT count(*)::INT AS match_count, min(id) AS id, min(nombre) AS nombre
  FROM public.catalogos_empresas
  WHERE lower(regexp_replace(trim(nombre), '\s+', ' ', 'g')) = ANY(t.canonical_name_keys)
    AND coalesce(by_acronym.match_count, 0) = 0
) by_name ON TRUE;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM canonical_companies WHERE match_count <> 1 OR company_id IS NULL
  ) THEN
    RAISE EXCEPTION 'No se pudo identificar una única empresa canónica por acrónimo o nombre oficial (ASPROMEX, AQURIO TRANSPORTES ESPECIALIZADO, MACCLICK OILFIELD SERVICES, AGROKOOL, ITZAMNA OIL & GAS, BALAM INSPECCIONES); no se aplicó ningún cambio';
  END IF;
END $$;

CREATE TEMP TABLE company_alias_map ON COMMIT DROP AS
SELECT a.alias_key, a.alias, c.company_id, c.company_name, c.company_acronym
FROM expected_company_aliases a
JOIN canonical_companies c ON c.acronym_key = lower(trim(a.acronym));

-- Alias de catálogo usado por la aplicación para validar acrónimos y nombres.
CREATE TABLE IF NOT EXISTS public.catalogos_empresas_alias (
  alias_key TEXT PRIMARY KEY,
  alias TEXT NOT NULL,
  empresa_id INT NOT NULL REFERENCES public.catalogos_empresas(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO public.catalogos_empresas_alias (alias_key, alias, empresa_id)
SELECT alias_key, alias, company_id FROM company_alias_map
ON CONFLICT (alias_key) DO UPDATE
SET alias = EXCLUDED.alias, empresa_id = EXCLUDED.empresa_id;

CREATE TEMP TABLE company_merge_map ON COMMIT DROP AS
SELECT DISTINCT dup.id AS duplicate_id, c.company_id AS master_id,
       dup.nombre AS duplicate_name, c.company_name, c.company_acronym
FROM public.catalogos_empresas dup
JOIN company_alias_map c ON lower(regexp_replace(trim(dup.nombre), '\s+', ' ', 'g')) = c.alias_key
WHERE dup.id <> c.company_id;

CREATE TABLE IF NOT EXISTS public.catalogos_empresas_fusiones_log (
  duplicate_id INT PRIMARY KEY,
  master_id INT NOT NULL REFERENCES public.catalogos_empresas(id) ON DELETE RESTRICT,
  duplicate_name TEXT NOT NULL,
  master_name TEXT NOT NULL,
  merged_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO public.catalogos_empresas_fusiones_log (duplicate_id, master_id, duplicate_name, master_name)
SELECT duplicate_id, master_id, duplicate_name, company_name FROM company_merge_map
ON CONFLICT (duplicate_id) DO NOTHING;

-- Normaliza los valores textuales antes de eliminar las filas redundantes.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='empleados' AND column_name='empresa_id') THEN
    UPDATE public.empleados e
    SET empresa = a.company_name, empresa_id = a.company_id
    FROM company_alias_map a
    WHERE lower(regexp_replace(trim(e.empresa), '\s+', ' ', 'g')) = a.alias_key;
    UPDATE public.empleados e
    SET empresa = c.company_name, empresa_id = c.company_id
    FROM company_merge_map m JOIN canonical_companies c ON c.company_id = m.master_id
    WHERE e.empresa_id = m.duplicate_id;
  ELSE
    UPDATE public.empleados e SET empresa = a.company_name
    FROM company_alias_map a
    WHERE lower(regexp_replace(trim(e.empresa), '\s+', ' ', 'g')) = a.alias_key;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='equipos' AND column_name='empresa_id') THEN
    UPDATE public.equipos q
    SET empresa = a.company_acronym, empresa_id = a.company_id
    FROM company_alias_map a
    WHERE lower(regexp_replace(trim(q.empresa), '\s+', ' ', 'g')) = a.alias_key;
    UPDATE public.equipos q
    SET empresa = c.company_acronym, empresa_id = c.company_id
    FROM company_merge_map m JOIN canonical_companies c ON c.company_id = m.master_id
    WHERE q.empresa_id = m.duplicate_id;
  ELSE
    UPDATE public.equipos q SET empresa = a.company_acronym
    FROM company_alias_map a
    WHERE lower(regexp_replace(trim(q.empresa), '\s+', ' ', 'g')) = a.alias_key;
  END IF;
END $$;

-- Reasigna cualquier FK que apunte a una fila duplicada del catálogo.
DO $$
DECLARE ref RECORD; m RECORD;
BEGIN
  FOR ref IN
    SELECT DISTINCT con.conrelid::regclass AS relation_name, a.attname AS column_name
    FROM pg_constraint con
    JOIN LATERAL unnest(con.conkey) WITH ORDINALITY ck(attnum, ord) ON TRUE
    JOIN LATERAL unnest(con.confkey) WITH ORDINALITY fk(attnum, ord) ON fk.ord = ck.ord
    JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = ck.attnum
    JOIN pg_attribute ra ON ra.attrelid = con.confrelid AND ra.attnum = fk.attnum
    WHERE con.contype = 'f'
      AND con.confrelid = 'public.catalogos_empresas'::regclass
      AND ra.attname = 'id'
  LOOP
    FOR m IN SELECT master_id, duplicate_id FROM company_merge_map LOOP
      EXECUTE format('UPDATE %s SET %I = $1 WHERE %I = $2', ref.relation_name, ref.column_name, ref.column_name)
      USING m.master_id, m.duplicate_id;
    END LOOP;
  END LOOP;
END $$;

DELETE FROM public.catalogos_empresas c USING company_merge_map m WHERE c.id = m.duplicate_id;

-- Fija el acrónimo oficial si se resolvió por nombre completo.
UPDATE public.catalogos_empresas ce
SET acronimo = c.company_acronym
FROM canonical_companies c
WHERE ce.id = c.company_id
  AND ce.acronimo IS DISTINCT FROM c.company_acronym;

-- Prepara grupos de empleados con el mismo nombre sin acentos/puntuación.
-- Un correo oficial es el dato de identidad prioritario: cuando existe, la
-- empresa/área del duplicado no desplaza los datos del registro con correo.
-- Sin correo oficial solo fusiona si los demás atributos son compatibles.
CREATE TEMP TABLE official_employee_overrides (
  name_key TEXT PRIMARY KEY,
  official_name TEXT NOT NULL,
  official_email TEXT NOT NULL
) ON COMMIT DROP;

-- El padrón oficial adjunto confirma este usuario; ambas filas de Supabase
-- carecen de correo, por eso se incorpora aquí como identidad aprobada.
INSERT INTO official_employee_overrides (name_key, official_name, official_email) VALUES
  ('angel rafael rodriguez gomez', 'Angel Rafael Rodríguez Gomez', 'angel.rodriguez@itzamna.mx');

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM official_employee_overrides o
    JOIN public.empleados e ON lower(trim(e.email)) = lower(trim(o.official_email))
    WHERE lower(regexp_replace(translate(lower(trim(e.nombre)), 'áéíóúüñ', 'aeiouun'), '[^a-z0-9]+', ' ', 'g')) <> o.name_key
  ) OR EXISTS (
    SELECT 1
    FROM official_employee_overrides o
    JOIN public.usuarios u ON lower(trim(u.email)) = lower(trim(o.official_email))
    LEFT JOIN public.empleados e ON e.id = u.empleado_id
    WHERE e.id IS NULL
       OR lower(regexp_replace(translate(lower(trim(e.nombre)), 'áéíóúüñ', 'aeiouun'), '[^a-z0-9]+', ' ', 'g')) <> o.name_key
  ) THEN
    RAISE EXCEPTION 'El correo oficial de Angel Rafael ya pertenece a otra identidad; revise antes de fusionar. No se aplicaron cambios';
  END IF;
END $$;

CREATE TEMP TABLE employee_source ON COMMIT DROP AS
SELECT e.id, e.nombre, e.email, e.no_empleado, e.empresa, e.base_id, e.area, e.puesto, e.estado,
       COALESCE(o.official_name, e.nombre) AS preferred_name,
       lower(regexp_replace(translate(lower(trim(e.nombre)), 'áéíóúüñ', 'aeiouun'), '[^a-z0-9]+', ' ', 'g')) AS name_key,
       COALESCE(nullif(lower(trim(e.email)), ''), lower(trim(o.official_email))) AS email_key,
       (SELECT count(*) FROM public.usuarios u WHERE u.empleado_id = e.id) AS account_count,
       EXISTS (SELECT 1 FROM public.usuarios u WHERE u.empleado_id = e.id) AS has_account
FROM public.empleados e
LEFT JOIN official_employee_overrides o
  ON o.name_key = lower(regexp_replace(translate(lower(trim(e.nombre)), 'áéíóúüñ', 'aeiouun'), '[^a-z0-9]+', ' ', 'g'));

CREATE TEMP TABLE safe_employee_groups ON COMMIT DROP AS
SELECT name_key
FROM employee_source
WHERE name_key <> ''
GROUP BY name_key
HAVING count(*) > 1
   AND count(DISTINCT email_key) <= 1
   AND count(DISTINCT lower(nullif(trim(no_empleado), ''))) <= 1
   AND sum(account_count) <= 1
   AND (
     count(email_key) > 0
     OR (
       count(DISTINCT lower(nullif(trim(empresa), ''))) <= 1
       AND count(DISTINCT base_id) FILTER (WHERE base_id IS NOT NULL) <= 1
       AND count(DISTINCT lower(nullif(trim(area), ''))) <= 1
       AND count(DISTINCT lower(nullif(trim(puesto), ''))) <= 1
     )
   );

CREATE TEMP TABLE employee_merge_map (
  master_id INT NOT NULL,
  duplicate_id INT PRIMARY KEY,
  canonical_name TEXT NOT NULL,
  CHECK (master_id <> duplicate_id)
) ON COMMIT DROP;

WITH ranked AS (
  SELECT s.*, row_number() OVER (
    PARTITION BY s.name_key
    ORDER BY s.has_account DESC, (s.email_key IS NOT NULL) DESC, s.id ASC
  ) AS rn,
  first_value(s.id) OVER (
    PARTITION BY s.name_key
    ORDER BY s.has_account DESC, (s.email_key IS NOT NULL) DESC, s.id ASC
  ) AS master_id,
  first_value(s.preferred_name) OVER (
    PARTITION BY s.name_key
    ORDER BY s.has_account DESC, (s.email_key IS NOT NULL) DESC, s.id ASC
  ) AS canonical_name
  FROM employee_source s JOIN safe_employee_groups g USING (name_key)
)
INSERT INTO employee_merge_map (master_id, duplicate_id, canonical_name)
SELECT master_id, id, canonical_name FROM ranked WHERE rn > 1;

-- Registra las fusiones y conserva los datos faltantes del duplicado.
CREATE TABLE IF NOT EXISTS public.empleados_fusiones_log (
  duplicate_id INT PRIMARY KEY,
  master_id INT NOT NULL REFERENCES public.empleados(id) ON DELETE RESTRICT,
  duplicate_name TEXT NOT NULL,
  duplicate_email TEXT,
  merged_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO public.empleados_fusiones_log (duplicate_id, master_id, duplicate_name, duplicate_email)
SELECT d.id, m.master_id, d.nombre, d.email
FROM employee_merge_map m JOIN public.empleados d ON d.id = m.duplicate_id
ON CONFLICT (duplicate_id) DO NOTHING;

CREATE TEMP TABLE employee_merge_master_data ON COMMIT DROP AS
SELECT master.id AS master_id,
       max(m.canonical_name) AS canonical_name,
       COALESCE(NULLIF(trim(master.email), ''), max(NULLIF(trim(dup.email), '')), max(o.official_email)) AS email,
       COALESCE(NULLIF(trim(master.no_empleado), ''), max(NULLIF(trim(dup.no_empleado), ''))) AS no_empleado,
       COALESCE(NULLIF(trim(master.empresa), ''), max(NULLIF(trim(dup.empresa), ''))) AS empresa,
       COALESCE(NULLIF(trim(master.area), ''), max(NULLIF(trim(dup.area), ''))) AS area,
       COALESCE(NULLIF(trim(master.puesto), ''), max(NULLIF(trim(dup.puesto), ''))) AS puesto,
       COALESCE(master.base_id, max(dup.base_id)) AS base_id,
       (master.estado = 'activo' OR bool_or(dup.estado = 'activo')) AS is_active
FROM employee_merge_map m
JOIN public.empleados master ON master.id = m.master_id
JOIN public.empleados dup ON dup.id = m.duplicate_id
JOIN employee_source source ON source.id = master.id
LEFT JOIN official_employee_overrides o ON o.name_key = source.name_key
GROUP BY master.id, master.nombre, master.email, master.no_empleado, master.empresa,
         master.area, master.puesto, master.base_id, master.estado, o.official_email;

-- Evita choques con posibles restricciones únicas de correo o número laboral
-- mientras se transfiere el valor al registro que se conservará.
UPDATE public.empleados dup
SET email = NULL, no_empleado = NULL
FROM employee_merge_map m
WHERE dup.id = m.duplicate_id;

UPDATE public.empleados master
SET nombre = d.canonical_name,
    email = d.email,
    no_empleado = d.no_empleado,
    empresa = d.empresa,
    area = d.area,
    puesto = d.puesto,
    base_id = d.base_id,
    estado = CASE WHEN d.is_active THEN 'activo' ELSE master.estado END,
    updated_at = CURRENT_TIMESTAMP
FROM employee_merge_master_data d
WHERE master.id = d.master_id;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='empleados' AND column_name='empresa_id') THEN
    EXECUTE $sql$
      UPDATE public.empleados master
      SET empresa_id = COALESCE(master.empresa_id, d.empresa_id)
      FROM (
        SELECT m.master_id, max(dup.empresa_id) AS empresa_id
        FROM employee_merge_map m JOIN public.empleados dup ON dup.id = m.duplicate_id
        GROUP BY m.master_id
      ) d
      WHERE master.id = d.master_id
    $sql$;
  END IF;
END $$;

-- Reasigna también relaciones sin nombre conocido (equipos, usuarios y demás FK).
UPDATE public.usuarios u SET empleado_id = m.master_id
FROM employee_merge_map m WHERE u.empleado_id = m.duplicate_id;

DO $$
DECLARE ref RECORD; m RECORD;
BEGIN
  FOR ref IN
    SELECT DISTINCT con.conrelid::regclass AS relation_name, a.attname AS column_name
    FROM pg_constraint con
    JOIN LATERAL unnest(con.conkey) WITH ORDINALITY ck(attnum, ord) ON TRUE
    JOIN LATERAL unnest(con.confkey) WITH ORDINALITY fk(attnum, ord) ON fk.ord = ck.ord
    JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = ck.attnum
    JOIN pg_attribute ra ON ra.attrelid = con.confrelid AND ra.attnum = fk.attnum
    WHERE con.contype = 'f'
      AND con.confrelid = 'public.empleados'::regclass
      AND ra.attname = 'id'
  LOOP
    FOR m IN SELECT master_id, duplicate_id FROM employee_merge_map LOOP
      EXECUTE format('UPDATE %s SET %I = $1 WHERE %I = $2', ref.relation_name, ref.column_name, ref.column_name)
      USING m.master_id, m.duplicate_id;
    END LOOP;
  END LOOP;
END $$;

UPDATE public.equipos q SET personal_asignado = e.nombre
FROM public.empleados e
WHERE q.empleado_id = e.id
  AND q.personal_asignado IS DISTINCT FROM e.nombre;

DELETE FROM public.empleados e USING employee_merge_map m WHERE e.id = m.duplicate_id;

UPDATE public.usuarios u SET nombre = e.nombre, email = e.email
FROM public.empleados e
WHERE u.empleado_id = e.id
  AND (u.nombre IS DISTINCT FROM e.nombre OR u.email IS DISTINCT FROM e.email);

-- Resultado de la ejecución: cuentas fusionadas y filas dudosas que quedaron
-- para revisión manual; el SQL solo elimina los grupos clasificados seguros.
SELECT 'empresas fusionadas' AS resultado, count(*) AS filas FROM company_merge_map
UNION ALL
SELECT 'empleados fusionados', count(*) FROM employee_merge_map
UNION ALL
SELECT 'grupos empleados seguros', count(*) FROM safe_employee_groups;

COMMIT;
