BEGIN;

-- A monotonic counter avoids timestamp precision races and also invalidates
-- sessions when a previous credential hash is restored. Existing data stays intact.
ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 1
  CHECK (session_version > 0);

CREATE OR REPLACE FUNCTION revoke_sessions_on_credential_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.password_hash IS DISTINCT FROM OLD.password_hash
     OR NEW.pin_hash IS DISTINCT FROM OLD.pin_hash THEN
    NEW.session_version := OLD.session_version + 1;
  ELSE
    -- Allow explicit revocation by increasing the counter; never rewind it.
    NEW.session_version := GREATEST(OLD.session_version, NEW.session_version);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS usuarios_revoke_sessions ON usuarios;
CREATE TRIGGER usuarios_revoke_sessions
  BEFORE UPDATE OF password_hash, pin_hash, session_version ON usuarios
  FOR EACH ROW EXECUTE FUNCTION revoke_sessions_on_credential_change();

COMMIT;
