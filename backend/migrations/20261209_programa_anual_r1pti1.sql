-- Migración: Programa Anual de Mantenimiento TI (SGI R1PTI1, Versión 02)
-- Idempotente: puede ejecutarse múltiples veces sin errores.

ALTER TABLE tipos_equipo ADD COLUMN IF NOT EXISTS codigo_r1pti1 VARCHAR(10);
ALTER TABLE tipos_equipo ADD COLUMN IF NOT EXISTS seccion VARCHAR(60) DEFAULT 'INFRAESTRUCTURA';
ALTER TABLE tipos_equipo ADD COLUMN IF NOT EXISTS frecuencia VARCHAR(40);
ALTER TABLE tipos_equipo ADD COLUMN IF NOT EXISTS orden_programa INT;

UPDATE tipos_equipo
SET orden_programa = id
WHERE orden_programa IS NULL;

ALTER TABLE mantenimientos ADD COLUMN IF NOT EXISTS tarea_r1pti1 SMALLINT;

CREATE TABLE IF NOT EXISTS programa_mantenimiento_anual (
  id SERIAL PRIMARY KEY,
  anio INT NOT NULL,
  tipo_equipo_id INT NOT NULL REFERENCES tipos_equipo(id) ON DELETE CASCADE,
  mes SMALLINT NOT NULL CHECK (mes BETWEEN 1 AND 12),
  semana SMALLINT NOT NULL CHECK (semana BETWEEN 1 AND 5),
  plan_tarea VARCHAR(20),
  real_tarea_manual VARCHAR(20),
  notas TEXT,
  updated_by INT REFERENCES usuarios(id),
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (anio, tipo_equipo_id, mes, semana)
);

CREATE TABLE IF NOT EXISTS programa_mantenimiento_meta (
  anio INT PRIMARY KEY,
  notas TEXT,
  updated_by INT REFERENCES usuarios(id),
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
