BEGIN;

CREATE OR REPLACE FUNCTION protect_ticket_closure_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.cierre_snapshot IS NOT NULL AND
    (
     (NEW.cierre_snapshot IS DISTINCT FROM OLD.cierre_snapshot AND NOT (OLD.calificacion_servicio IS NULL AND NEW.calificacion_servicio IS NOT NULL)) OR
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

CREATE OR REPLACE FUNCTION protect_ticket_pdf_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('app.allow_pdf_replace', true) = 'true' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Los PDF históricos son inmutables' USING ERRCODE='23514';
END $$;

COMMIT;
