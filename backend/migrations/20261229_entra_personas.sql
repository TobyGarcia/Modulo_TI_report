BEGIN;
SELECT pg_advisory_xact_lock(hashtext('inventario:entra-personas:v1'));

ALTER TABLE entra_identidades DROP CONSTRAINT IF EXISTS entra_identidades_empleado_id_key;
ALTER TABLE entra_identidades ADD COLUMN IF NOT EXISTS es_principal BOOLEAN NOT NULL DEFAULT TRUE;
CREATE INDEX IF NOT EXISTS ix_entra_identidades_empleado ON entra_identidades(empleado_id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_entra_identidad_principal ON entra_identidades(empleado_id) WHERE es_principal;

CREATE TABLE IF NOT EXISTS empleados_correos (
  id BIGSERIAL PRIMARY KEY,
  empleado_id INT NOT NULL REFERENCES empleados(id) ON DELETE CASCADE,
  email VARCHAR(255) NOT NULL,
  tipo VARCHAR(30) NOT NULL DEFAULT 'alias',
  es_principal BOOLEAN NOT NULL DEFAULT FALSE,
  origen VARCHAR(30) NOT NULL DEFAULT 'entra',
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE empleados_correos ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE UNIQUE INDEX IF NOT EXISTS ux_empleados_correos_email ON empleados_correos(lower(trim(email)));
CREATE UNIQUE INDEX IF NOT EXISTS ux_empleados_correos_principal ON empleados_correos(empleado_id) WHERE es_principal;
CREATE INDEX IF NOT EXISTS ix_empleados_correos_empleado ON empleados_correos(empleado_id);
INSERT INTO empleados_correos(empleado_id,email,tipo,es_principal,origen)
SELECT e.id,lower(trim(e.email)),'principal',TRUE,'existente' FROM empleados e
WHERE e.email IS NOT NULL AND trim(e.email) <> ''
  AND NOT EXISTS(SELECT 1 FROM empleados_correos c WHERE c.empleado_id=e.id)
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS entra_vinculos_auditoria (
  id BIGSERIAL PRIMARY KEY,
  empleado_id INT NOT NULL REFERENCES empleados(id),
  tenant_id UUID NOT NULL,
  object_id UUID NOT NULL,
  actor_usuario_id INT REFERENCES usuarios(id),
  accion VARCHAR(40) NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMIT;
