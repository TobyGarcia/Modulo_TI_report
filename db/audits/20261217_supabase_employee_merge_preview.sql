-- Vista previa para confirmar que los IDs de fusión de la migración
-- corresponden a los empleados actuales de Supabase. Solo lectura.
WITH merge_map(master_id, duplicate_id) AS (VALUES
  (6,160),(9,158),(10,114),(11,153),(12,151),(15,120),(17,155),(19,156),(20,149),
  (21,88),(21,133),(21,139),(21,142),(21,157),(22,121),(24,161),(25,124),(26,123),
  (27,146),(28,154),(29,159),(30,116),(32,126),(33,125),(37,148),
  (42,127),(44,118),(101,49),(50,117),(137,54),(60,128),(76,138),(130,78),
  (81,132),(82,129),(84,131),(90,98),(144,93),(105,136)
)
SELECT
  m.master_id,
  master.nombre AS nombre_maestro,
  master.email AS correo_maestro,
  m.duplicate_id,
  duplicate.nombre AS nombre_duplicado,
  duplicate.email AS correo_duplicado,
  (SELECT count(*) FROM public.equipos q WHERE q.empleado_id = m.master_id) AS equipos_maestro,
  (SELECT count(*) FROM public.equipos q WHERE q.empleado_id = m.duplicate_id) AS equipos_duplicado,
  (SELECT count(*) FROM public.usuarios u WHERE u.empleado_id = m.master_id) AS usuarios_maestro,
  (SELECT count(*) FROM public.usuarios u WHERE u.empleado_id = m.duplicate_id) AS usuarios_duplicado,
  CASE
    WHEN master.id IS NULL OR duplicate.id IS NULL THEN 'ID_NO_EXISTE'
    WHEN nullif(trim(master.email),'') IS NOT NULL
     AND nullif(trim(duplicate.email),'') IS NOT NULL
     AND lower(trim(master.email)) <> lower(trim(duplicate.email)) THEN 'CORREOS_DISTINTOS'
    ELSE 'REVISAR_NOMBRE'
  END AS validacion
FROM merge_map m
LEFT JOIN public.empleados master ON master.id = m.master_id
LEFT JOIN public.empleados duplicate ON duplicate.id = m.duplicate_id
ORDER BY m.master_id, m.duplicate_id;
