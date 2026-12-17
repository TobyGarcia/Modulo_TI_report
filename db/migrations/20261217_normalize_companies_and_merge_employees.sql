-- Normaliza empresas y fusiona duplicados verificados contra
-- exportUsers_2026-12-17.csv. Aplicar primero en una restauración aislada.
-- Una excepción revierte toda la transacción.

BEGIN;

LOCK TABLE public.catalogos_empresas, public.empleados IN SHARE ROW EXCLUSIVE MODE;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.catalogos_empresas WHERE id = 1 AND nombre IN ('ASPROMEX'))
     OR NOT EXISTS (SELECT 1 FROM public.catalogos_empresas WHERE id = 2 AND nombre IN ('AQURIO TRANSPORTES ESPECIALIZADOS', 'AQUARIO TRANSPORTES ESPECIALIZADOS'))
     OR NOT EXISTS (SELECT 1 FROM public.catalogos_empresas WHERE id = 3 AND nombre IN ('MCCLICK OILFIELD SERVICIES', 'MCCLICK OILFIELD SERVICES', 'MACCLICK OILFIELD SERVICES'))
     OR NOT EXISTS (SELECT 1 FROM public.catalogos_empresas WHERE id = 4 AND nombre = 'AGROKOOL')
     OR NOT EXISTS (SELECT 1 FROM public.catalogos_empresas WHERE id = 5 AND nombre IN ('ITZAMNA OIL & GAS', 'ITZ OIL & GAS'))
     OR NOT EXISTS (SELECT 1 FROM public.catalogos_empresas WHERE id = 6 AND nombre = 'BALAM INSPECCIONES')
     OR NOT EXISTS (SELECT 1 FROM public.catalogos_empresas WHERE id = 7 AND nombre = 'DHT') THEN
    RAISE EXCEPTION 'El catálogo de empresas no coincide con el respaldo revisado; no se aplicaron cambios';
  END IF;
END $$;

-- Las relaciones de empresa son texto en esta versión. Normalizamos sus
-- valores antes de quitar filas redundantes del catálogo.
UPDATE public.empleados
SET empresa = CASE upper(regexp_replace(trim(empresa), '\s+', ' ', 'g'))
  WHEN 'AGR' THEN 'AGROKOOL' WHEN 'AGROKOOL' THEN 'AGROKOOL'
  WHEN 'AQR' THEN 'AQUARIO TRANSPORTES ESPECIALIZADOS'
  WHEN 'AQURIO TRANSPORTES ESPECIALIZADOS' THEN 'AQUARIO TRANSPORTES ESPECIALIZADOS'
  WHEN 'AQUARIO TRANSPORTES ESPECIALIZADOS' THEN 'AQUARIO TRANSPORTES ESPECIALIZADOS'
  WHEN 'ASP' THEN 'ASPROMEX' WHEN 'ASPROMEX' THEN 'ASPROMEX'
  WHEN 'BAL' THEN 'BALAM INSPECCIONES' WHEN 'BLM' THEN 'BALAM INSPECCIONES' WHEN 'BALAM INSPECCIONES' THEN 'BALAM INSPECCIONES'
  WHEN 'ITZ' THEN 'ITZ OIL & GAS' WHEN 'ITZ OIL & GAS' THEN 'ITZ OIL & GAS'
  WHEN 'ITZAMNA' THEN 'ITZ OIL & GAS' WHEN 'ITZAMNA OIL & GAS' THEN 'ITZ OIL & GAS'
  WHEN 'MOS' THEN 'MCCLICK OILFIELD SERVICES'
  WHEN 'MACCLICK OILFIELD SERVICES' THEN 'MCCLICK OILFIELD SERVICES'
  WHEN 'MCCLICK OILFIELD SERVICIES' THEN 'MCCLICK OILFIELD SERVICES'
  WHEN 'MCCLICK OILFIELD SERVICES' THEN 'MCCLICK OILFIELD SERVICES'
  ELSE empresa END
WHERE upper(regexp_replace(trim(empresa), '\s+', ' ', 'g')) IN (
  'AGR','AGROKOOL','AQR','AQURIO TRANSPORTES ESPECIALIZADOS','AQUARIO TRANSPORTES ESPECIALIZADOS',
  'ASP','ASPROMEX','BAL','BLM','BALAM INSPECCIONES','ITZ','ITZ OIL & GAS','ITZAMNA','ITZAMNA OIL & GAS',
  'MOS','MACCLICK OILFIELD SERVICES','MCCLICK OILFIELD SERVICIES','MCCLICK OILFIELD SERVICES'
);

UPDATE public.equipos
SET empresa = CASE upper(regexp_replace(trim(empresa), '\s+', ' ', 'g'))
  WHEN 'AGR' THEN 'AGR' WHEN 'AGROKOOL' THEN 'AGR'
  WHEN 'AQR' THEN 'AQR' WHEN 'AQURIO TRANSPORTES ESPECIALIZADOS' THEN 'AQR' WHEN 'AQUARIO TRANSPORTES ESPECIALIZADOS' THEN 'AQR'
  WHEN 'ASP' THEN 'ASP' WHEN 'ASPROMEX' THEN 'ASP'
  WHEN 'BAL' THEN 'BLM' WHEN 'BLM' THEN 'BLM' WHEN 'BALAM INSPECCIONES' THEN 'BLM'
  WHEN 'ITZ' THEN 'ITZ' WHEN 'ITZ OIL & GAS' THEN 'ITZ' WHEN 'ITZAMNA' THEN 'ITZ' WHEN 'ITZAMNA OIL & GAS' THEN 'ITZ'
  WHEN 'MOS' THEN 'MOS' WHEN 'MACCLICK OILFIELD SERVICES' THEN 'MOS'
  WHEN 'MCCLICK OILFIELD SERVICIES' THEN 'MOS' WHEN 'MCCLICK OILFIELD SERVICES' THEN 'MOS'
  ELSE empresa END
WHERE upper(regexp_replace(trim(empresa), '\s+', ' ', 'g')) IN (
  'AGR','AGROKOOL','AQR','AQURIO TRANSPORTES ESPECIALIZADOS','AQUARIO TRANSPORTES ESPECIALIZADOS',
  'ASP','ASPROMEX','BAL','BLM','BALAM INSPECCIONES','ITZ','ITZ OIL & GAS','ITZAMNA','ITZAMNA OIL & GAS',
  'MOS','MACCLICK OILFIELD SERVICES','MCCLICK OILFIELD SERVICIES','MCCLICK OILFIELD SERVICES'
);

-- Las filas duplicadas no tienen FK entrante: empresa se guarda como texto.
-- Resolverlas por su etiqueta, porque los IDs seriales pueden diferir entre la
-- copia local y Supabase. Los IDs canónicos del catálogo son 1–7 en ambas.
WITH duplicate_labels(label, canonical_id) AS (VALUES
  ('ITZ OIL & GAS',5),('ITZ',5),('ASP',1),('MOS',3),('AGR',4),('AQR',2),('BLM',6)
)
DELETE FROM public.catalogos_empresas dup
USING duplicate_labels d
WHERE upper(trim(dup.nombre)) = d.label
  AND dup.acronimo IS NULL
  AND dup.id <> d.canonical_id;

UPDATE public.catalogos_empresas SET nombre = 'AQUARIO TRANSPORTES ESPECIALIZADOS', acronimo = 'AQR' WHERE id = 2;
UPDATE public.catalogos_empresas SET nombre = 'MCCLICK OILFIELD SERVICES', acronimo = 'MOS' WHERE id = 3;
UPDATE public.catalogos_empresas SET nombre = 'ITZ OIL & GAS', acronimo = 'ITZ' WHERE id = 5;
UPDATE public.catalogos_empresas SET acronimo = 'BLM' WHERE id = 6;
UPDATE public.catalogos_empresas SET acronimo = 'AGR' WHERE id = 4;
UPDATE public.catalogos_empresas SET acronimo = 'ASP' WHERE id = 1;

CREATE TABLE IF NOT EXISTS public.catalogos_empresas_alias (
  alias_key TEXT PRIMARY KEY,
  alias TEXT NOT NULL,
  empresa_id INT NOT NULL REFERENCES public.catalogos_empresas(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT catalogos_empresas_alias_key_normalized CHECK (alias_key = lower(regexp_replace(trim(alias_key), '\s+', ' ', 'g')))
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.catalogos_empresas_alias'::regclass
      AND conname = 'catalogos_empresas_alias_key_normalized'
  ) THEN
    ALTER TABLE public.catalogos_empresas_alias
      ADD CONSTRAINT catalogos_empresas_alias_key_normalized
      CHECK (alias_key = lower(regexp_replace(trim(alias_key), '\s+', ' ', 'g')));
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM (VALUES
      ('agr',4),('agrokool',4),('aqr',2),('aqurio transportes especializados',2),('aquario transportes especializados',2),
      ('asp',1),('aspromex',1),('bal',6),('blm',6),('balam inspecciones',6),
      ('itz',5),('itz oil & gas',5),('itzamna',5),('itzamna oil & gas',5),
      ('mos',3),('macclick oilfield services',3),('mcclick oilfield servicies',3),('mcclick oilfield services',3),('dht',7)
    ) AS expected(alias_key, empresa_id)
    JOIN public.catalogos_empresas_alias a USING (alias_key)
    WHERE a.empresa_id <> expected.empresa_id
  ) THEN RAISE EXCEPTION 'Un alias de empresa ya está asociado a otra compañía'; END IF;
END $$;

INSERT INTO public.catalogos_empresas_alias (alias_key, alias, empresa_id) VALUES
  ('agr','AGR',4),('agrokool','AGROKOOL',4),
  ('aqr','AQR',2),('aqurio transportes especializados','AQURIO TRANSPORTES ESPECIALIZADOS',2),('aquario transportes especializados','AQUARIO TRANSPORTES ESPECIALIZADOS',2),
  ('asp','ASP',1),('aspromex','ASPROMEX',1),
  ('bal','BAL',6),('blm','BLM',6),('balam inspecciones','BALAM INSPECCIONES',6),
  ('itz','ITZ',5),('itz oil & gas','ITZ OIL & GAS',5),('itzamna','ITZAMNA',5),('itzamna oil & gas','ITZAMNA OIL & GAS',5),
  ('mos','MOS',3),('macclick oilfield services','MACCLICK OILFIELD SERVICES',3),
  ('mcclick oilfield servicies','MCCLICK OILFIELD SERVICIES',3),('mcclick oilfield services','MCCLICK OILFIELD SERVICES',3),
  ('dht','DHT',7)
ON CONFLICT (alias_key) DO UPDATE SET alias = EXCLUDED.alias, empresa_id = EXCLUDED.empresa_id;

-- Pasar la identidad de empresa a claves foráneas. Las columnas de texto se
-- conservan temporalmente para compatibilidad con la aplicación existente.
ALTER TABLE public.empleados ADD COLUMN IF NOT EXISTS empresa_id INT;
ALTER TABLE public.equipos ADD COLUMN IF NOT EXISTS empresa_id INT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.empleados'::regclass AND conname = 'empleados_empresa_id_fkey') THEN
    ALTER TABLE public.empleados ADD CONSTRAINT empleados_empresa_id_fkey
      FOREIGN KEY (empresa_id) REFERENCES public.catalogos_empresas(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.equipos'::regclass AND conname = 'equipos_empresa_id_fkey') THEN
    ALTER TABLE public.equipos ADD CONSTRAINT equipos_empresa_id_fkey
      FOREIGN KEY (empresa_id) REFERENCES public.catalogos_empresas(id) ON DELETE RESTRICT;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.empleados e
    WHERE nullif(trim(e.empresa),'') IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.catalogos_empresas_alias a
        WHERE a.alias_key = lower(regexp_replace(trim(e.empresa), '\s+', ' ', 'g')))
  ) OR EXISTS (
    SELECT 1 FROM public.equipos q
    WHERE nullif(trim(q.empresa),'') IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.catalogos_empresas_alias a
        WHERE a.alias_key = lower(regexp_replace(trim(q.empresa), '\s+', ' ', 'g')))
  ) THEN RAISE EXCEPTION 'Hay empresas sin alias aprobado; revise el informe antes de migrar'; END IF;
END $$;

UPDATE public.empleados e SET empresa_id = a.empresa_id
FROM public.catalogos_empresas_alias a
WHERE a.alias_key = lower(regexp_replace(trim(e.empresa), '\s+', ' ', 'g'))
  AND nullif(trim(e.empresa),'') IS NOT NULL;
UPDATE public.equipos q SET empresa_id = a.empresa_id
FROM public.catalogos_empresas_alias a
WHERE a.alias_key = lower(regexp_replace(trim(q.empresa), '\s+', ' ', 'g'))
  AND nullif(trim(q.empresa),'') IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_empleados_empresa_id ON public.empleados(empresa_id);
CREATE INDEX IF NOT EXISTS idx_equipos_empresa_id ON public.equipos(empresa_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_catalogos_empresas_nombre_normalizado
  ON public.catalogos_empresas (lower(regexp_replace(trim(nombre), '\s+', ' ', 'g')));
CREATE UNIQUE INDEX IF NOT EXISTS idx_catalogos_empresas_acronimo_normalizado
  ON public.catalogos_empresas (lower(trim(acronimo))) WHERE nullif(trim(acronimo),'') IS NOT NULL;

CREATE OR REPLACE FUNCTION public.sync_empresa_texto_legacy() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_empresa_id INT;
  v_nombre TEXT;
  v_acronimo TEXT;
  v_key TEXT;
BEGIN
  v_key := lower(regexp_replace(trim(COALESCE(NEW.empresa,'')), '\s+', ' ', 'g'));
  IF NEW.empresa_id IS NULL AND v_key <> '' THEN
    SELECT empresa_id INTO v_empresa_id FROM public.catalogos_empresas_alias WHERE alias_key = v_key;
    IF v_empresa_id IS NULL THEN RAISE EXCEPTION 'Empresa no reconocida: %', NEW.empresa; END IF;
    NEW.empresa_id := v_empresa_id;
    SELECT nombre, acronimo INTO v_nombre, v_acronimo
    FROM public.catalogos_empresas WHERE id = v_empresa_id;
    IF TG_TABLE_NAME = 'empleados' THEN NEW.empresa := v_nombre;
    ELSE NEW.empresa := COALESCE(v_acronimo, v_nombre); END IF;
  ELSIF NEW.empresa_id IS NOT NULL THEN
    SELECT nombre, acronimo INTO v_nombre, v_acronimo
    FROM public.catalogos_empresas WHERE id = NEW.empresa_id;
    IF v_nombre IS NULL THEN RAISE EXCEPTION 'empresa_id % no existe', NEW.empresa_id; END IF;
    IF v_key <> '' THEN
      SELECT empresa_id INTO v_empresa_id FROM public.catalogos_empresas_alias WHERE alias_key = v_key;
      IF v_empresa_id IS NOT NULL AND v_empresa_id <> NEW.empresa_id THEN
        RAISE EXCEPTION 'El texto de empresa y empresa_id indican compañías distintas';
      ELSIF v_empresa_id IS NULL THEN
        RAISE EXCEPTION 'Empresa no reconocida: %', NEW.empresa;
      END IF;
    END IF;
    IF TG_TABLE_NAME = 'empleados' THEN NEW.empresa := v_nombre;
    ELSE NEW.empresa := COALESCE(v_acronimo, v_nombre); END IF;
  ELSE
    NEW.empresa_id := NULL;
    NEW.empresa := NULLIF(trim(NEW.empresa), '');
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_empleados_sync_empresa ON public.empleados;
CREATE TRIGGER trg_empleados_sync_empresa
  BEFORE INSERT OR UPDATE OF empresa, empresa_id ON public.empleados
  FOR EACH ROW EXECUTE FUNCTION public.sync_empresa_texto_legacy();
DROP TRIGGER IF EXISTS trg_equipos_sync_empresa ON public.equipos;
CREATE TRIGGER trg_equipos_sync_empresa
  BEFORE INSERT OR UPDATE OF empresa, empresa_id ON public.equipos
  FOR EACH ROW EXECUTE FUNCTION public.sync_empresa_texto_legacy();

CREATE TEMP TABLE employee_merge_map (
  master_id INT NOT NULL,
  duplicate_id INT PRIMARY KEY,
  canonical_name TEXT NOT NULL,
  CHECK (master_id <> duplicate_id)
) ON COMMIT DROP;

INSERT INTO employee_merge_map (master_id, duplicate_id, canonical_name) VALUES
  (6,160,'Víctor Hugo Rodríguez Burgos'),
  (9,158,'Evaristo Carvajal Vergara'),
  (10,114,'José Jesús Be Che'),
  (11,153,'Abraham Gómez Jiménez'),
  (12,151,'Carlos Alberto García Dorantes'),
  (15,120,'Karen Anahí García Miranda'),
  (17,155,'Javier Pacheco Cruz'),
  (19,156,'Deysi Rodas Gómez'),
  (20,149,'Stephany del Jesús Chi Fuentes'),
  (21,88,'Xicotencatl Ocaña Morales'),
  (21,133,'Xicotencatl Ocaña Morales'),
  (21,139,'Xicotencatl Ocaña Morales'),
  (21,142,'Xicotencatl Ocaña Morales'),
  (21,157,'Xicotencatl Ocaña Morales'),
  (22,121,'Gabriela Estrella Méndez Cruz'),
  (24,161,'Víctor Hugo Sansores Balan'),
  (25,124,'Candelario Jesús Ortegon Cantarel'),
  (26,123,'Ángel Xaman Rebolledo'),
  (27,146,'Gloria Zacnite Tello Dzib'),
  (28,154,'Karel Zapata Rodríguez'),
  (29,159,'Sebastián Montero Uribe'),
  (30,116,'Esteban Guerrero'),
  (32,126,'Iván Emmanuel López Cu'),
  (33,125,'Cinthia Muñoz Huitz'),
  (37,148,'Mauricio Alejandro de Jesús Blanquet Rodríguez'),
  (42,127,'Jesus Angel Aguilar Bernardo'),
  (44,118,'Yuliana Velazquez Aquino'),
  (101,49,'Hugo Alberto Ramon Leon'),
  (50,117,'Angel Rafael Rodríguez Gomez'),
  (137,54,'Pedro Jesus Gonzalez Casanova'),
  (60,128,'Jose Jesus Mondragon Hernandez'),
  (76,138,'Jorge Armando Felix De La Ronda'),
  (130,78,'Maria de Lourdes Garcia Ramon'),
  (81,132,'Andres Dominguez de la Cruz'),
  (82,129,'Janneth Ocaña Ramos'),
  (84,131,'Isaac Alejandro Geronimo Rivera'),
  (90,98,'Victor Manuel Ramírez Vichique'),
  (144,93,'Jorge Ranferi Estrada Labastida'),
  (105,136,'Manuel Antonio Quijano Fernandez');

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM employee_merge_map m
    LEFT JOIN public.empleados master ON master.id = m.master_id
    LEFT JOIN public.empleados duplicate ON duplicate.id = m.duplicate_id
    WHERE master.id IS NULL OR duplicate.id IS NULL
  ) THEN RAISE EXCEPTION 'Falta un ID de empleado esperado; no se aplicó ninguna fusión'; END IF;

  IF EXISTS (
    WITH candidates AS (
      SELECT m.master_id, e.email, e.no_empleado, e.empresa_id, e.base_id, e.area, e.puesto
      FROM employee_merge_map m JOIN public.empleados e ON e.id = m.duplicate_id
      UNION ALL
      SELECT DISTINCT m.master_id, e.email, e.no_empleado, e.empresa_id, e.base_id, e.area, e.puesto
      FROM employee_merge_map m JOIN public.empleados e ON e.id = m.master_id
    )
    SELECT master_id FROM candidates GROUP BY master_id
    HAVING count(DISTINCT lower(nullif(trim(email),''))) > 1
        OR count(DISTINCT lower(nullif(trim(no_empleado),''))) > 1
        OR count(DISTINCT empresa_id) > 1
        OR count(DISTINCT base_id) > 1
        OR count(DISTINCT lower(nullif(trim(area),''))) > 1
        OR count(DISTINCT lower(nullif(trim(puesto),''))) > 1
  ) THEN RAISE EXCEPTION 'Hay atributos incompatibles entre maestro y duplicados; resolver antes de continuar'; END IF;

  IF EXISTS (
    SELECT ids.master_id FROM (
      SELECT master_id, master_id AS employee_id FROM employee_merge_map
      UNION SELECT master_id, duplicate_id FROM employee_merge_map
    ) ids JOIN public.usuarios u ON u.empleado_id = ids.employee_id
    GROUP BY ids.master_id HAVING count(DISTINCT u.id) > 1
  ) THEN RAISE EXCEPTION 'Un maestro y sus duplicados tienen varias cuentas de usuario; resolver antes de continuar'; END IF;

  IF to_regclass('public.entra_identidades') IS NOT NULL AND EXISTS (
    SELECT ids.master_id FROM (
      SELECT master_id, master_id AS employee_id FROM employee_merge_map
      UNION SELECT master_id, duplicate_id FROM employee_merge_map
    ) ids JOIN public.entra_identidades ei ON ei.empleado_id = ids.employee_id
    GROUP BY ids.master_id HAVING count(*) > 1
  ) THEN RAISE EXCEPTION 'Un maestro y sus duplicados tienen varias identidades Entra; resolver antes de continuar'; END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.empleados_fusiones_log (
  duplicate_id INT PRIMARY KEY,
  master_id INT NOT NULL REFERENCES public.empleados(id) ON DELETE RESTRICT,
  duplicate_name TEXT NOT NULL,
  duplicate_email TEXT,
  merged_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO public.empleados_fusiones_log (duplicate_id, master_id, duplicate_name, duplicate_email)
SELECT d.id, m.master_id, d.nombre, d.email
FROM employee_merge_map m
JOIN public.empleados d ON d.id = m.duplicate_id
ON CONFLICT (duplicate_id) DO NOTHING;

-- Mantener el nombre más completo aprobado y aprovechar atributos ausentes del maestro.
UPDATE public.empleados master
SET nombre = m.canonical_name,
    email = COALESCE(NULLIF(trim(master.email),''), (
      SELECT NULLIF(trim(d.email),'') FROM employee_merge_map x JOIN public.empleados d ON d.id = x.duplicate_id
      WHERE x.master_id = master.id AND NULLIF(trim(d.email),'') IS NOT NULL ORDER BY d.id LIMIT 1)),
    no_empleado = COALESCE(NULLIF(trim(master.no_empleado),''), (
      SELECT NULLIF(trim(d.no_empleado),'') FROM employee_merge_map x JOIN public.empleados d ON d.id = x.duplicate_id
      WHERE x.master_id = master.id AND NULLIF(trim(d.no_empleado),'') IS NOT NULL ORDER BY d.id LIMIT 1)),
    empresa = COALESCE(NULLIF(trim(master.empresa),''), (
      SELECT NULLIF(trim(d.empresa),'') FROM employee_merge_map x JOIN public.empleados d ON d.id = x.duplicate_id
      WHERE x.master_id = master.id AND NULLIF(trim(d.empresa),'') IS NOT NULL ORDER BY d.id LIMIT 1)),
    empresa_id = COALESCE(master.empresa_id, (
      SELECT d.empresa_id FROM employee_merge_map x JOIN public.empleados d ON d.id = x.duplicate_id
      WHERE x.master_id = master.id AND d.empresa_id IS NOT NULL ORDER BY d.id LIMIT 1)),
    area = COALESCE(NULLIF(trim(master.area),''), (
      SELECT NULLIF(trim(d.area),'') FROM employee_merge_map x JOIN public.empleados d ON d.id = x.duplicate_id
      WHERE x.master_id = master.id AND NULLIF(trim(d.area),'') IS NOT NULL ORDER BY d.id LIMIT 1)),
    puesto = COALESCE(NULLIF(trim(master.puesto),''), (
      SELECT NULLIF(trim(d.puesto),'') FROM employee_merge_map x JOIN public.empleados d ON d.id = x.duplicate_id
      WHERE x.master_id = master.id AND NULLIF(trim(d.puesto),'') IS NOT NULL ORDER BY d.id LIMIT 1)),
    base_id = COALESCE(master.base_id, (
      SELECT d.base_id FROM employee_merge_map x JOIN public.empleados d ON d.id = x.duplicate_id
      WHERE x.master_id = master.id AND d.base_id IS NOT NULL ORDER BY d.id LIMIT 1)),
    estado = CASE WHEN master.estado = 'activo' OR EXISTS (
      SELECT 1 FROM employee_merge_map x JOIN public.empleados d ON d.id = x.duplicate_id
      WHERE x.master_id = master.id AND d.estado = 'activo'
    ) THEN 'activo' ELSE master.estado END,
    updated_at = CURRENT_TIMESTAMP
FROM (SELECT master_id, min(canonical_name) AS canonical_name FROM employee_merge_map GROUP BY master_id) m
WHERE master.id = m.master_id;

-- Reasignar toda FK entrante a empleados(id) que exista en este esquema.
DO $$
DECLARE
  ref RECORD;
  m RECORD;
BEGIN
  FOR ref IN
    SELECT DISTINCT con.conrelid::regclass AS relation_name, a.attname AS column_name
    FROM pg_constraint con
    JOIN LATERAL unnest(con.conkey) WITH ORDINALITY ck(attnum, ord) ON TRUE
    JOIN LATERAL unnest(con.confkey) WITH ORDINALITY fk(attnum, ord) ON fk.ord = ck.ord
    JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = ck.attnum
    JOIN pg_attribute ra ON ra.attrelid = con.confrelid AND ra.attnum = fk.attnum
    WHERE con.contype = 'f'
      AND con.confrelid = 'public.empleados'::regclass
      AND ra.attname = 'id'
  LOOP
    FOR m IN SELECT master_id, duplicate_id FROM employee_merge_map LOOP
      EXECUTE format('UPDATE %s SET %I = $1 WHERE %I = $2', ref.relation_name, ref.column_name, ref.column_name)
      USING m.master_id, m.duplicate_id;
    END LOOP;
  END LOOP;
END $$;

UPDATE public.equipos eq
SET personal_asignado = master.nombre
FROM employee_merge_map m
JOIN public.empleados master ON master.id = m.master_id
WHERE eq.empleado_id = m.master_id;

DELETE FROM public.empleados e USING employee_merge_map m WHERE e.id = m.duplicate_id;

UPDATE public.usuarios u
SET nombre = e.nombre, email = e.email
FROM public.empleados e
WHERE u.empleado_id = e.id
  AND (u.nombre IS DISTINCT FROM e.nombre OR u.email IS DISTINCT FROM e.email);

-- El respaldo auditado no tiene correos repetidos entre empleados; el índice
-- evita que importaciones futuras reintroduzcan esa colisión.
CREATE UNIQUE INDEX IF NOT EXISTS idx_empleados_email_unique
  ON public.empleados (lower(trim(email)))
  WHERE email IS NOT NULL AND trim(email) <> '';

-- No se asignan bases ni se escoge entre varias cuentas del tenant en esta migración.
SELECT 'Empresas canónicas' AS verificacion, id, nombre, acronimo
FROM public.catalogos_empresas ORDER BY id;
SELECT 'Empleados aún sin base' AS verificacion, count(*) AS total
FROM public.empleados WHERE base_id IS NULL;
SELECT 'Equipos sin empleado válido' AS verificacion, count(*) AS total
FROM public.equipos eq
WHERE eq.empleado_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.empleados e WHERE e.id = eq.empleado_id);
SELECT 'Fusiones registradas' AS verificacion, count(*) AS total FROM public.empleados_fusiones_log;

COMMIT;
