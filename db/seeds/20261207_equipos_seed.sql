-- Seeder idempotente de equipos (cuadrado con Inventario.db y padrón de personal)
-- Ejecutar DESPUÉS de db/seeds/20261207_personal_seed.sql.
-- Resuelve empleado_id por nombre/correo, empresa por acrónimo de 3 letras y área en catálogo.
-- Evita duplicados haciendo match por serial o uuid_hardware.

BEGIN;

DO $$
DECLARE
    rec RECORD;
    v_empleado_id INT;
    v_personal_nombre VARCHAR(150);
    v_empresa_canonica VARCHAR(100);
    v_area_canonica VARCHAR(100);
    v_ciudad_canonica VARCHAR(100);
    v_equipo_id INT;
BEGIN
    FOR rec IN
        SELECT * FROM (VALUES
            ('Víctor Hugo Rodríguez Burgos', 'victor.rodriguez@itzamna.mx', 'ITZ', 'PROCURA', 'PERÚ', 'ITZCAMVHRB', 'Dell Inc.', 'Vostro 14 5410', 'FR1HFS3', 'Microsoft Windows 11 Home Single Language 64 bits', '11th Gen Intel(R) Core(TM) i5-11320H @ 3.20GHz', '16 GB', '254 GB', 'Dedicada', 'NVIDIA GeForce MX450 / Intel(R) Iris(R) Xe Graphics', 'E0:D0:45:D9:B3:5E', '4C4C4544-0052-3110-8048-C6C04F465333', 2, 'Sincronizado desde Inventario.db + padrón de personal'),
            ('Karen Anhilu Linares Hernández', 'aux.procura@itzamna.mx', 'ITZ', 'PROCURA', 'PERÚ', 'ITZCAMKALH', 'Dell Inc.', 'Latitude 7490', '23VPST2', 'Microsoft Windows 11 Pro 64 bits', 'Intel(R) Core(TM) i5-8350U CPU @ 1.70GHz', '20 GB', '492 GB', 'Integrada', 'Intel(R) UHD Graphics 620', 'D8:F2:CA:16:4C:A2', '4C4C4544-0033-5610-8050-B2C04F535432', 2, 'Sincronizado desde Inventario.db + padrón de personal'),
            ('Itzayana Isabel Ocaña Estrella', 'itzayana.ocana@itzamna.mx', 'ASP', 'INFRAESTRUCTURA', 'PERÚ', NULL, 'Dell Inc.', 'Dell G15 5530', '8BJTM74', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 2, 'Registrado desde padrón de personal'),
            ('Evaristo Carvajal Vergara', 'evaristo.carvajal@aspromex.mx', 'ASP', 'INFRAESTRUCTURA', 'PERÚ', 'ASPCAMECV', 'Dell Inc.', 'Vostro 3405', 'J4T90V3', 'Microsoft Windows 11 Pro 64 bits', 'AMD Ryzen 5 3450U with Radeon Vega Mobile Gfx', '16 GB', '481 GB', 'Integrada', 'AMD Radeon(TM) Graphics', 'F0:A6:54:DF:FB:1D', '4C4C4544-0034-5410-8039-CAC04F305633', 2, 'Sincronizado desde Inventario.db + padrón de personal'),
            ('José Jesús Be Che', 'jose.be@aspromex.mx', 'ASP', 'INFRAESTRUCTURA', 'PERÚ', 'ASPCAMJJBC', 'Dell Inc.', 'Precision 5570', '52ND2T3', 'Microsoft Windows 11 Pro 64 bits', '12th Gen Intel(R) Core(TM) i7-12700H', '16 GB', '969 GB', 'Dedicada', 'NVIDIA RTX A1000 Laptop GPU / Intel(R) UHD Graphics', '64:D6:9A:C4:AA:63', '4C4C4544-0032-4E10-8044-B5C04F325433', 2, 'Sincronizado desde Inventario.db + padrón de personal'),
            ('Abraham Gómez Jiménez', 'abraham.gomez@itzamna.mx', 'ASP', 'INFRAESTRUCTURA', 'PERÚ', NULL, 'Dell Inc.', 'Latitude 5320', 'F6Y0373', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 2, 'Registrado desde padrón de personal'),
            ('Carlos Alberto García Dorantes', 'carlos.dorantes@aspromex.mx', 'ASP', 'INFRAESTRUCTURA', 'PERÚ', NULL, 'HP', 'HP Laptop 14-dq2xxx', '5CD248DLYR', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 2, 'Registrado desde padrón de personal'),
            ('Danna Paola Coyoc', 'danna.coyoc@itzamna.mx', 'ASP', 'INFRAESTRUCTURA', 'PERÚ', NULL, 'HP', '15-FC02851a', '5CD552F437', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 2, 'Registrado desde padrón de personal'),
            ('Maricruz Huitz Muños', 'maricruz.munoz@serviciosaquario.com', 'ASP', 'AQUARIO', 'PERÚ', 'ITZCAMMCMH', 'Dell Inc.', 'Vostro 3405', 'DNL90V3', 'Microsoft Windows 11 Pro 64 bits', 'AMD Ryzen 5 3450U with Radeon Vega Mobile Gfx', '16 GB', '481 GB', 'Integrada', 'AMD Radeon(TM) Graphics', 'F0:A6:54:DF:03:6B', '4C4C4544-004E-4C10-8039-C4C04F305633', 2, 'Sincronizado desde Inventario.db + padrón de personal'),
            ('Karen Anahí García Miranda', 'karena.garcia@agrokool.com', 'AGR', 'AGROKOOL', 'PERÚ', 'ITZCAMKAGM', 'Dell Inc.', 'Precision 5570', '4DF1KR3', 'Microsoft Windows 11 Pro 64 bits', '12th Gen Intel(R) Core(TM) i7-12700H', '16 GB', '969 GB', 'Dedicada', 'NVIDIA RTX A1000 Laptop GPU / Intel(R) UHD Graphics', '04:CF:4B:FA:0F:96', '4C4C4544-0044-4610-8031-B4C04F4B5233', 2, 'Sincronizado desde Inventario.db + padrón de personal'),
            ('Abner Pérez de León', 'abner.perez@agrokool.com', 'AGR', 'AGROKOOL', 'PERÚ', 'AGRCAMAPDL', 'Dell Inc.', 'Latitude 5410', '8XQ0063', 'Microsoft Windows 11 Pro 64 bits', 'Intel(R) Core(TM) i5-10310U CPU @ 1.70GHz', '16 GB', '492 GB', 'Integrada', 'Intel(R) UHD Graphics', '34:2E:B7:C7:A6:3C', '4C4C4544-0058-5110-8030-B8C04F303633', 2, 'Sincronizado desde Inventario.db + padrón de personal'),
            ('Javier', 'javier.pachecocruz@agrokool.com', 'AGR', 'AGROKOOL', 'PERÚ', 'AGRCAMJPC', 'Dell Inc.', 'Vostro 3405', '8YL90V3', 'Microsoft Windows 11 Pro 64 bits', 'AMD Ryzen 5 3450U with Radeon Vega Mobile Gfx', '16 GB', '481 GB', 'Integrada', 'AMD Radeon(TM) Graphics', 'F0:A6:54:DF:03:47', '4C4C4544-0059-4C10-8039-B8C04F305633', 2, 'Sincronizado desde Inventario.db + padrón de personal'),
            ('Kareli Alejandra Mex Tun', 'kareli.mex@itzamna.mx', 'MOS', 'FINANZAS', 'PERÚ', 'ITZCAMKAMT', 'Dell Inc.', 'Dell 15 DC15255', 'GR6GLG4', 'Microsoft Windows 11 Home Single Language 64 bits', 'AMD Ryzen 5 7520U with Radeon Graphics', '8 GB', '492 GB', 'Integrada', 'AMD Radeon(TM) Graphics', NULL, '4C4C4544-0052-3610-8047-C7C04F4C4734', 2, 'Sincronizado desde Inventario.db + padrón de personal'),
            ('Deysi Rodas Goméz', 'auxadm.tesoreria@mcclick.com.mx', 'ITZ', 'FINANZAS', 'PERÚ', 'ITZCAMDRG', 'Dell Inc.', 'Latitude 5410', '877XZ53', 'Microsoft Windows 11 Pro 64 bits', 'Intel(R) Core(TM) i5-10310U CPU @ 1.70GHz', '16 GB', '969 GB', 'Integrada', 'Intel(R) UHD Graphics', '34:2E:B7:C4:CE:26', '4C4C4544-0037-3710-8058-B8C04F5A3533', 2, 'Sincronizado desde Inventario.db + padrón de personal'),
            ('Stephany del Jesús Chi Fuentes', 'stephany.chi@aspromex.mx', 'ITZ', 'FINANZAS', 'PERÚ', 'ITZCAMSJCF', 'HP', 'HP 240 14 inch G9 Notebook PC', '5CG41120J0', 'Microsoft Windows 11 Home Single Language 64 bits', '12th Gen Intel(R) Core(TM) i3-1215U', '8 GB', '254 GB', 'Integrada', 'Intel(R) UHD Graphics', '1C:CE:51:9C:82:F5', 'A3B88AE9-C63F-2244-8F6A-DA8EFD835498', 2, 'Sincronizado desde Inventario.db + padrón de personal'),
            ('Xicohtencatl Uriel Ocaña', 'xico.ocanam@itzamna.mx', 'ITZ', 'FINANZAS', 'PERÚ', 'ITZCAMXOM', 'HP', 'HP Laptop 14-dq2xxx', '5CD244561P', 'Microsoft Windows 11 Home Single Language 64 bits', '11th Gen Intel(R) Core(TM) i3-1115G4 @ 3.00GHz', '16 GB', '254 GB', 'Integrada', 'Intel(R) UHD Graphics', 'AC:50:DE:A1:20:C1', '32444335-3434-3635-3150-503634344435', 2, 'Sincronizado desde Inventario.db + padrón de personal'),
            ('Gabriela Estrella Méndez Cruz', 'gabriela.mendez@mcclick.com.mx', 'MOS', 'INFRAESTRUCTURA', 'PERÚ', NULL, 'Dell Inc.', 'Latitude 7490', '63BW1R2', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 2, 'Registrado desde padrón de personal'),
            ('Andrea Sosa Delgado', 'andrea.sosa@aspromex.mx', 'ITZ', 'RRHH', 'PERÚ', 'ITZCAMASD', 'Dell Inc.', 'Inspiron 15 3520', 'JVDCM74', 'Microsoft Windows 11 Pro for Workstations 64 bits', '12th Gen Intel(R) Core(TM) i7-1255U', '16 GB', '492 GB', 'Integrada', 'Intel(R) Iris(R) Xe Graphics', 'C8:A3:E8:4A:89:AD', '4C4C4544-0056-4410-8043-CAC04F4D3734', 2, 'Sincronizado desde Inventario.db + padrón de personal'),
            ('Víctor Hugo Sansores Balan', 'victor.sansores@itzamna.mx', 'ITZ', 'CONTABILIDAD', 'PERÚ', 'ITZCAMVHSB', 'Dell Inc.', 'Dell 15 DC15255', '7SDFLG4', 'Microsoft Windows 11 Home Single Language 64 bits', 'AMD Ryzen 5 7520U with Radeon Graphics', '8 GB', '492 GB', 'Integrada', 'AMD Radeon(TM) Graphics', '44:F7:9F:BC:14:31', '4C4C4544-0053-4410-8046-B7C04F4C4734', 2, 'Sincronizado desde Inventario.db + padrón de personal'),
            ('Candelario Jesús Ortegon Cantarel', 'candelario.ortegon@aspromex.mx', 'ITZ', 'CONTABILIDAD', 'PERÚ', 'ITZCAMCJOC', 'Dell Inc.', 'Latitude 5400', 'FBSB533', 'Microsoft Windows 11 Pro 64 bits', 'Intel(R) Core(TM) i7-8665U CPU @ 1.90GHz', '16 GB', '492 GB', 'Integrada', 'Intel(R) UHD Graphics 620', '08:D2:3E:1D:02:5E', '4C4C4544-0042-5310-8042-C6C04F353333', 2, 'Sincronizado desde Inventario.db + padrón de personal'),
            ('Ángel Xaman Rebolledo', 'angel.xaman@mcclick.com.mx', 'MOS', 'CONTABILIDAD', 'PERÚ', NULL, 'Dell Inc.', 'Dell 15 DC15255', 'J3SGLG4', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 2, 'Registrado desde padrón de personal'),
            ('Gloria Zacnite Tello Dzib', 'departamento.legal@itzamna.mx', 'ITZ', 'Legal', 'PERÚ', 'ITZCAMGZTD', 'Dell Inc.', 'Latitude 3420', 'GTCTCS3', 'Microsoft Windows 11 Pro 64 bits', '11th Gen Intel(R) Core(TM) i5-1145G7 @ 2.60GHz', '8 GB', '492 GB', 'Integrada', 'Intel(R) Iris(R) Xe Graphics', '7C:B5:66:CB:62:B3', '4C4C4544-0054-4310-8054-C7C04F435333', 2, 'Sincronizado desde Inventario.db + padrón de personal'),
            ('Karel Zapata Rodríguez', 'karel.zapata@aspromex.mx', 'AQR', 'MARKETING', 'PERÚ', 'ASPCAMKNZR', 'Dell Inc.', 'Precision 5570', 'J2JPDK3', 'Microsoft Windows 11 Pro 64 bits', '12th Gen Intel(R) Core(TM) i7-12800H', '16 GB', '492 GB', 'Dedicada', 'Intel(R) UHD Graphics / NVIDIA RTX A2000 8GB Laptop GPU', '74:04:F1:53:10:C4', '4C4C4544-0032-4A10-8050-CAC04F444B33', 2, 'Sincronizado desde Inventario.db + padrón de personal'),
            ('Sebastián Montero Uribe', 'sebastian.montero@itzamna.mx', 'ITZ', 'Legal', 'PERÚ', NULL, 'Microsoft', 'Surface Pro Business 11th Edition', 'BK3396C25263R3', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 2, 'Registrado desde padrón de personal'),
            ('Esteban Guerrero', 'esteban.guerrero@itzamna.mx', 'ITZ', 'MARKETING', 'PERÚ', NULL, 'Dell Inc.', 'Dell G15 5530', 'B880554', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 2, 'Registrado desde padrón de personal'),
            ('Cinthya Penelope Caamal Armas', 'cinthya.caamal@itzamna.mx', 'ITZ', 'RRHH', 'PERÚ', 'ITZCAMCPCA', 'Dell Inc.', 'Inspiron 16 5640', 'HLJQP74', 'Microsoft Windows 11 Home 64 bits', 'Intel(R) Core(TM) 7 150U', '32 GB', '969 GB', 'Integrada', 'Intel(R) Graphics', '84:9E:56:E9:CC:1F', '4C4C4544-004C-4A10-8051-C8C04F503734', 2, 'Sincronizado desde Inventario.db + padrón de personal'),
            ('Iván Emmanuel López Cu', 'ivan.lopez@mcclick.com.mx', 'ITZ', 'CONTABILIDAD', 'PERÚ', NULL, 'Dell Inc.', 'Inspiron 16 5640', '69F6GB4', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 2, 'Registrado desde padrón de personal'),
            ('Cinthia Muñoz Huitz', 'cindy.huitz@itzamna.mx', 'ITZ', 'FINANZAS', 'PERÚ', NULL, 'Dell Inc.', 'Inspiron 16 5640', 'J01DQ74', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 2, 'Registrado desde padrón de personal'),
            ('Carlos Emmanuel Ocampo Barrancos', 'carlos.ocampo@itzamna.mx', 'ITZ', 'FINANZAS', 'PERÚ', NULL, 'Dell Inc.', 'Inspiron 16 5640', '178GQ74', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 2, 'Registrado desde padrón de personal'),
            ('Alejandro Del Carmen Huchin Aba', 'alejandro.huchin@itzamna.mx', 'ITZ', 'TI', 'PERÚ', NULL, 'Dell Inc.', 'Precision 5540', '62R97Y2', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 2, 'Registrado desde padrón de personal'),
            ('Carlos Julio Silva Cazan', 'julio.silva@itzamna.mx', 'ITZ', 'TI', 'PERÚ', NULL, 'Dell Inc.', 'Precision 5570', 'JOLVKR3', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 2, 'Registrado desde padrón de personal'),
            ('Mauricio Alejandro del Jesus Blanquet', 'mauricio.blanquet@itzamna.mx', 'ITZ', 'TI', 'PERÚ', 'ASPCAMMABR', 'Dell Inc.', 'Precision 5540', '958H433', 'Microsoft Windows 11 Pro 64 bits', 'Intel(R) Core(TM) i7-9850H CPU @ 2.60GHz', '32 GB', '492 GB', 'Dedicada', 'Intel(R) UHD Graphics 630 / NVIDIA Quadro T2000', 'B8:9A:2A:2E:F9:CD', '4C4C4544-0035-3810-8048-B9C04F343333', 2, 'Sincronizado desde Inventario.db + padrón de personal'),
            ('Eduardo Josue Tovar Garcia', 'josue.tovar@itzamna.mx', 'ITZ', 'TI', 'PERÚ', NULL, 'Dell Inc.', 'Latitude 5400', '8W0ZZY2', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 2, 'Registrado desde padrón de personal'),
            ('Silvana Salazar Quijano', 'aux.contabilidad@itzamna.mx', 'ITZ', 'CONTABILIDAD', 'PERÚ', NULL, 'Dell Inc.', 'Latitude 5440', '316DM53', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 2, 'Registrado desde padrón de personal'),
            ('Resguardo TI', NULL, 'ITZ', 'TI', 'PERÚ', 'ITZCAMAYOM', 'Dell Inc.', 'Dell G15 5530', '3MVVJB4', 'Microsoft Windows 11 Home Single Language 64 bits', '13th Gen Intel(R) Core(TM) i5-13450HX', '16 GB', '492 GB', 'Dedicada', 'NVIDIA GeForce RTX 4050 Laptop GPU / Intel(R) UHD Graphics', '9C:67:D6:EB:2D:AA', '4C4C4544-004D-5610-8056-B3C04F4A4234', 1, 'Auditado en Inventario.db (Sesión: ITZCAMAYOM\Axel Ocaña)'),
            ('Resguardo TI', NULL, 'ITZ', 'TI', 'PERÚ', 'ITZCAMITMINIPC', 'QIAN', 'QII-11515', 'QII10524200100274', 'Microsoft Windows 11 Pro 64 bits', '11th Gen Intel(R) Core(TM) i5-1135G7 @ 2.40GHz', '16 GB', '492 GB', 'Integrada', 'Intel(R) Iris(R) Xe Graphics', '5C:8A:AE:A5:6E:4E', '978F7A80-2E87-11EF-BF20-3434B3440900', 1, 'Auditado en Inventario.db (Sesión: ITZCAMITMINIPC\IT DEPPOT)')
        ) AS t(
            personal_asignado, email, empresa_acronimo, area_nombre, ciudad,
            hostname, marca, modelo, serial, so, cpu, ram_capacidad,
            disco_capacidad, gpu_tipo, gpu_modelo, mac_wifi, uuid_hardware,
            estado_id, observaciones
        )
    LOOP
        -- 1. Resolver empresa por acrónimo de 3 letras
        SELECT nombre INTO v_empresa_canonica
        FROM catalogos_empresas
        WHERE UPPER(TRIM(COALESCE(acronimo, ''))) = UPPER(TRIM(rec.empresa_acronimo))
           OR LOWER(TRIM(nombre)) = LOWER(TRIM(rec.empresa_acronimo))
        ORDER BY CASE WHEN acronimo IS NOT NULL THEN 0 ELSE 1 END, id ASC
        LIMIT 1;
        v_empresa_canonica := COALESCE(v_empresa_canonica, rec.empresa_acronimo);

        -- 2. Resolver área y base/ciudad en catálogo
        SELECT nombre INTO v_area_canonica
        FROM catalogos_areas
        WHERE LOWER(TRIM(nombre)) = LOWER(TRIM(rec.area_nombre))
        ORDER BY id ASC
        LIMIT 1;
        v_area_canonica := COALESCE(v_area_canonica, rec.area_nombre);

        SELECT nombre INTO v_ciudad_canonica
        FROM catalogos_bases
        WHERE LOWER(TRIM(nombre)) IN ('perú', 'peru')
        ORDER BY id ASC
        LIMIT 1;
        v_ciudad_canonica := COALESCE(v_ciudad_canonica, rec.ciudad);

        -- 3. Resolver empleado_id (priorizando cuentas cliente)
        SELECT id, nombre INTO v_empleado_id, v_personal_nombre
        FROM empleados
        WHERE LOWER(TRIM(nombre)) = LOWER(TRIM(rec.personal_asignado))
           OR (rec.email IS NOT NULL AND email IS NOT NULL AND LOWER(TRIM(email)) = LOWER(TRIM(rec.email)))
        ORDER BY CASE WHEN COALESCE(role, 'cliente') = 'cliente' THEN 0 ELSE 1 END, id ASC
        LIMIT 1;
        v_personal_nombre := COALESCE(v_personal_nombre, rec.personal_asignado);

        -- 4. Buscar equipo existente por serial
        SELECT id INTO v_equipo_id
        FROM equipos
        WHERE rec.serial IS NOT NULL
          AND serial IS NOT NULL
          AND UPPER(TRIM(serial)) = UPPER(TRIM(rec.serial))
        ORDER BY id ASC
        LIMIT 1;

        IF v_equipo_id IS NOT NULL THEN
            UPDATE equipos
            SET personal_asignado = v_personal_nombre,
                empleado_id       = COALESCE(v_empleado_id, empleado_id),
                estado_id         = COALESCE(rec.estado_id, estado_id),
                empresa           = v_empresa_canonica,
                ciudad            = COALESCE(NULLIF(v_ciudad_canonica, ''), ciudad),
                area              = v_area_canonica,
                hostname          = COALESCE(NULLIF(rec.hostname, ''), hostname),
                marca             = COALESCE(NULLIF(rec.marca, ''), marca),
                modelo            = COALESCE(NULLIF(rec.modelo, ''), modelo),
                so                = COALESCE(NULLIF(rec.so, ''), so),
                cpu               = COALESCE(NULLIF(rec.cpu, ''), cpu),
                ram_capacidad     = COALESCE(NULLIF(rec.ram_capacidad, ''), ram_capacidad),
                disco_capacidad   = COALESCE(NULLIF(rec.disco_capacidad, ''), disco_capacidad),
                gpu_tipo          = COALESCE(NULLIF(rec.gpu_tipo, ''), gpu_tipo),
                gpu_modelo        = COALESCE(NULLIF(rec.gpu_modelo, ''), gpu_modelo),
                mac_wifi          = COALESCE(NULLIF(rec.mac_wifi, ''), mac_wifi),
                updated_at        = CURRENT_TIMESTAMP
            WHERE id = v_equipo_id;
        ELSE
            INSERT INTO equipos (
                personal_asignado, empleado_id, estado_id, tipo_equipo_id,
                empresa, ciudad, area, hostname, marca, modelo, serial,
                so, cpu, ram_capacidad, disco_capacidad, gpu_tipo, gpu_modelo,
                mac_wifi, observaciones
            )
            VALUES (
                v_personal_nombre, v_empleado_id, rec.estado_id, 1,
                v_empresa_canonica, v_ciudad_canonica, v_area_canonica, rec.hostname, rec.marca, rec.modelo, rec.serial,
                rec.so, rec.cpu, rec.ram_capacidad, rec.disco_capacidad, rec.gpu_tipo, rec.gpu_modelo,
                rec.mac_wifi, rec.observaciones
            );
        END IF;
    END LOOP;
END $$;

COMMIT;
