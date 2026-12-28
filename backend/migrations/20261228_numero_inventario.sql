-- Numeración automática de inventario (se muestra como ITZ-000123).
-- Idempotente. Solo numera las altas nuevas: los equipos que ya existen se
-- numeran aparte con migrations/manual/numerar_equipos_existentes.sql.
-- La columna "item" no se modifica.
ALTER TABLE equipos ADD COLUMN IF NOT EXISTS numero_inventario INT;
CREATE SEQUENCE IF NOT EXISTS equipos_numero_inventario_seq;
CREATE UNIQUE INDEX IF NOT EXISTS uq_equipos_numero_inventario ON equipos (numero_inventario);

-- Mientras no se haya usado la secuencia, arranca después del mayor "item"
-- capturado, para poder respetar esos números en los equipos existentes.
SELECT setval('equipos_numero_inventario_seq',
  COALESCE((SELECT MAX(item) FROM equipos WHERE item BETWEEN 1 AND 999999), 0) + 1, false)
FROM equipos_numero_inventario_seq
WHERE NOT is_called
  AND NOT EXISTS (SELECT 1 FROM equipos WHERE numero_inventario IS NOT NULL);

-- El número lo pone la base (altas manuales, Excel y auditorías) y no cambia.
CREATE OR REPLACE FUNCTION equipos_asignar_numero_inventario() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.numero_inventario := nextval('equipos_numero_inventario_seq');
  ELSIF OLD.numero_inventario IS NOT NULL THEN
    NEW.numero_inventario := OLD.numero_inventario;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_equipos_numero_inventario ON equipos;
CREATE TRIGGER trg_equipos_numero_inventario
  BEFORE INSERT OR UPDATE ON equipos
  FOR EACH ROW EXECUTE FUNCTION equipos_asignar_numero_inventario();
