-- Auditoría previa de empresas, empleados y referencias.
-- Solo SELECT; ejecutar contra una restauración aislada del dump y guardar resultados.

-- 1. Catálogo y posibles colisiones por nombre/acrónimo (normalización básica).
SELECT id, nombre, acronimo,
       lower(regexp_replace(trim(nombre), '\s+', ' ', 'g')) AS nombre_normalizado,
       lower(trim(acronimo)) AS acronimo_normalizado
FROM catalogos_empresas
ORDER BY lower(trim(nombre)), id;

SELECT lower(regexp_replace(trim(nombre), '\s+', ' ', 'g')) AS nombre_normalizado,
       array_agg(id ORDER BY id) AS ids,
       array_agg(nombre ORDER BY id) AS variantes,
       count(*) AS filas
FROM catalogos_empresas
GROUP BY 1 HAVING count(*) > 1
ORDER BY 1;

SELECT lower(trim(acronimo)) AS acronimo_normalizado,
       array_agg(id ORDER BY id) AS ids,
       array_agg(nombre ORDER BY id) AS nombres,
       count(*) AS filas
FROM catalogos_empresas
WHERE nullif(trim(acronimo), '') IS NOT NULL
GROUP BY 1 HAVING count(*) > 1
ORDER BY 1;

-- 2. Valores de empresa observados. Agrupa representaciones textuales sin decidir
-- que dos valores distintos sean necesariamente la misma compañía.
SELECT origen, valor, lower(regexp_replace(trim(valor), '\s+', ' ', 'g')) AS valor_normalizado, count(*) AS filas
FROM (
  SELECT 'empleados'::text AS origen, empresa AS valor FROM empleados
  UNION ALL
  SELECT 'equipos'::text AS origen, empresa AS valor FROM equipos
) x
WHERE nullif(trim(valor), '') IS NOT NULL
GROUP BY origen, valor
ORDER BY lower(trim(valor)), origen, valor;

-- 3. Posibles duplicados de empleados por nombre/email. Son candidatos para
-- revisión humana; estas consultas no autorizan fusiones.
SELECT lower(regexp_replace(trim(nombre), '\s+', ' ', 'g')) AS nombre_normalizado,
       array_agg(id ORDER BY id) AS ids,
       array_agg(nombre ORDER BY id) AS nombres,
       array_agg(coalesce(email, '') ORDER BY id) AS correos,
       array_agg(coalesce(no_empleado, '') ORDER BY id) AS numeros_empleado,
       count(*) AS filas
FROM empleados
GROUP BY 1 HAVING count(*) > 1
ORDER BY 1;

SELECT lower(trim(email)) AS email_normalizado,
       array_agg(id ORDER BY id) AS ids,
       array_agg(nombre ORDER BY id) AS nombres,
       count(*) AS filas
FROM empleados
WHERE nullif(trim(email), '') IS NOT NULL
GROUP BY 1 HAVING count(*) > 1
ORDER BY 1;

-- 4. Estado general descrito por la guía.
SELECT count(*) AS empleados,
       count(*) FILTER (WHERE nullif(trim(email), '') IS NOT NULL) AS con_correo,
       count(*) FILTER (WHERE nullif(trim(email), '') IS NULL) AS sin_correo,
       count(*) FILTER (WHERE base_id IS NULL) AS sin_base
FROM empleados;

SELECT count(*) AS equipos,
       count(*) FILTER (WHERE empleado_id IS NOT NULL) AS asignados,
       count(*) FILTER (WHERE empleado_id IS NULL) AS sin_empleado
FROM equipos;

-- 5. Referencias existentes a empleados. El catálogo incluye tablas comunes del
-- proyecto y descubre además cualquier FK entrante a empleados(id).
SELECT n.nspname AS esquema,
       c.relname AS tabla,
       a.attname AS columna,
       count(*) FILTER (WHERE a.attname IS NOT NULL) AS fk_definida
FROM pg_constraint con
JOIN pg_class c ON c.oid = con.conrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN unnest(con.conkey) WITH ORDINALITY AS ck(attnum, ord) ON true
JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = ck.attnum
WHERE con.contype = 'f'
  AND con.confrelid = 'empleados'::regclass
GROUP BY n.nspname, c.relname, a.attname
ORDER BY n.nspname, c.relname, a.attname;

-- Para cada FK encontrada arriba, medir cuántas referencias apuntan a cada ID
-- candidato antes de preparar cualquier fusión. Requiere generar SELECTs con
-- los nombres obtenidos; se deja manual para que el informe no suponga esquema.

-- 6. Usuarios y relaciones sospechosas que necesitan decisión explícita.
SELECT e.id, e.nombre, e.email, e.no_empleado, e.estado, e.base_id,
       count(DISTINCT u.id) AS usuarios_vinculados,
       count(DISTINCT eq.id) AS equipos_vinculados
FROM empleados e
LEFT JOIN usuarios u ON u.empleado_id = e.id
LEFT JOIN equipos eq ON eq.empleado_id = e.id
GROUP BY e.id, e.nombre, e.email, e.no_empleado, e.estado, e.base_id
ORDER BY e.id;

SELECT id, nombre FROM catalogos_bases ORDER BY id;
