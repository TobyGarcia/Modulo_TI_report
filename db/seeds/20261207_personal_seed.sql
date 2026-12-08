-- Seeder idempotente de personal, áreas y mapeo de empresas por acrónimo
-- No asigna ni modifica equipos; limpia duplicados de empresas sin acrónimo si ya existe
-- una empresa con ese acrónimo de 3 letras, asegura áreas y actualiza/inserta personal.

BEGIN;

-- 1. Limpiar posibles duplicados creados sin acrónimo cuando ya existe la empresa con ese acrónimo
DELETE FROM catalogos_empresas dup
WHERE dup.acronimo IS NULL
  AND UPPER(TRIM(dup.nombre)) IN ('ITZ', 'ASP', 'AGR', 'AQR', 'MOS')
  AND EXISTS (
      SELECT 1 FROM catalogos_empresas canon
      WHERE canon.id <> dup.id
        AND UPPER(TRIM(COALESCE(canon.acronimo, ''))) = UPPER(TRIM(dup.nombre))
  );

-- 2. Asegurar empresas faltantes validando por acrónimo O por nombre (para nunca duplicar)
INSERT INTO catalogos_empresas (nombre, acronimo)
SELECT v.nombre, v.acronimo
FROM (VALUES
    ('ITZAMNA',                           'ITZ'),
    ('ASPROMEX',                          'ASP'),
    ('AGROKOOL',                          'AGR'),
    ('AQURIO TRANSPORTES ESPECIALIZADOS', 'AQR'),
    ('MACCLICK',                          'MOS')
) AS v(nombre, acronimo)
WHERE NOT EXISTS (
    SELECT 1 FROM catalogos_empresas ce
    WHERE UPPER(TRIM(COALESCE(ce.acronimo, ''))) = UPPER(TRIM(v.acronimo))
       OR LOWER(TRIM(ce.nombre)) = LOWER(TRIM(v.nombre))
);

-- 3. Insertar áreas faltantes en catalogos_areas (evitando duplicados por mayúsculas/minúsculas)
INSERT INTO catalogos_areas (nombre)
SELECT v.nombre
FROM (VALUES
    ('PROCURA'),
    ('INFRAESTRUCTURA'),
    ('AQUARIO'),
    ('AGROKOOL'),
    ('FINANZAS'),
    ('RRHH'),
    ('CONTABILIDAD'),
    ('Legal'),
    ('MARKETING'),
    ('TI')
) AS v(nombre)
WHERE NOT EXISTS (
    SELECT 1 FROM catalogos_areas ca
    WHERE LOWER(TRIM(ca.nombre)) = LOWER(TRIM(v.nombre))
);

-- 4. Asegurar PERÚ en catalogos_bases, limpiar 'Base Perú' y asignar base_id = PERÚ
INSERT INTO catalogos_bases (nombre)
SELECT 'PERÚ'
WHERE NOT EXISTS (
    SELECT 1 FROM catalogos_bases
    WHERE LOWER(TRIM(nombre)) IN ('perú', 'peru')
);

DO $$
DECLARE
    rec RECORD;
    v_emp_id INT;
    v_empresa_canonica VARCHAR(100);
    v_area_canonica VARCHAR(100);
    v_base_peru_id INT;
BEGIN
    SELECT id INTO v_base_peru_id
    FROM catalogos_bases
    WHERE LOWER(TRIM(nombre)) IN ('perú', 'peru')
    ORDER BY id ASC
    LIMIT 1;

    -- Migrar empleados que apunten a 'Base Perú' hacia PERÚ y eliminar 'Base Perú'
    IF v_base_peru_id IS NOT NULL THEN
        UPDATE empleados
        SET base_id = v_base_peru_id,
            updated_at = CURRENT_TIMESTAMP
        WHERE base_id IN (
            SELECT id FROM catalogos_bases
            WHERE LOWER(TRIM(nombre)) IN ('base perú', 'base peru')
              AND id <> v_base_peru_id
        );

        DELETE FROM catalogos_bases
        WHERE LOWER(TRIM(nombre)) IN ('base perú', 'base peru')
          AND id <> v_base_peru_id;
    END IF;
    FOR rec IN
        SELECT * FROM (VALUES
            ('Víctor Hugo Rodríguez Burgos',        'Victor Hugo Rodriguez Burgos',       'victor.rodriguez@itzamna.mx',         'PROCURA',         'ITZ'),
            ('Karen Anhilu Linares Hernández',      NULL,                                 'aux.procura@itzamna.mx',              'PROCURA',         'ITZ'),
            ('Itzayana Isabel Ocaña Estrella',      'Itzayana Isabel Ocaña Estrella',     'itzayana.ocana@itzamna.mx',           'INFRAESTRUCTURA', 'ASP'),
            ('Evaristo Carvajal Vergara',           'Evaristo carvajal',                  'evaristo.carvajal@aspromex.mx',       'INFRAESTRUCTURA', 'ASP'),
            ('José Jesús Be Che',                   'Jose Jesus Be Che',                  'jose.be@aspromex.mx',                 'INFRAESTRUCTURA', 'ASP'),
            ('Abraham Gómez Jiménez',               NULL,                                 'abraham.gomez@itzamna.mx',            'INFRAESTRUCTURA', 'ASP'),
            ('Carlos Alberto García Dorantes',      NULL,                                 'carlos.dorantes@aspromex.mx',         'INFRAESTRUCTURA', 'ASP'),
            ('Danna Paola Coyoc',                   NULL,                                 'danna.coyoc@itzamna.mx',              'INFRAESTRUCTURA', 'ASP'),
            ('Maricruz Huitz Muños',                'Maricruz Huitz Muños',               'maricruz.munoz@serviciosaquario.com', 'AQUARIO',         'ASP'),
            ('Karen Anahí García Miranda',          'Karen Anahi Garcia Miranda',         'karena.garcia@agrokool.com',          'AGROKOOL',        'AGR'),
            ('Abner Pérez de León',                 NULL,                                 'abner.perez@agrokool.com',            'AGROKOOL',        'AGR'),
            ('Javier',                              NULL,                                 'javier.pachecocruz@agrokool.com',     'AGROKOOL',        'AGR'),
            ('Kareli Alejandra Mex Tun',            'Kareli Alejandra Mex Tun',           'kareli.mex@itzamna.mx',               'FINANZAS',        'MOS'),
            ('Deysi Rodas Goméz',                   'Daysi Rodas Goméz',                  'auxadm.tesoreria@mcclick.com.mx',     'FINANZAS',        'ITZ'),
            ('Stephany del Jesús Chi Fuentes',      'Stephany del Jesus Chi Fuentes',     'stephany.chi@aspromex.mx',            'FINANZAS',        'ITZ'),
            ('Xicohtencatl Uriel Ocaña',            'Xicotencan Uriel Ocaña',             'xico.ocanam@itzamna.mx',              'FINANZAS',        'ITZ'),
            ('Gabriela Estrella Méndez Cruz',       'Gabriella Estrella Mendez Cruz',     'gabriela.mendez@mcclick.com.mx',      'INFRAESTRUCTURA', 'MOS'),
            ('Andrea Sosa Delgado',                 'Andrea Sosa Delgado',                'andrea.sosa@aspromex.mx',             'RRHH',            'ITZ'),
            ('Víctor Hugo Sansores Balan',          'Victor Hugo Sansores Balan',         'victor.sansores@itzamna.mx',          'CONTABILIDAD',    'ITZ'),
            ('Candelario Jesús Ortegon Cantarel',   'Candelario Jesus Ortegon Cantarel',  'candelario.ortegon@aspromex.mx',      'CONTABILIDAD',    'ITZ'),
            ('Ángel Xaman Rebolledo',               'Angel Xaman Rebolledo',              'angel.xaman@mcclick.com.mx',          'CONTABILIDAD',    'MOS'),
            ('Gloria Zacnite Tello Dzib',           'GLORIA ZINCTE TELLO DZIB',           'departamento.legal@itzamna.mx',       'Legal',           'ITZ'),
            ('Karel Zapata Rodríguez',              'Karel Zapata',                       'karel.zapata@aspromex.mx',            'MARKETING',       'AQR'),
            ('Sebastián Montero Uribe',             'SEBASTIAN MONTERO URIBE',            'sebastian.montero@itzamna.mx',        'Legal',           'ITZ'),
            ('Esteban Guerrero',                    'Esteban Gerrero',                    'esteban.guerrero@itzamna.mx',         'MARKETING',       'ITZ'),
            ('Cinthya Penelope Caamal Armas',       'Cinthya Penelope Caamal Armas',      'cinthya.caamal@itzamna.mx',           'RRHH',            'ITZ'),
            ('Iván Emmanuel López Cu',              'Iván Emmanuel Lopez Cu',             'ivan.lopez@mcclick.com.mx',           'CONTABILIDAD',    'ITZ'),
            ('Cinthia Muñoz Huitz',                 'cinthya muñoz huitz',                'cindy.huitz@itzamna.mx',              'FINANZAS',        'ITZ'),
            ('Carlos Emmanuel Ocampo Barrancos',    'Carlos Emmanuel Ocampo Barrancos',   'carlos.ocampo@itzamna.mx',            'FINANZAS',        'ITZ'),
            ('Alejandro Del Carmen Huchin Aba',     'Alejandro del Carmen Huchin Aba',    'alejandro.huchin@itzamna.mx',         'TI',              'ITZ'),
            ('Carlos Julio Silva Cazan',            'CARLOS JULIO SILVA CAZAN',           'julio.silva@itzamna.mx',              'TI',              'ITZ'),
            ('Mauricio Alejandro del Jesus Blanquet','MAURICIO BLANQUET',                 'mauricio.blanquet@itzamna.mx',        'TI',              'ITZ'),
            ('Eduardo Josue Tovar Garcia',          'Eduardo Josue Tovar Garcia',         'josue.tovar@itzamna.mx',              'TI',              'ITZ'),
            ('Silvana Salazar Quijano',             NULL,                                 'aux.contabilidad@itzamna.mx',         'CONTABILIDAD',    'ITZ')
        ) AS t(nombre_canonico, alias_existente, email, area_nombre, empresa_acronimo)
    LOOP
        -- Resolver nombre exacto de la empresa buscando por acrónimo primero (evita duplicados)
        SELECT nombre INTO v_empresa_canonica
        FROM catalogos_empresas
        WHERE UPPER(TRIM(COALESCE(acronimo, ''))) = UPPER(TRIM(rec.empresa_acronimo))
           OR LOWER(TRIM(nombre)) = LOWER(TRIM(rec.empresa_acronimo))
        ORDER BY CASE WHEN acronimo IS NOT NULL THEN 0 ELSE 1 END, id ASC
        LIMIT 1;
        v_empresa_canonica := COALESCE(v_empresa_canonica, rec.empresa_acronimo);

        SELECT nombre INTO v_area_canonica
        FROM catalogos_areas
        WHERE LOWER(TRIM(nombre)) = LOWER(TRIM(rec.area_nombre))
        ORDER BY id ASC
        LIMIT 1;
        v_area_canonica := COALESCE(v_area_canonica, rec.area_nombre);

        -- Buscar empleado existente por nombre canónico, alias conocido o correo (priorizando cuentas cliente)
        SELECT id INTO v_emp_id
        FROM empleados
        WHERE LOWER(TRIM(nombre)) = LOWER(TRIM(rec.nombre_canonico))
           OR (rec.alias_existente IS NOT NULL AND LOWER(TRIM(nombre)) = LOWER(TRIM(rec.alias_existente)))
           OR (email IS NOT NULL AND LOWER(TRIM(email)) = LOWER(TRIM(rec.email)))
        ORDER BY CASE WHEN COALESCE(role, 'cliente') = 'cliente' THEN 0 ELSE 1 END, id ASC
        LIMIT 1;

        IF v_emp_id IS NOT NULL THEN
            UPDATE empleados
            SET nombre     = rec.nombre_canonico,
                email      = rec.email,
                area       = v_area_canonica,
                empresa    = v_empresa_canonica,
                base_id    = COALESCE(v_base_peru_id, base_id),
                updated_at = CURRENT_TIMESTAMP
            WHERE id = v_emp_id;
        ELSE
            INSERT INTO empleados (nombre, email, area, empresa, base_id, estado, role)
            VALUES (rec.nombre_canonico, rec.email, v_area_canonica, v_empresa_canonica, v_base_peru_id, 'activo', 'cliente');
        END IF;
    END LOOP;
END $$;

COMMIT;
