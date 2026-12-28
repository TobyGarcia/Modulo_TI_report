-- MODIFICA DATOS. Ejecutar una vez, con respaldo previo, después de revisar:
--   psql -v ON_ERROR_STOP=1 -f numerar_equipos_existentes.sql
-- Conserva como número el "item" de cada equipo cuando no está repetido; el
-- resto recibe el siguiente consecutivo en orden de alta. No cambia "item".
BEGIN;
LOCK TABLE equipos IN SHARE ROW EXCLUSIVE MODE;

UPDATE equipos e SET numero_inventario = e.item
WHERE e.numero_inventario IS NULL
  AND e.item BETWEEN 1 AND 999999
  AND (SELECT COUNT(*) FROM equipos o WHERE o.item = e.item) = 1
  AND NOT EXISTS (SELECT 1 FROM equipos o WHERE o.numero_inventario = e.item);

SELECT setval('equipos_numero_inventario_seq', MAX(numero_inventario))
FROM equipos
HAVING MAX(numero_inventario) >= (SELECT last_value FROM equipos_numero_inventario_seq);

DO $$
DECLARE equipo RECORD;
BEGIN
  FOR equipo IN SELECT id FROM equipos WHERE numero_inventario IS NULL ORDER BY id LOOP
    UPDATE equipos SET numero_inventario = nextval('equipos_numero_inventario_seq') WHERE id = equipo.id;
  END LOOP;
END $$;

SELECT COUNT(*) AS equipos, COUNT(numero_inventario) AS numerados FROM equipos;
COMMIT;
