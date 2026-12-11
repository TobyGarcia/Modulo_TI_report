-- Migración: separar inventario en dos tablas aisladas dentro de la misma base de datos:
--   1. public.equipos_computo      -> Laptops, MiniPC, Workstation, Desktop, Server, NAS
--   2. public.equipos_miscelaneos  -> Impresoras, Monitores, Redes, Vigilancia, Celulares, UPS, Periféricos
--
-- Mantiene public.equipos como índice maestro de IDs para conservar intactas las FKs
-- (QR, mantenimientos, asignaciones, bajas_equipos, salidas_equipos).
-- Ejecutar en Supabase: SQL Editor > New query > Run.

BEGIN;

CREATE TABLE IF NOT EXISTS public.equipos_computo (
  equipo_id INT PRIMARY KEY REFERENCES public.equipos(id) ON DELETE CASCADE,
  subtipo VARCHAR(50) NOT NULL DEFAULT 'Laptop',
  estado_id INT REFERENCES public.estados_equipo(id) DEFAULT 1,
  personal_asignado VARCHAR(150),
  empresa VARCHAR(100),
  ciudad VARCHAR(100),
  area VARCHAR(100),
  hostname VARCHAR(100),
  marca VARCHAR(100),
  modelo VARCHAR(100),
  serial VARCHAR(100),
  so VARCHAR(100),
  cpu VARCHAR(150),
  ram_capacidad VARCHAR(50),
  disco_capacidad VARCHAR(50),
  gpu_tipo VARCHAR(50),
  gpu_modelo VARCHAR(100),
  estado_fisico VARCHAR(100),
  mac_wifi VARCHAR(50),
  bitlocker_habilitado BOOLEAN DEFAULT FALSE,
  bitlocker_identificador VARCHAR(100),
  bitlocker_clave TEXT,
  uso_recomendado TEXT,
  observaciones TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.equipos_miscelaneos (
  equipo_id INT PRIMARY KEY REFERENCES public.equipos(id) ON DELETE CASCADE,
  tipo_equipo_id INT REFERENCES public.tipos_equipo(id),
  subtipo VARCHAR(80) NOT NULL DEFAULT 'Misceláneo',
  estado_id INT REFERENCES public.estados_equipo(id) DEFAULT 1,
  personal_asignado VARCHAR(150),
  empresa VARCHAR(100),
  ciudad VARCHAR(100),
  area VARCHAR(100),
  hostname VARCHAR(100),
  marca VARCHAR(100),
  modelo VARCHAR(100),
  serial VARCHAR(100),
  estado_fisico VARCHAR(100),
  mac_wifi VARCHAR(50),
  uso_recomendado TEXT,
  observaciones TEXT,
  especificaciones_extra JSONB DEFAULT '{}',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 1. Poblar equipos_computo (Laptops, MiniPC, Workstation, Desktop, Server, NAS)
INSERT INTO public.equipos_computo (
  equipo_id, subtipo, estado_id, personal_asignado, empresa, ciudad, area, hostname,
  marca, modelo, serial, so, cpu, ram_capacidad, disco_capacidad,
  gpu_tipo, gpu_modelo, estado_fisico, mac_wifi,
  bitlocker_habilitado, bitlocker_identificador, bitlocker_clave,
  uso_recomendado, observaciones, created_at, updated_at
)
SELECT
  e.id,
  CASE
    WHEN COALESCE(e.modelo, '') ~* '(proliant|server|servidor)' THEN 'Server'
    WHEN e.tipo_equipo_id = 6 OR COALESCE(e.modelo, '') ~* '(synology|nas)' THEN 'NAS / Almacenamiento'
    WHEN COALESCE(e.modelo, '') ~* '(qii-11515|optiplex\s*3020m|mini\s*pc|minipc)' THEN 'MiniPC'
    WHEN COALESCE(e.modelo, '') ~* '(precision|presicion|zbook|tuf\s*gaming)' OR COALESCE(e.uso_recomendado, '') ~* '(workstation|render)' THEN 'Workstation'
    WHEN COALESCE(e.modelo, '') ~* 'optiplex' THEN 'Desktop'
    ELSE 'Laptop'
  END AS subtipo,
  e.estado_id, e.personal_asignado, e.empresa, e.ciudad, e.area, e.hostname,
  e.marca, e.modelo, e.serial, e.so, e.cpu, e.ram_capacidad, e.disco_capacidad,
  e.gpu_tipo, e.gpu_modelo, e.estado_fisico, e.mac_wifi,
  COALESCE(e.bitlocker_habilitado, FALSE), e.bitlocker_identificador, e.bitlocker_clave,
  e.uso_recomendado, e.observaciones, e.created_at, e.updated_at
FROM public.equipos e
WHERE COALESCE(e.tipo_equipo_id, 1) IN (1, 6)
ON CONFLICT (equipo_id) DO UPDATE SET
  subtipo = EXCLUDED.subtipo,
  estado_id = EXCLUDED.estado_id,
  personal_asignado = EXCLUDED.personal_asignado,
  empresa = EXCLUDED.empresa,
  ciudad = EXCLUDED.ciudad,
  area = EXCLUDED.area,
  hostname = EXCLUDED.hostname,
  marca = EXCLUDED.marca,
  modelo = EXCLUDED.modelo,
  serial = EXCLUDED.serial,
  so = EXCLUDED.so,
  cpu = EXCLUDED.cpu,
  ram_capacidad = EXCLUDED.ram_capacidad,
  disco_capacidad = EXCLUDED.disco_capacidad,
  gpu_tipo = EXCLUDED.gpu_tipo,
  gpu_modelo = EXCLUDED.gpu_modelo,
  estado_fisico = EXCLUDED.estado_fisico,
  mac_wifi = EXCLUDED.mac_wifi,
  bitlocker_habilitado = EXCLUDED.bitlocker_habilitado,
  bitlocker_identificador = EXCLUDED.bitlocker_identificador,
  bitlocker_clave = EXCLUDED.bitlocker_clave,
  uso_recomendado = EXCLUDED.uso_recomendado,
  observaciones = EXCLUDED.observaciones,
  updated_at = CURRENT_TIMESTAMP;

-- 2. Poblar equipos_miscelaneos (el resto de categorías)
INSERT INTO public.equipos_miscelaneos (
  equipo_id, tipo_equipo_id, subtipo, estado_id, personal_asignado, empresa, ciudad, area, hostname,
  marca, modelo, serial, estado_fisico, mac_wifi, uso_recomendado, observaciones,
  especificaciones_extra, created_at, updated_at
)
SELECT
  e.id,
  e.tipo_equipo_id,
  COALESCE(te.nombre, 'Misceláneo') AS subtipo,
  e.estado_id, e.personal_asignado, e.empresa, e.ciudad, e.area, e.hostname,
  e.marca, e.modelo, e.serial, e.estado_fisico, e.mac_wifi, e.uso_recomendado, e.observaciones,
  '{}'::jsonb, e.created_at, e.updated_at
FROM public.equipos e
LEFT JOIN public.tipos_equipo te ON te.id = e.tipo_equipo_id
WHERE COALESCE(e.tipo_equipo_id, 1) NOT IN (1, 6)
ON CONFLICT (equipo_id) DO UPDATE SET
  tipo_equipo_id = EXCLUDED.tipo_equipo_id,
  subtipo = EXCLUDED.subtipo,
  estado_id = EXCLUDED.estado_id,
  personal_asignado = EXCLUDED.personal_asignado,
  empresa = EXCLUDED.empresa,
  ciudad = EXCLUDED.ciudad,
  area = EXCLUDED.area,
  hostname = EXCLUDED.hostname,
  marca = EXCLUDED.marca,
  modelo = EXCLUDED.modelo,
  serial = EXCLUDED.serial,
  estado_fisico = EXCLUDED.estado_fisico,
  mac_wifi = EXCLUDED.mac_wifi,
  uso_recomendado = EXCLUDED.uso_recomendado,
  observaciones = EXCLUDED.observaciones,
  updated_at = CURRENT_TIMESTAMP;

-- Limpieza cruzada para garantizar aislamiento estricto
DELETE FROM public.equipos_miscelaneos m
WHERE EXISTS (SELECT 1 FROM public.equipos_computo c WHERE c.equipo_id = m.equipo_id);

COMMIT;

-- Verificación posterior
SELECT
  (SELECT COUNT(*) FROM public.equipos) AS total_equipos,
  (SELECT COUNT(*) FROM public.equipos_computo) AS total_equipos_computo,
  (SELECT COUNT(*) FROM public.equipos_miscelaneos) AS total_equipos_miscelaneos;
