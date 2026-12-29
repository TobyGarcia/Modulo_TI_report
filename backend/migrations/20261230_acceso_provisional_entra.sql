BEGIN;
ALTER TABLE empleados ADD COLUMN IF NOT EXISTS identidad_provisional BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS ix_empleados_identidad_provisional ON empleados(id) WHERE identidad_provisional;
COMMIT;
