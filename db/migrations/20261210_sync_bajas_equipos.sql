-- Script para sincronizar equipos con estado "Baja" (estado_id = 4) en la tabla bajas_equipos
-- Ejecutar en Supabase: SQL Editor > New query > Run.

BEGIN;

-- 1. Asegurar estructura de bajas_equipos compatible con importaciones y restauración
CREATE TABLE IF NOT EXISTS public.bajas_equipos (
  id SERIAL PRIMARY KEY,
  codigo_formato VARCHAR(50) DEFAULT 'R3PTI1',
  equipo_id INT REFERENCES public.equipos(id) ON DELETE CASCADE,
  motivo VARCHAR(200) NOT NULL,
  observaciones TEXT,
  imagenes_evidencia JSONB DEFAULT '[]',
  solicitante_nombre VARCHAR(150),
  solicitante_cargo VARCHAR(100),
  firma_solicita TEXT,
  autoriza_nombre VARCHAR(150),
  autoriza_cargo VARCHAR(100),
  firma_autoriza TEXT,
  ciudad VARCHAR(150) DEFAULT 'San Francisco de Campeche, Campeche',
  fecha_baja TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  restaurado_at TIMESTAMP,
  restaurado_por VARCHAR(150),
  motivo_restauracion TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE public.bajas_equipos ADD COLUMN IF NOT EXISTS restaurado_at TIMESTAMP;
ALTER TABLE public.bajas_equipos ADD COLUMN IF NOT EXISTS restaurado_por VARCHAR(150);
ALTER TABLE public.bajas_equipos ADD COLUMN IF NOT EXISTS motivo_restauracion TEXT;
ALTER TABLE public.bajas_equipos ALTER COLUMN firma_autoriza DROP NOT NULL;

-- 2. Generar registro en bajas_equipos para todos los equipos en Baja (estado_id = 4)
--    que todavía no tengan un registro activo en bajas_equipos.
INSERT INTO public.bajas_equipos (
  codigo_formato,
  equipo_id,
  motivo,
  observaciones,
  solicitante_nombre,
  solicitante_cargo,
  autoriza_nombre,
  autoriza_cargo,
  firma_autoriza,
  ciudad,
  fecha_baja
)
SELECT
  'R3PTI1',
  e.id,
  LEFT(COALESCE(NULLIF(BTRIM(e.estado_fisico), ''), 'Baja registrada en inventario'), 200),
  COALESCE(NULLIF(BTRIM(e.observaciones), ''), 'Sincronizado desde equipos en estado Baja'),
  'Importación / Inventario',
  'Soporte Técnico TI',
  'Sistema TI',
  'Jefe de TI',
  '',
  COALESCE(NULLIF(BTRIM(e.ciudad), ''), 'YL'),
  COALESCE(e.updated_at, e.created_at, CURRENT_TIMESTAMP)
FROM public.equipos e
WHERE e.estado_id = 4
  AND NOT EXISTS (
    SELECT 1
    FROM public.bajas_equipos b
    WHERE b.equipo_id = e.id
      AND b.restaurado_at IS NULL
  );

COMMIT;

-- Verificación posterior: ambos conteos deben coincidir
SELECT
  (SELECT COUNT(*) FROM public.equipos WHERE estado_id = 4) AS equipos_en_baja,
  (SELECT COUNT(*) FROM public.bajas_equipos WHERE restaurado_at IS NULL) AS bajas_activas_en_historial;
