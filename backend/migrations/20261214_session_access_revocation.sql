BEGIN;

-- Additive to the credential migration: replaying it does not reset counters.
CREATE OR REPLACE FUNCTION revoke_sessions_on_identity_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.empleado_id IS DISTINCT FROM OLD.empleado_id THEN
    NEW.session_version := GREATEST(OLD.session_version + 1, NEW.session_version);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS usuarios_revoke_access_sessions ON usuarios;
CREATE TRIGGER usuarios_revoke_access_sessions
  BEFORE UPDATE OF role, empleado_id ON usuarios
  FOR EACH ROW EXECUTE FUNCTION revoke_sessions_on_identity_change();

CREATE OR REPLACE FUNCTION revoke_sessions_on_employee_access_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.estado IS DISTINCT FROM OLD.estado THEN
    -- Revoke every account of that employee, for both directions of a change.
    UPDATE usuarios SET session_version = session_version + 1
      WHERE empleado_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS empleados_revoke_access_sessions ON empleados;
CREATE TRIGGER empleados_revoke_access_sessions
  AFTER UPDATE OF role, estado ON empleados
  FOR EACH ROW EXECUTE FUNCTION revoke_sessions_on_employee_access_change();

COMMIT;
