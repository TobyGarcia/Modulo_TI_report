-- Vista previa de empresas redundantes y posibles empleados duplicados.
-- Solo lectura. Ejecutar en Supabase antes de la migración 20261218.

-- 1. Diagnóstico de la fila canónica. Si no existe acrónimo en el catálogo,
-- la migración puede resolverla por el nombre oficial indicado aquí.
WITH targets(acronym, canonical_name) AS (VALUES
  ('ASP', 'ASPROMEX'),
  ('AQR', 'AQURIO TRANSPORTES ESPECIALIZADO'),
  ('MOS', 'MACCLICK OILFIELD SERVICES'),
  ('AGR', 'AGROKOOL'),
  ('ITZ', 'ITZAMNA OIL & GAS'),
  ('BAL', 'BALAM INSPECCIONES')
)
SELECT t.acronym,
       (SELECT count(*) FROM public.catalogos_empresas c
        WHERE lower(trim(c.acronimo)) = lower(t.acronym)) AS filas_con_acronimo,
       (SELECT count(*) FROM public.catalogos_empresas c
        WHERE lower(regexp_replace(trim(c.nombre), '\s+', ' ', 'g')) = lower(t.canonical_name)) AS filas_con_nombre_oficial,
       (SELECT array_agg(format('id=%s, nombre=%s, acronimo=%s', c.id, c.nombre, coalesce(c.acronimo, 'NULL')) ORDER BY c.id)
        FROM public.catalogos_empresas c
        WHERE lower(trim(c.acronimo)) = lower(t.acronym)
           OR (lower(regexp_replace(trim(c.nombre), '\s+', ' ', 'g')) = lower(t.canonical_name)
               AND NOT EXISTS (SELECT 1 FROM public.catalogos_empresas x
                               WHERE lower(trim(x.acronimo)) = lower(t.acronym)))) AS candidatos
FROM targets t
ORDER BY t.acronym;

-- 2. Filas del catálogo cuyo nombre es un acrónimo o alias conocido.
WITH aliases(alias, acronym) AS (VALUES
  ('ASP', 'ASP'), ('ASPROMEX', 'ASP'),
  ('AQR', 'AQR'), ('AQURIO TRANSPORTES ESPECIALIZADO', 'AQR'),
  ('AQURIO TRANSPORTES ESPECIALIZADOS', 'AQR'), ('AQUARIO TRANSPORTES ESPECIALIZADOS', 'AQR'),
  ('MOS', 'MOS'), ('MACCLICK OILFIELD SERVICES', 'MOS'),
  ('MCCLICK OILFIELD SERVICES', 'MOS'), ('MCCLICK OILFIELD SERVICIES', 'MOS'),
  ('AGR', 'AGR'), ('AGROKOOL', 'AGR'),
  ('ITZ', 'ITZ'), ('ITZ OIL & GAS', 'ITZ'), ('ITZAMNA', 'ITZ'), ('ITZAMNA OIL & GAS', 'ITZ'),
  ('BAL', 'BAL'), ('BLM', 'BAL'), ('BALAM INSPECCIONES', 'BAL')
), canonical AS (
  SELECT DISTINCT ON (lower(trim(acronimo))) id, nombre, acronimo
  FROM public.catalogos_empresas WHERE nullif(trim(acronimo), '') IS NOT NULL
  ORDER BY lower(trim(acronimo)), id
)
SELECT dup.id AS id_candidato_a_borrar, dup.nombre AS nombre_candidato,
       can.id AS id_a_conservar, can.nombre AS nombre_a_conservar, can.acronimo,
       (SELECT count(*) FROM public.empleados e WHERE lower(trim(e.empresa)) = lower(trim(dup.nombre))) AS empleados_con_ese_texto,
       (SELECT count(*) FROM public.equipos q WHERE lower(trim(q.empresa)) = lower(trim(dup.nombre))) AS equipos_con_ese_texto
FROM public.catalogos_empresas dup
JOIN aliases a ON lower(trim(dup.nombre)) = lower(trim(a.alias))
JOIN canonical can ON lower(trim(can.acronimo)) = lower(trim(a.acronym))
WHERE dup.id <> can.id
ORDER BY can.nombre, dup.id;

-- 3. Posibles duplicados de empleados. Un correo/cuenta oficial ancla la
-- identidad; sin ese dato, también deben coincidir compañía, base, área y puesto.
WITH people AS (
  WITH official_overrides(name_key, official_name, official_email) AS (VALUES
    ('angel rafael rodriguez gomez', 'Angel Rafael Rodríguez Gomez', 'angel.rodriguez@itzamna.mx')
  ), expected_company_aliases(alias, acronym) AS (VALUES
    ('ASP', 'ASP'), ('ASPROMEX', 'ASP'),
    ('AQR', 'AQR'), ('AQURIO TRANSPORTES ESPECIALIZADO', 'AQR'),
    ('AQURIO TRANSPORTES ESPECIALIZADOS', 'AQR'), ('AQUARIO TRANSPORTES ESPECIALIZADOS', 'AQR'),
    ('AQUARIO', 'AQR'), ('AQURIO', 'AQR'),
    ('MOS', 'MOS'), ('MACCLICK', 'MOS'), ('MACCLICK OILFIELD SERVICES', 'MOS'),
    ('MCCLICK', 'MOS'), ('MCCLICK OILFIELD SERVICES', 'MOS'), ('MCCLICK OILFIELD SERVICIES', 'MOS'),
    ('AGR', 'AGR'), ('AGROKOOL', 'AGR'),
    ('ITZ', 'ITZ'), ('ITZ OIL & GAS', 'ITZ'), ('ITZAMNA', 'ITZ'), ('ITZAMNA OIL & GAS', 'ITZ'),
    ('BAL', 'BAL'), ('BLM', 'BAL'), ('BALAM INSPECCIONES', 'BAL')
  ), canonical AS (
    SELECT DISTINCT ON (lower(trim(acronimo))) lower(trim(acronimo)) AS acronym_key,
           lower(regexp_replace(trim(nombre), '\s+', ' ', 'g')) AS company_key
    FROM public.catalogos_empresas
    WHERE nullif(trim(acronimo), '') IS NOT NULL
    ORDER BY lower(trim(acronimo)), id
  ), company_map AS (
    SELECT lower(regexp_replace(trim(a.alias), '\s+', ' ', 'g')) AS alias_key, c.company_key
    FROM expected_company_aliases a JOIN canonical c ON c.acronym_key = lower(trim(a.acronym))
  )
  SELECT e.id, e.nombre, e.email, e.no_empleado, e.empresa, e.base_id, e.area, e.puesto,
         COALESCE(o.official_name, e.nombre) AS preferred_name,
         o.official_email,
         COALESCE(cm.company_key, lower(regexp_replace(trim(e.empresa), '\s+', ' ', 'g'))) AS company_key,
         lower(regexp_replace(translate(lower(trim(e.nombre)), 'áéíóúüñ', 'aeiouun'), '[^a-z0-9]+', ' ', 'g')) AS name_key,
         (SELECT count(*) FROM public.usuarios u WHERE u.empleado_id = e.id) AS account_count,
         EXISTS (SELECT 1 FROM public.usuarios u WHERE u.empleado_id = e.id) AS has_account,
         COALESCE(nullif(lower(trim(e.email)), ''), lower(trim(o.official_email))) AS email_key
  FROM public.empleados e
  LEFT JOIN company_map cm ON cm.alias_key = lower(regexp_replace(trim(e.empresa), '\s+', ' ', 'g'))
  LEFT JOIN official_overrides o
    ON o.name_key = lower(regexp_replace(translate(lower(trim(e.nombre)), 'áéíóúüñ', 'aeiouun'), '[^a-z0-9]+', ' ', 'g'))
), groups AS (
  SELECT name_key, count(*) AS filas,
         count(DISTINCT email_key) AS correos_distintos,
         count(email_key) AS correos_conocidos,
         count(DISTINCT lower(nullif(trim(no_empleado), ''))) AS numeros_empleado_distintos,
         count(DISTINCT company_key) FILTER (WHERE nullif(trim(company_key), '') IS NOT NULL) AS empresas_distintas,
         count(DISTINCT base_id) FILTER (WHERE base_id IS NOT NULL) AS bases_distintas,
         count(DISTINCT lower(trim(area))) FILTER (WHERE nullif(trim(area), '') IS NOT NULL) AS areas_distintas,
         count(DISTINCT lower(trim(puesto))) FILTER (WHERE nullif(trim(puesto), '') IS NOT NULL) AS puestos_distintos,
         sum(account_count) AS cuentas_vinculadas
  FROM people WHERE name_key <> ''
  GROUP BY name_key HAVING count(*) > 1
)
SELECT g.name_key, g.filas, g.correos_distintos, g.numeros_empleado_distintos, g.empresas_distintas,
       g.bases_distintas, g.areas_distintas, g.puestos_distintos, g.cuentas_vinculadas,
       CASE WHEN g.correos_distintos <= 1 AND g.numeros_empleado_distintos <= 1 AND g.cuentas_vinculadas <= 1
                  AND (g.correos_conocidos > 0 OR (g.empresas_distintas <= 1 AND g.bases_distintas <= 1
                       AND g.areas_distintas <= 1 AND g.puestos_distintos <= 1))
            THEN 'FUSIONABLE: se conserva primero el ID con cuenta/correo oficial'
            ELSE 'REVISIÓN MANUAL: hay datos incompatibles'
       END AS resultado,
       jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.preferred_name,
         'email', COALESCE(p.email, p.official_email),
         'no_empleado', p.no_empleado, 'empresa', p.empresa, 'base_id', p.base_id,
         'area', p.area, 'puesto', p.puesto, 'cuentas', p.account_count,
         'equipos', (SELECT count(*) FROM public.equipos q WHERE q.empleado_id = p.id))
         ORDER BY p.has_account DESC, (p.email_key IS NOT NULL) DESC, p.id) AS empleados
FROM groups g JOIN people p USING (name_key)
GROUP BY g.name_key, g.filas, g.correos_distintos, g.correos_conocidos, g.numeros_empleado_distintos, g.empresas_distintas,
         g.bases_distintas, g.areas_distintas, g.puestos_distintos, g.cuentas_vinculadas
ORDER BY g.name_key;
