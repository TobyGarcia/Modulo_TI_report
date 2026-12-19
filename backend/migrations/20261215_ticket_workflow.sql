BEGIN;
SELECT pg_advisory_xact_lock(hashtext('inventario:ticket-workflow:v2'));
CREATE TABLE IF NOT EXISTS entra_identidades (
  tenant_id UUID NOT NULL, object_id UUID NOT NULL,
  empleado_id INT NOT NULL UNIQUE REFERENCES empleados(id) ON DELETE RESTRICT,
  PRIMARY KEY (tenant_id, object_id)
);
CREATE TABLE IF NOT EXISTS entra_oauth_flows (
  state_hash TEXT PRIMARY KEY, browser_hash TEXT NOT NULL, nonce TEXT NOT NULL,
  verifier TEXT NOT NULL, return_to TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ
);
CREATE SEQUENCE IF NOT EXISTS ticket_workflow_folio_seq;
CREATE SEQUENCE IF NOT EXISTS ticket_workflow_folio_itz_seq;
CREATE SEQUENCE IF NOT EXISTS ticket_workflow_folio_mcc_seq;
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS workflow_version INT NOT NULL DEFAULT 1;
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS titulo VARCHAR(180);
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS motivo_grupo VARCHAR(120);
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS motivo_opcion VARCHAR(180);
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS motivo_otro TEXT;
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS observaciones_solicitante TEXT;
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS empresa_documento VARCHAR(30);
ALTER TABLE tickets_mantenimiento ALTER COLUMN categoria_falla TYPE VARCHAR(240);
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS creador_id INT REFERENCES usuarios(id) ON DELETE RESTRICT;
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS creador_snapshot JSONB;
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS beneficiario_snapshot JSONB;
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS equipo_qr TEXT;
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS equipo_vinculado_por INT REFERENCES usuarios(id) ON DELETE RESTRICT;
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS equipo_vinculado_at TIMESTAMPTZ;
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS equipo_justificacion TEXT;
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS sin_equipo_motivo TEXT;
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS observaciones_tecnico TEXT;
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS cierre_snapshot JSONB;
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS documento_estado TEXT;
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS documento_error TEXT;
CREATE INDEX IF NOT EXISTS idx_ticket_creator ON tickets_mantenimiento(creador_id, id DESC);
CREATE TABLE IF NOT EXISTS ticket_eventos (
  id BIGSERIAL PRIMARY KEY, ticket_id INT NOT NULL REFERENCES tickets_mantenimiento(id) ON DELETE RESTRICT,
  actor_id INT REFERENCES usuarios(id) ON DELETE RESTRICT, actor_nombre TEXT NOT NULL,
  tipo TEXT NOT NULL, datos JSONB NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ticket_events ON ticket_eventos(ticket_id,id);
CREATE TABLE IF NOT EXISTS ticket_solicitudes (
  actor_id INT NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  clave UUID NOT NULL, huella TEXT NOT NULL, ticket_id INT REFERENCES tickets_mantenimiento(id) ON DELETE RESTRICT,
  PRIMARY KEY(actor_id,clave)
);
CREATE OR REPLACE FUNCTION protect_ticket_closure_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.cierre_snapshot IS NOT NULL AND
    (NEW.cierre_snapshot IS DISTINCT FROM OLD.cierre_snapshot OR
     NEW.estado IS DISTINCT FROM OLD.estado OR NEW.equipo_id IS DISTINCT FROM OLD.equipo_id OR
     NEW.empleado_id IS DISTINCT FROM OLD.empleado_id OR NEW.creador_id IS DISTINCT FROM OLD.creador_id OR
     NEW.tecnico_id IS DISTINCT FROM OLD.tecnico_id OR
      NEW.titulo IS DISTINCT FROM OLD.titulo OR NEW.motivo_grupo IS DISTINCT FROM OLD.motivo_grupo OR
      NEW.motivo_opcion IS DISTINCT FROM OLD.motivo_opcion OR NEW.motivo_otro IS DISTINCT FROM OLD.motivo_otro OR
      NEW.observaciones_solicitante IS DISTINCT FROM OLD.observaciones_solicitante OR
      NEW.descripcion_problema IS DISTINCT FROM OLD.descripcion_problema OR
     NEW.diagnostico_tecnico IS DISTINCT FROM OLD.diagnostico_tecnico OR
     NEW.solucion_tecnico IS DISTINCT FROM OLD.solucion_tecnico OR
     NEW.fecha_resolucion IS DISTINCT FROM OLD.fecha_resolucion) THEN
    RAISE EXCEPTION 'El cierre histórico de un ticket es inmutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS ticket_closure_immutable ON tickets_mantenimiento;
CREATE TRIGGER ticket_closure_immutable BEFORE UPDATE ON tickets_mantenimiento
  FOR EACH ROW EXECUTE FUNCTION protect_ticket_closure_snapshot();
CREATE OR REPLACE FUNCTION protect_ticket_pdf_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Los PDF históricos son inmutables' USING ERRCODE='23514';
END $$;
DROP TRIGGER IF EXISTS ticket_pdf_immutable ON reportes_tickets;
CREATE TRIGGER ticket_pdf_immutable BEFORE UPDATE OR DELETE ON reportes_tickets
  FOR EACH ROW EXECUTE FUNCTION protect_ticket_pdf_history();
COMMIT;
