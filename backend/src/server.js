require('dotenv').config();
const path = require('path');
const fs = require('fs');
const http = require('http');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const pool = require('./config/db');
const { securityHeaders } = require('./middleware/security.middleware');
const equiposRoutes = require('./routes/equipos.routes');
const auditoriasRoutes = require('./routes/auditorias.routes');
const authRoutes = require('./routes/auth.routes');
const usuariosRoutes = require('./routes/usuarios.routes');
const mantenimientosRoutes = require('./routes/mantenimientos.routes');
const empleadosRoutes = require('./routes/empleados.routes');
const asignacionesRoutes = require('./routes/asignaciones.routes');
const salidasRoutes = require('./routes/salidas.routes');
const m365Routes = require('./routes/m365.routes');
const bajasRoutes = require('./routes/bajas.routes');
const catalogosRoutes = require('./routes/catalogos.routes');
const dashboardRoutes = require('./routes/dashboard.routes');
const insumosRoutes = require('./routes/insumos.routes');
const ticketsRoutes = require('./routes/tickets.routes');
const remoteRoutes = require('./routes/remote.routes');
const { attachRemoteAgentWebSocket } = require('./services/remote-agent.service');
const { createDetailTable, DEFAULT_CATEGORY_ATTRIBUTES } = require('./services/category-schema.service');
const { applySecurityMigrations, initializeDatabaseForStartup } = require('./services/startup-database.service');

const app = express();
const PORT = process.env.PORT || 3000;
// En EC2 la API solo es accesible a través de un proxy interno. Confiar
// únicamente en ese salto conserva la IP del cliente para limitar accesos.
if (process.env.TRUST_PROXY_HOPS === '1') app.set('trust proxy', 1);
const configuredOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const developmentOrigins = process.env.NODE_ENV === 'production'
  ? []
  : ['http://localhost:5173', 'http://127.0.0.1:5173'];
const allowedOrigins = [...new Set([...configuredOrigins, ...developmentOrigins])];

// Middlewares
app.disable('x-powered-by');
app.use(securityHeaders);
app.use((req,res,next) => cors({
  origin(origin, callback) {
    // Las peticiones same-origin, apps móviles y herramientas locales no incluyen Origin.
    const sameOrigin = origin === `${req.protocol}://${req.get('host')}`;
    if (!origin || sameOrigin || allowedOrigins.includes(origin) || allowedOrigins.includes('*')) return callback(null, true);
    return callback(new Error('Origen no autorizado por CORS'));
  },
  credentials: false,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key']
})(req,res,next));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Rutas API
app.use('/api/auth', authRoutes);
app.use('/api/usuarios', usuariosRoutes);
app.use('/api/equipos', equiposRoutes);
app.use('/api/auditorias', auditoriasRoutes);
app.use('/api/mantenimientos', mantenimientosRoutes);
app.use('/api/empleados', empleadosRoutes);
app.use('/api/asignaciones', asignacionesRoutes);
app.use('/api/salidas', salidasRoutes);
app.use('/api/m365', m365Routes);
app.use('/api/bajas', bajasRoutes);
app.use('/api/catalogos', catalogosRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/insumos', insumosRoutes);
app.use('/api/tickets', ticketsRoutes);
app.use('/api/mesa', require('./routes/mesa.routes'));
app.use('/api/sharepoint', require('./routes/sharepoint.routes'));
app.use('/api/remote', remoteRoutes);

// Ruta de comprobación de salud del servidor
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date(), ...(process.env.APP_REVISION ? { revision: process.env.APP_REVISION } : {}) });
});

// Servir frontend compilado en producción (si el directorio dist existe)
const frontendDistPath = path.join(__dirname, '../../frontend/dist');
if (fs.existsSync(frontendDistPath)) {
  app.use(express.static(frontendDistPath, {
    setHeaders: (res, filePath) => {
      const base = path.basename(filePath);
      if (base === 'index.html' || base === 'sw.js' || base === 'version.json') {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      }
    }
  }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path === '/health') return next();
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(path.join(frontendDistPath, 'index.html'));
  });
}

// Evita respuestas con detalles internos ante peticiones malformadas o cargas inválidas.
app.use((err, req, res, next) => {
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'El archivo excede el límite permitido de 5 MB' });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'La solicitud excede el tamaño permitido' });
  }
  if (err?.message === 'Origen no autorizado por CORS') {
    return res.status(403).json({ error: 'Origen no autorizado' });
  }
  if (err?.message === 'Sólo se permiten archivos .xlsx' || err?.message === 'Sólo se permiten archivos .csv') {
    return res.status(400).json({ error: err.message });
  }
  if (err?.message === 'Sólo se permiten archivos JSON de auditoría') {
    return res.status(400).json({ error: err.message });
  }
  console.error('Error no controlado:', err);
  return res.status(500).json({ error: 'Error interno del servidor' });
});

// Instalación explícita sobre un esquema vacío. El arranque normal sólo aplica
// las migraciones de seguridad y nunca ejecuta reparaciones de datos históricos.
async function initDatabase() {
  try {
    // 1. Crear tabla de usuarios
    await pool.query(`
      CREATE TABLE IF NOT EXISTS usuarios (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(100) NOT NULL,
        username VARCHAR(50) UNIQUE NOT NULL,
        email VARCHAR(150),
        password_hash VARCHAR(255) NOT NULL,
        role VARCHAR(20) DEFAULT 'admin',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await pool.query(`
      ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS email VARCHAR(150);
    `);

    // 2. Crear tabla de empleados
    await pool.query(`
      CREATE TABLE IF NOT EXISTS empleados (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(150) NOT NULL,
        no_empleado VARCHAR(50),
        empresa VARCHAR(100),
        area VARCHAR(100),
        puesto VARCHAR(100),
        email VARCHAR(100),
        role VARCHAR(20) NOT NULL DEFAULT 'cliente',
        estado VARCHAR(20) DEFAULT 'activo',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await pool.query(`
      ALTER TABLE empleados ADD COLUMN IF NOT EXISTS role VARCHAR(20) NOT NULL DEFAULT 'cliente';
      ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS empleado_id INT REFERENCES empleados(id) ON DELETE SET NULL;
      ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS pin_hash VARCHAR(255);
      CREATE UNIQUE INDEX IF NOT EXISTS usuarios_cliente_empleado_unique
        ON usuarios (empleado_id) WHERE role = 'cliente' AND empleado_id IS NOT NULL;
    `);

    // Aplicar la revocación antes de aceptar peticiones. Si falla, el arranque
    // se cancela; nunca se ofrecen sesiones sin el contador y su trigger.
    await applySecurityMigrations(pool);

    // 3. Crear tabla de estados de equipo
    await pool.query(`
      CREATE TABLE IF NOT EXISTS estados_equipo (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(50) UNIQUE NOT NULL,
        descripcion TEXT
      );
    `);

    await pool.query(`
      INSERT INTO estados_equipo (id, nombre, descripcion) VALUES
      (1, 'Resguardo', 'Equipo en resguardo sin personal asignado'),
      (2, 'Asignado', 'Equipo actualmente asignado a un empleado'),
      (3, 'Mantenimiento', 'Equipo en proceso de mantenimiento o reparación'),
      (4, 'Baja', 'Equipo dado de baja')
      ON CONFLICT DO NOTHING;
    `);

    // 3.5. Crear tablas de catálogos y tipos de equipo
    await pool.query(`
      CREATE TABLE IF NOT EXISTS tipos_equipo (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(100) UNIQUE NOT NULL,
        descripcion TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS catalogos_empresas (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(100) UNIQUE NOT NULL,
        acronimo VARCHAR(3) UNIQUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS catalogos_bases (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(100) UNIQUE NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS catalogos_areas (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(100) UNIQUE NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // El nombre completo se usa para personal; el acrónimo de tres letras para equipos.
    await pool.query(`
      ALTER TABLE catalogos_empresas ADD COLUMN IF NOT EXISTS acronimo VARCHAR(3);
      CREATE UNIQUE INDEX IF NOT EXISTS catalogos_empresas_acronimo_unique
        ON catalogos_empresas (acronimo) WHERE acronimo IS NOT NULL;
      UPDATE catalogos_empresas
      SET acronimo = 'ITZ'
      WHERE id = (
        SELECT id FROM catalogos_empresas
        WHERE UPPER(TRIM(nombre)) = 'ITZ OIL & GAS' AND acronimo IS NULL
        ORDER BY id LIMIT 1
      )
      AND NOT EXISTS (SELECT 1 FROM catalogos_empresas WHERE acronimo = 'ITZ');
    `);

    await pool.query(`
      INSERT INTO tipos_equipo (id, nombre, descripcion) VALUES
      (1, 'Equipo de Cómputo', 'Computadoras de escritorio, laptops y All-in-One'),
      (2, 'Impresora / Multifuncional', 'Impresoras térmicas, inyección, láser y multifuncionales'),
      (3, 'Monitor / Pantalla', 'Monitores y pantallas de visualización'),
      (4, 'Redes y Comunicaciones', 'Routers, switches, access points y modems'),
      (5, 'Periféricos y Accesorios', 'Teclados, mouse, dockstations, cámaras'),
      (6, 'Servidor / Almacenamiento', 'Servidores físicos, NAS y almacenamiento'),
      (7, 'Movilidad / Smartphone / Tablet', 'Celulares corporativos y tablets'),
      (8, 'No Break / UPS', 'Sistemas de energía ininterrumpida'),
      (9, 'Vigilancia', 'Cámaras, NVR y dispositivos de seguridad')
      ON CONFLICT (id) DO NOTHING;
    `);

    // 3.8. Crear tabla principal de equipos si no existe
    await pool.query(`
      CREATE TABLE IF NOT EXISTS equipos (
        id SERIAL PRIMARY KEY,
        item INT,
        personal_asignado VARCHAR(150),
        empleado_id INT REFERENCES empleados(id) ON DELETE SET NULL,
        estado_id INT REFERENCES estados_equipo(id) DEFAULT 1,
        tipo_equipo_id INT REFERENCES tipos_equipo(id) DEFAULT 1,
        empresa VARCHAR(100),
        ciudad VARCHAR(100),
        area VARCHAR(100),
        hostname VARCHAR(100),
        marca VARCHAR(100),
        modelo VARCHAR(100),
        serial VARCHAR(100) UNIQUE,
        so VARCHAR(100),
        cpu VARCHAR(150),
        ram_capacidad VARCHAR(50),
        disco_capacidad VARCHAR(50),
        gpu_tipo VARCHAR(50),
        gpu_modelo VARCHAR(100),
        estado_fisico VARCHAR(100),
        mac_wifi VARCHAR(50),
        bitlocker_habilitado BOOLEAN DEFAULT FALSE,
        bitlocker_identificador VARCHAR(100),
        bitlocker_clave TEXT,
        especificaciones_extra JSONB DEFAULT '{}',
        uso_recomendado TEXT,
        observaciones TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 4. Migración de columnas en equipos
    await pool.query(`
      ALTER TABLE equipos ADD COLUMN IF NOT EXISTS empleado_id INT REFERENCES empleados(id) ON DELETE SET NULL;
      ALTER TABLE equipos ADD COLUMN IF NOT EXISTS estado_id INT REFERENCES estados_equipo(id) DEFAULT 1;
      ALTER TABLE equipos ADD COLUMN IF NOT EXISTS tipo_equipo_id INT REFERENCES tipos_equipo(id) DEFAULT 1;
      ALTER TABLE equipos ADD COLUMN IF NOT EXISTS especificaciones_extra JSONB DEFAULT '{}';
      ALTER TABLE equipos ADD COLUMN IF NOT EXISTS bitlocker_habilitado BOOLEAN DEFAULT FALSE;
      ALTER TABLE equipos ADD COLUMN IF NOT EXISTS bitlocker_identificador VARCHAR(100);
      ALTER TABLE equipos ADD COLUMN IF NOT EXISTS bitlocker_clave TEXT;
      ALTER TABLE equipos ADD COLUMN IF NOT EXISTS uuid_hardware VARCHAR(64);
      CREATE UNIQUE INDEX IF NOT EXISTS equipos_uuid_hardware_unique
        ON equipos (LOWER(uuid_hardware)) WHERE uuid_hardware IS NOT NULL AND TRIM(uuid_hardware) <> '';
      UPDATE equipos SET tipo_equipo_id = 1 WHERE tipo_equipo_id IS NULL;
    `);

    await pool.query(`
      SELECT setval(pg_get_serial_sequence('estados_equipo', 'id'), COALESCE(MAX(id), 1), true)
      FROM estados_equipo;
      INSERT INTO estados_equipo (nombre, descripcion)
      VALUES ('Por validar', 'Equipo detectado por auditoría automática pendiente de revisión administrativa')
      ON CONFLICT (nombre) DO NOTHING;
      CREATE TABLE IF NOT EXISTS equipos_auditorias (
        id BIGSERIAL PRIMARY KEY,
        equipo_id INT REFERENCES equipos(id) ON DELETE SET NULL,
        source_hash VARCHAR(64) NOT NULL UNIQUE,
        uuid_hardware VARCHAR(64),
        numero_serie VARCHAR(100),
        hostname VARCHAR(100),
        fecha_recoleccion TIMESTAMPTZ,
        metodo_coincidencia VARCHAR(20),
        origen_archivo VARCHAR(255),
        general_json JSONB NOT NULL,
        inventario_json JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS equipos_auditorias_equipo_fecha_idx
        ON equipos_auditorias (equipo_id, fecha_recoleccion DESC);
      CREATE INDEX IF NOT EXISTS equipos_auditorias_uuid_idx
        ON equipos_auditorias (LOWER(uuid_hardware));
    `);

    // Cada categoría posee una tabla de detalle propia. Los atributos se definen
    // desde Catálogos y nunca se interpolan sin validación en las rutas.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS atributos_tipo_equipo (
        id SERIAL PRIMARY KEY,
        tipo_equipo_id INT NOT NULL REFERENCES tipos_equipo(id) ON DELETE CASCADE,
        nombre VARCHAR(100) NOT NULL,
        clave VARCHAR(50) NOT NULL,
        tipo VARCHAR(20) NOT NULL DEFAULT 'texto',
        requerido BOOLEAN NOT NULL DEFAULT FALSE,
        orden INT NOT NULL DEFAULT 0,
        UNIQUE (tipo_equipo_id, clave)
      );
    `);
    for (const [tipoId, atributos] of Object.entries(DEFAULT_CATEGORY_ATTRIBUTES)) {
      for (const [orden, atributo] of atributos.entries()) {
        await pool.query(`
          INSERT INTO atributos_tipo_equipo (tipo_equipo_id, nombre, clave, tipo, requerido, orden)
          VALUES ($1, $2, $3, $4, FALSE, $5)
          ON CONFLICT (tipo_equipo_id, clave) DO NOTHING
        `, [tipoId, atributo.nombre, atributo.clave, atributo.tipo, orden]);
      }
    }
    const tiposExistentes = await pool.query('SELECT id FROM tipos_equipo');
    for (const tipo of tiposExistentes.rows) {
      const atributos = await pool.query(
        'SELECT nombre, clave, tipo, requerido FROM atributos_tipo_equipo WHERE tipo_equipo_id = $1 ORDER BY orden', [tipo.id]
      );
      await createDetailTable(pool, tipo.id, atributos.rows);
    }

    // Las empresas se cargan desde el catálogo canónico. No inferir altas de
    // empresas desde valores libres de empleados/equipos: estos campos también
    // contienen acrónimos y nombres históricos.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS catalogos_empresas_alias (
        alias_key TEXT PRIMARY KEY,
        alias TEXT NOT NULL,
        empresa_id INT NOT NULL REFERENCES catalogos_empresas(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      INSERT INTO catalogos_empresas (nombre, acronimo)
      SELECT v.nombre, v.acronimo
      FROM (VALUES
        ('AGROKOOL', 'AGR'),
        ('AQUARIO TRANSPORTES ESPECIALIZADOS', 'AQR'),
        ('ASPROMEX', 'ASP'),
        ('BALAM INSPECCIONES', 'BLM'),
        ('ITZ OIL & GAS', 'ITZ'),
        ('MCCLICK OILFIELD SERVICES', 'MOS')
      ) AS v(nombre, acronimo)
      WHERE NOT EXISTS (
        SELECT 1 FROM catalogos_empresas ce
        WHERE lower(trim(ce.nombre)) = lower(trim(v.nombre))
           OR upper(trim(COALESCE(ce.acronimo, ''))) = v.acronimo
      )
      ON CONFLICT DO NOTHING;

      WITH aliases(alias_key, alias, acronimo, company_name) AS (VALUES
        ('agr','AGR','AGR','AGROKOOL'),('agrokool','AGROKOOL','AGR','AGROKOOL'),
        ('aqr','AQR','AQR','AQUARIO TRANSPORTES ESPECIALIZADOS'),
        ('aquario','AQUARIO','AQR','AQUARIO TRANSPORTES ESPECIALIZADOS'),
        ('aqurio transportes especializados','AQURIO TRANSPORTES ESPECIALIZADOS','AQR','AQUARIO TRANSPORTES ESPECIALIZADOS'),
        ('aquario transportes especializados','AQUARIO TRANSPORTES ESPECIALIZADOS','AQR','AQUARIO TRANSPORTES ESPECIALIZADOS'),
        ('asp','ASP','ASP','ASPROMEX'),('aspromex','ASPROMEX','ASP','ASPROMEX'),
        ('bal','BAL','BLM','BALAM INSPECCIONES'),('blm','BLM','BLM','BALAM INSPECCIONES'),
        ('balam inspecciones','BALAM INSPECCIONES','BLM','BALAM INSPECCIONES'),
        ('itz','ITZ','ITZ','ITZ OIL & GAS'),('itz oil & gas','ITZ OIL & GAS','ITZ','ITZ OIL & GAS'),
        ('itzamna','ITZAMNA','ITZ','ITZ OIL & GAS'),('itzamna oil & gas','ITZAMNA OIL & GAS','ITZ','ITZ OIL & GAS'),
        ('mos','MOS','MOS','MCCLICK OILFIELD SERVICES'),
        ('macclick','MACCLICK','MOS','MCCLICK OILFIELD SERVICES'),
        ('mcclick','MCCLICK','MOS','MCCLICK OILFIELD SERVICES'),
        ('macclick oilfield services','MACCLICK OILFIELD SERVICES','MOS','MCCLICK OILFIELD SERVICES'),
        ('mcclick oilfield servicies','MCCLICK OILFIELD SERVICIES','MOS','MCCLICK OILFIELD SERVICES'),
        ('mcclick oilfield services','MCCLICK OILFIELD SERVICES','MOS','MCCLICK OILFIELD SERVICES'),
        ('dht','DHT',NULL,'DHT')
      )
      INSERT INTO catalogos_empresas_alias (alias_key, alias, empresa_id)
      SELECT a.alias_key, a.alias, ce.id
      FROM aliases a
      JOIN catalogos_empresas ce
        ON ce.acronimo = a.acronimo OR lower(trim(ce.nombre)) = lower(trim(a.company_name))
      ON CONFLICT (alias_key) DO UPDATE SET alias = EXCLUDED.alias, empresa_id = EXCLUDED.empresa_id;

      ALTER TABLE empleados ADD COLUMN IF NOT EXISTS empresa_id INT;
      ALTER TABLE equipos ADD COLUMN IF NOT EXISTS empresa_id INT;

      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'empleados'::regclass AND conname = 'empleados_empresa_id_fkey') THEN
          ALTER TABLE empleados ADD CONSTRAINT empleados_empresa_id_fkey
            FOREIGN KEY (empresa_id) REFERENCES catalogos_empresas(id) ON DELETE RESTRICT;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'equipos'::regclass AND conname = 'equipos_empresa_id_fkey') THEN
          ALTER TABLE equipos ADD CONSTRAINT equipos_empresa_id_fkey
            FOREIGN KEY (empresa_id) REFERENCES catalogos_empresas(id) ON DELETE RESTRICT;
        END IF;
      END $$;

      UPDATE empleados e SET empresa_id = a.empresa_id
      FROM catalogos_empresas_alias a
      WHERE e.empresa_id IS NULL
        AND nullif(trim(e.empresa),'') IS NOT NULL
        AND a.alias_key = lower(regexp_replace(trim(e.empresa), '\\s+', ' ', 'g'));
      UPDATE equipos q SET empresa_id = a.empresa_id
      FROM catalogos_empresas_alias a
      WHERE q.empresa_id IS NULL
        AND nullif(trim(q.empresa),'') IS NOT NULL
        AND a.alias_key = lower(regexp_replace(trim(q.empresa), '\\s+', ' ', 'g'));

      CREATE INDEX IF NOT EXISTS idx_empleados_empresa_id ON empleados(empresa_id);
      CREATE INDEX IF NOT EXISTS idx_equipos_empresa_id ON equipos(empresa_id);

      CREATE OR REPLACE FUNCTION sync_empresa_texto_legacy() RETURNS trigger
      LANGUAGE plpgsql AS $sync_empresa$
      DECLARE
        v_empresa_id INT;
        v_nombre TEXT;
        v_acronimo TEXT;
        v_key TEXT;
      BEGIN
        v_key := lower(regexp_replace(trim(COALESCE(NEW.empresa,'')), '\\s+', ' ', 'g'));
        IF NEW.empresa_id IS NULL AND v_key <> '' THEN
          SELECT empresa_id INTO v_empresa_id FROM catalogos_empresas_alias WHERE alias_key = v_key;
          IF v_empresa_id IS NULL THEN RAISE EXCEPTION 'Empresa no reconocida: %', NEW.empresa; END IF;
          NEW.empresa_id := v_empresa_id;
          SELECT nombre, acronimo INTO v_nombre, v_acronimo FROM catalogos_empresas WHERE id = v_empresa_id;
          IF TG_TABLE_NAME = 'empleados' THEN NEW.empresa := v_nombre;
          ELSE NEW.empresa := COALESCE(v_acronimo, v_nombre); END IF;
        ELSIF NEW.empresa_id IS NOT NULL THEN
          SELECT nombre, acronimo INTO v_nombre, v_acronimo FROM catalogos_empresas WHERE id = NEW.empresa_id;
          IF v_nombre IS NULL THEN RAISE EXCEPTION 'empresa_id % no existe', NEW.empresa_id; END IF;
          IF v_key <> '' THEN
            SELECT empresa_id INTO v_empresa_id FROM catalogos_empresas_alias WHERE alias_key = v_key;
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
      END $sync_empresa$;

      DROP TRIGGER IF EXISTS trg_empleados_sync_empresa ON empleados;
      CREATE TRIGGER trg_empleados_sync_empresa
        BEFORE INSERT OR UPDATE OF empresa, empresa_id ON empleados
        FOR EACH ROW EXECUTE FUNCTION sync_empresa_texto_legacy();
      DROP TRIGGER IF EXISTS trg_equipos_sync_empresa ON equipos;
      CREATE TRIGGER trg_equipos_sync_empresa
        BEFORE INSERT OR UPDATE OF empresa, empresa_id ON equipos
        FOR EACH ROW EXECUTE FUNCTION sync_empresa_texto_legacy();

      INSERT INTO catalogos_bases (nombre)
      SELECT DISTINCT TRIM(ciudad) FROM equipos
      WHERE ciudad IS NOT NULL AND TRIM(ciudad) != ''
      ON CONFLICT (nombre) DO NOTHING;

      INSERT INTO catalogos_areas (nombre)
      SELECT DISTINCT TRIM(area) FROM (
        SELECT area FROM equipos WHERE area IS NOT NULL AND TRIM(area) != ''
        UNION
        SELECT area FROM empleados WHERE area IS NOT NULL AND TRIM(area) != ''
      ) sub
      ON CONFLICT (nombre) DO NOTHING;
    `);

    // 5. Crear tabla de mantenimientos si no existe
    await pool.query(`
      CREATE TABLE IF NOT EXISTS mantenimientos (
        id SERIAL PRIMARY KEY,
        equipo_id INT REFERENCES equipos(id) ON DELETE CASCADE,
        tipo_mantenimiento VARCHAR(20) NOT NULL,
        estado VARCHAR(20) NOT NULL DEFAULT 'programado',
        fecha_programada DATE,
        fecha_realizado TIMESTAMP,
        turno VARCHAR(50),
        empleado_responsable VARCHAR(150),
        area_responsable VARCHAR(100),
        tecnico_nombre VARCHAR(100),
        tecnico_no_empleado VARCHAR(50),
        obs_procesador TEXT,
        obs_ram TEXT,
        obs_storage TEXT,
        obs_cargador TEXT,
        observaciones_equipo TEXT,
        trabajo_realizado TEXT,
        material_utilizado TEXT,
        imagenes_evidencia JSONB DEFAULT '[]',
        firma_responsable TEXT,
        firma_tecnico TEXT,
        hora_programada VARCHAR(20) DEFAULT 'Pendiente',
        codigo_formato VARCHAR(50) DEFAULT 'R2PTI1',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await pool.query(`
      ALTER TABLE mantenimientos ADD COLUMN IF NOT EXISTS hora_programada VARCHAR(20) DEFAULT 'Pendiente';
      ALTER TABLE mantenimientos ADD COLUMN IF NOT EXISTS checklist_estado JSONB;
      ALTER TABLE mantenimientos ADD COLUMN IF NOT EXISTS confirmacion_usuario VARCHAR(30);
      ALTER TABLE mantenimientos ADD COLUMN IF NOT EXISTS confirmacion_token VARCHAR(128);
      ALTER TABLE mantenimientos ADD COLUMN IF NOT EXISTS confirmado_at TIMESTAMP;
      ALTER TABLE mantenimientos ADD COLUMN IF NOT EXISTS correo_confirmacion_enviado BOOLEAN DEFAULT FALSE;
    `);
    await mantenimientosRoutes.ensureProgramaAnualTables(pool);

    // 6. Crear tabla asignaciones y tabla historial_asignaciones
    await pool.query(`
      CREATE TABLE IF NOT EXISTS asignaciones (
        id SERIAL PRIMARY KEY,
        equipo_id INT REFERENCES equipos(id) ON DELETE CASCADE,
        empleado_id INT REFERENCES empleados(id) ON DELETE SET NULL,
        tipo_movimiento VARCHAR(30) NOT NULL,
        motivo TEXT,
        fecha_movimiento TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        usuario_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
        observaciones TEXT,
        firma_empleado TEXT,
        firma_ti TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS historial_asignaciones (
        id SERIAL PRIMARY KEY,
        equipo_id INT REFERENCES equipos(id) ON DELETE CASCADE,
        empleado_id INT REFERENCES empleados(id) ON DELETE SET NULL,
        tipo_movimiento VARCHAR(30) NOT NULL,
        motivo TEXT,
        fecha_movimiento TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        usuario_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
        observaciones TEXT,
        firma_empleado TEXT,
        firma_ti TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS salidas_equipos (
        id SERIAL PRIMARY KEY,
        codigo_formato VARCHAR(50) DEFAULT 'R1PTI3',
        requisicion VARCHAR(100),
        lugar_emision VARCHAR(150) DEFAULT 'san Francisco de Campeche, Campeche',
        fecha_solicitud DATE DEFAULT CURRENT_DATE,
        tipo_solicitud VARCHAR(20) DEFAULT 'temporal',
        solicitante_nombre VARCHAR(150),
        solicitante_email VARCHAR(150),
        solicitante_puesto VARCHAR(100),
        departamento VARCHAR(100),
        jefe_inmediato VARCHAR(150),
        fecha_inicio DATE DEFAULT CURRENT_DATE,
        fecha_termino DATE,
        direccion_resguardo TEXT,
        observaciones TEXT,
        equipos_json JSONB DEFAULT '[]',
        equipo_id INT REFERENCES equipos(id) ON DELETE SET NULL,
        empleado_id INT REFERENCES empleados(id) ON DELETE SET NULL,
        firma_empleado TEXT,
        firma_jefe TEXT,
        firma_ti TEXT,
        estado VARCHAR(20) DEFAULT 'activo',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 6.2. Crear tabla solicitudes_m365 si no existe
    await pool.query(`
      CREATE TABLE IF NOT EXISTS solicitudes_m365 (
        id SERIAL PRIMARY KEY,
        codigo_formato VARCHAR(50) DEFAULT 'R1TI4',
        no_orden VARCHAR(50),
        fecha_solicitud DATE DEFAULT CURRENT_DATE,
        solicitante_id INT REFERENCES empleados(id) ON DELETE SET NULL,
        solicitante_nombre VARCHAR(150),
        area_solicitante VARCHAR(100),
        solicitante_email VARCHAR(150),
        nombre_proyecto VARCHAR(150) DEFAULT 'ITZ OIL & GAS',
        tipo_licencia VARCHAR(100) DEFAULT 'Microsoft Business Standard',
        empleado_id INT REFERENCES empleados(id) ON DELETE SET NULL,
        nombre_completo VARCHAR(150),
        puesto VARCHAR(100),
        departamento VARCHAR(100),
        correo_sugerido VARCHAR(150),
        jefe_directo VARCHAR(150),
        ciudad VARCHAR(150) DEFAULT 'San Francisco de Campeche, campeche',
        telefono_empresa VARCHAR(50),
        firma_solicitante TEXT,
        firma_empleado TEXT,
        firma_ti TEXT,
        coordinador_ti VARCHAR(150) DEFAULT 'Alejandro del Carmen Huchin Aban',
        estado VARCHAR(20) DEFAULT 'activo',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 6.3. Crear tabla bajas_equipos si no existe
    await pool.query(`
      CREATE TABLE IF NOT EXISTS bajas_equipos (
        id SERIAL PRIMARY KEY,
        codigo_formato VARCHAR(50) DEFAULT 'R3PTI1',
        equipo_id INT REFERENCES equipos(id) ON DELETE CASCADE,
        motivo VARCHAR(200) NOT NULL,
        observaciones TEXT,
        imagenes_evidencia JSONB DEFAULT '[]',
        solicitante_nombre VARCHAR(150),
        solicitante_cargo VARCHAR(100),
        firma_solicita TEXT,
        autoriza_nombre VARCHAR(150),
        autoriza_cargo VARCHAR(100),
        firma_autoriza TEXT NOT NULL,
        ciudad VARCHAR(150) DEFAULT 'San Francisco de Campeche, Campeche',
        fecha_baja TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 6.4. Crear tablas de insumos y recetas si no existen
    await pool.query(`
      CREATE TABLE IF NOT EXISTS insumos (
        id SERIAL PRIMARY KEY,
        codigo VARCHAR(50) UNIQUE NOT NULL,
        nombre VARCHAR(150) NOT NULL,
        descripcion TEXT,
        categoria VARCHAR(100) DEFAULT 'General',
        unidad_medida VARCHAR(50) DEFAULT 'Pza',
        presentacion NUMERIC(10,2) DEFAULT 1.00,
        stock_actual NUMERIC(10,2) DEFAULT 0.00,
        stock_minimo NUMERIC(10,2) DEFAULT 1.00,
        estado VARCHAR(20) DEFAULT 'activo',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS recetas_mantenimiento (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(150) NOT NULL,
        tipo_mantenimiento VARCHAR(50) NOT NULL,
        descripcion TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS receta_insumos (
        id SERIAL PRIMARY KEY,
        receta_id INT REFERENCES recetas_mantenimiento(id) ON DELETE CASCADE,
        insumo_id INT REFERENCES insumos(id) ON DELETE CASCADE,
        cantidad NUMERIC(10,2) NOT NULL DEFAULT 1.00
      );

      CREATE TABLE IF NOT EXISTS mantenimiento_insumos (
        id SERIAL PRIMARY KEY,
        mantenimiento_id INT REFERENCES mantenimientos(id) ON DELETE CASCADE,
        insumo_id INT REFERENCES insumos(id) ON DELETE RESTRICT,
        cantidad NUMERIC(10,2) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS movimientos_insumos (
        id SERIAL PRIMARY KEY,
        insumo_id INT REFERENCES insumos(id) ON DELETE CASCADE,
        tipo_movimiento VARCHAR(30) NOT NULL,
        cantidad NUMERIC(10,2) NOT NULL,
        mantenimiento_id INT REFERENCES mantenimientos(id) ON DELETE SET NULL,
        usuario_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
        motivo TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS centros_stock (
        id VARCHAR(10) PRIMARY KEY,
        nombre VARCHAR(100) UNIQUE NOT NULL,
        activo BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO centros_stock (id, nombre) VALUES ('PERU', 'Base Perú'), ('YL', 'Base YL')
      ON CONFLICT (id) DO UPDATE SET nombre = EXCLUDED.nombre;
      CREATE TABLE IF NOT EXISTS stock_insumos_centros (
        insumo_id INT NOT NULL REFERENCES insumos(id) ON DELETE CASCADE,
        centro_stock_id VARCHAR(10) NOT NULL REFERENCES centros_stock(id),
        stock_actual NUMERIC(10,2) NOT NULL DEFAULT 0,
        stock_minimo NUMERIC(10,2) NOT NULL DEFAULT 1,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (insumo_id, centro_stock_id),
        CHECK (stock_actual >= 0), CHECK (stock_minimo >= 0)
      );
      ALTER TABLE movimientos_insumos ADD COLUMN IF NOT EXISTS centro_stock_id VARCHAR(10) REFERENCES centros_stock(id);
      CREATE INDEX IF NOT EXISTS idx_movimientos_insumos_centro ON movimientos_insumos (centro_stock_id, created_at DESC);
      INSERT INTO stock_insumos_centros (insumo_id, centro_stock_id, stock_actual, stock_minimo)
      SELECT id, 'PERU', COALESCE(stock_actual, 0), COALESCE(stock_minimo, 1) FROM insumos
      ON CONFLICT (insumo_id, centro_stock_id) DO NOTHING;
    `);

    // Migración idempotente de inventario: incluye bloqueo entre instancias.
    await pool.query(fs.readFileSync(path.join(__dirname, '../migrations/20261201_lotes_insumos.sql'), 'utf8'));
    const recipeMigrationClient = await pool.connect();
    try {
      await recipeMigrationClient.query('BEGIN');
      await recipeMigrationClient.query("SELECT pg_advisory_xact_lock(hashtext('recetas_versiones_v1'))");
      await recipeMigrationClient.query(fs.readFileSync(path.join(__dirname, '../migrations/20261201_recetas_versiones.sql'), 'utf8'));
      await recipeMigrationClient.query('COMMIT');
    } catch (error) {
      await recipeMigrationClient.query('ROLLBACK');
      throw error;
    } finally {
      recipeMigrationClient.release();
    }

    // 9. Crear tabla de tickets_mantenimiento
    await pool.query(`
      CREATE TABLE IF NOT EXISTS tickets_mantenimiento (
        id SERIAL PRIMARY KEY,
        folio VARCHAR(30) UNIQUE NOT NULL,
        equipo_id INT REFERENCES equipos(id) ON DELETE SET NULL,
        empleado_id INT REFERENCES empleados(id) ON DELETE SET NULL,
        solicitante_nombre VARCHAR(150) NOT NULL,
        solicitante_email VARCHAR(150),
        solicitante_telefono VARCHAR(50),
        solicitante_puesto VARCHAR(100),
        proyecto_nombre VARCHAR(150),
        numero_orden VARCHAR(30),
        area_solicitante VARCHAR(100),
        area_afectada VARCHAR(100),
        empresa VARCHAR(100),
        tipo_servicio VARCHAR(50) DEFAULT 'correctivo',
        categoria_falla VARCHAR(50) DEFAULT 'General',
        descripcion_problema TEXT NOT NULL,
        fotos_evidencia JSONB DEFAULT '[]',
        prioridad VARCHAR(20) DEFAULT 'media',
        estado VARCHAR(30) DEFAULT 'nuevo',
        supervisor_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
        supervisor_nombre VARCHAR(150),
        tecnico_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
        tecnico_nombre VARCHAR(150),
        fecha_programada_atencion TIMESTAMP,
        fecha_abierto TIMESTAMP,
        fecha_asignado TIMESTAMP,
        fecha_inicio_atencion TIMESTAMP,
        fecha_resolucion TIMESTAMP,
        motivo_rechazo TEXT,
        diagnostico_tecnico TEXT,
        solucion_tecnico TEXT,
        mantenimiento_id INT REFERENCES mantenimientos(id) ON DELETE SET NULL,
        calificacion_servicio INT,
        comentarios_cierre TEXT,
        cliente_token_hash VARCHAR(64),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_tickets_folio ON tickets_mantenimiento(folio);
      CREATE INDEX IF NOT EXISTS idx_tickets_estado ON tickets_mantenimiento(estado);
      CREATE INDEX IF NOT EXISTS idx_tickets_equipo ON tickets_mantenimiento(equipo_id);
    `);

    await pool.query(`
      ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS cliente_token_hash VARCHAR(64);
      ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS solicitante_puesto VARCHAR(100);
      ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS proyecto_nombre VARCHAR(150);
      ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS empresa_documento VARCHAR(30) DEFAULT 'ITZAMNA';
      ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS numero_orden VARCHAR(30);
      ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS fecha_abierto TIMESTAMP;
      ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS fecha_asignado TIMESTAMP;
      ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS solucion_tecnico TEXT;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS notificaciones_tickets (
        id SERIAL PRIMARY KEY,
        usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
        ticket_id INT NOT NULL REFERENCES tickets_mantenimiento(id) ON DELETE CASCADE,
        tipo VARCHAR(50) NOT NULL DEFAULT 'nuevo_ticket',
        leida BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_notificaciones_tickets_usuario
        ON notificaciones_tickets (usuario_id, leida, created_at DESC);
    `);

    await pool.query(fs.readFileSync(path.join(__dirname, '../migrations/20261204_tickets_flujo.sql'), 'utf8'));
    await pool.query(fs.readFileSync(path.join(__dirname, '../migrations/20261204_reportes_tickets.sql'), 'utf8'));
    await pool.query(fs.readFileSync(path.join(__dirname, '../migrations/20261207_tickets_area_afectada.sql'), 'utf8'));

    // Las semillas usan IDs conocidos por las reglas de estado/categoría. La
    // siguiente alta debe continuar después de esos IDs, sin colisionar con ellos.
    await pool.query(`
      SELECT setval(pg_get_serial_sequence('estados_equipo', 'id'),
        (SELECT COALESCE(MAX(id), 0) + 1 FROM estados_equipo), false);
      SELECT setval(pg_get_serial_sequence('tipos_equipo', 'id'),
        (SELECT COALESCE(MAX(id), 0) + 1 FROM tipos_equipo), false);
    `);

    // Sólo se crea la primera cuenta cuando el administrador la configura explícitamente.
    // Nunca se generan credenciales conocidas en un despliegue nuevo.
    const users = await pool.query('SELECT COUNT(*)::int AS total FROM usuarios');
    const bootstrapUsername = process.env.BOOTSTRAP_ADMIN_USERNAME;
    const bootstrapPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD;
    if (users.rows[0].total === 0 && bootstrapUsername && bootstrapPassword) {
      if (bootstrapPassword.length < 12) {
        throw new Error('BOOTSTRAP_ADMIN_PASSWORD debe tener al menos 12 caracteres');
      }
      const passwordHash = await bcrypt.hash(bootstrapPassword, 12);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const employee = await client.query(
          "INSERT INTO empleados (nombre, role, estado) VALUES ('Administrador', 'admin', 'activo') RETURNING id"
        );
        await client.query(
          "INSERT INTO usuarios (nombre, username, password_hash, role, empleado_id) VALUES ('Administrador', $1, $2, 'admin', $3)",
          [bootstrapUsername.trim(), passwordHash, employee.rows[0].id]
        );
        await client.query('COMMIT');
      } catch (bootstrapError) {
        await client.query('ROLLBACK');
        throw bootstrapError;
      } finally { client.release(); }
      console.log('Cuenta inicial de administrador creada desde variables de entorno.');
    } else if (users.rows[0].total === 0) {
      console.warn('No hay usuarios: configura BOOTSTRAP_ADMIN_USERNAME y BOOTSTRAP_ADMIN_PASSWORD para crear la cuenta inicial.');
    }
  } catch (err) {
    console.error('Error al inicializar las tablas de la base de datos:', err);
    throw err;
  }
}

async function start() {
  await initializeDatabaseForStartup(pool, initDatabase);
  // En instalaciones existentes initDatabase no se ejecuta: la columna debe existir siempre.
  await pool.query(fs.readFileSync(path.join(__dirname, '../migrations/20261228_numero_inventario.sql'), 'utf8'));
  await require('./services/ticket-workflow-migration.service').applyTicketWorkflowMigration(pool);
  const server = http.createServer(app);
  attachRemoteAgentWebSocket(server);
  server.listen(PORT, process.env.HOST || '0.0.0.0', () => {
    console.log(`Servidor Backend ejecutándose en http://localhost:${PORT}`);
  });
}

start().catch(async error => {
  console.error('No fue posible iniciar el backend:', error.code || error.message);
  await pool.end().catch(() => {});
  process.exitCode = 1;
});
