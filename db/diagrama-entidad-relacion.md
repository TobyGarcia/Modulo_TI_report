# Modelo actual de base de datos — Sistema QR

Modelo lógico consolidado a partir de `db/init.sql`, migraciones de `db/migrations/` y `backend/migrations/`, y tablas/ajustes creados por `backend/src/server.js` y servicios/rutas. Fecha de corte del código: 11-dic-2026. No es un volcado de una instancia viva: puede haber diferencias si el despliegue no ha ejecutado todo el bootstrap.

## Entidades y relaciones globales

```mermaid
erDiagram
  EMPLEADOS ||--o{ EQUIPOS : responsable_actual
  ESTADOS_EQUIPO ||--o{ EQUIPOS : estado
  TIPOS_EQUIPO ||--o{ EQUIPOS : categoria
  EMPLEADOS ||--o{ USUARIOS : cuenta
  CATALOGOS_BASES o|--o{ EMPLEADOS : base
  TIPOS_EQUIPO ||--o{ ATRIBUTOS_TIPO_EQUIPO : define
  EQUIPOS ||--o| EQUIPOS_COMPUTO : detalle
  EQUIPOS ||--o| EQUIPOS_MISCELANEOS : detalle
  EQUIPOS ||--o| EQUIPOS_CATEGORIA_N : ficha_dinamica
  ESTADOS_EQUIPO o|--o{ EQUIPOS_COMPUTO : estado
  ESTADOS_EQUIPO o|--o{ EQUIPOS_MISCELANEOS : estado
  TIPOS_EQUIPO o|--o{ EQUIPOS_MISCELANEOS : tipo
  EQUIPOS o|--o{ EQUIPOS_AUDITORIAS : auditoria
  EQUIPOS ||--o{ ASIGNACIONES : movimientos
  EMPLEADOS o|--o{ ASIGNACIONES : asignado
  USUARIOS o|--o{ ASIGNACIONES : registra
  EQUIPOS ||--o{ HISTORIAL_ASIGNACIONES : historico
  EMPLEADOS o|--o{ HISTORIAL_ASIGNACIONES : empleado
  USUARIOS o|--o{ HISTORIAL_ASIGNACIONES : usuario
  EQUIPOS o|--o{ MANTENIMIENTOS : recibe
  CENTROS_STOCK o|--o{ MANTENIMIENTOS : centro
  RECETAS_VERSIONES o|--o{ MANTENIMIENTOS : version_aplicada
  RECETAS_MANTENIMIENTO o|--o{ RECETAS_VERSIONES : versiona
  TIPOS_SERVICIO_MANTENIMIENTO o|--o{ RECETAS_MANTENIMIENTO : clasifica
  RECETAS_MANTENIMIENTO o|--o{ RECETA_INSUMOS : receta
  INSUMOS o|--o{ RECETA_INSUMOS : componente
  MANTENIMIENTOS o|--o{ MANTENIMIENTO_INSUMOS : consumo
  INSUMOS o|--o{ MANTENIMIENTO_INSUMOS : material
  INSUMOS ||--o{ STOCK_INSUMOS_CENTROS : existencias
  CENTROS_STOCK ||--o{ STOCK_INSUMOS_CENTROS : ubicacion
  INSUMOS o|--o{ LOTES_INSUMOS : lote
  CENTROS_STOCK ||--o{ LOTES_INSUMOS : almacena
  MANTENIMIENTO_INSUMOS ||--o{ CONSUMO_LOTES : desglose
  LOTES_INSUMOS ||--o{ CONSUMO_LOTES : origen
  INSUMOS o|--o{ MOVIMIENTOS_INSUMOS : bitacora
  CENTROS_STOCK o|--o{ MOVIMIENTOS_INSUMOS : centro
  MANTENIMIENTOS o|--o{ MOVIMIENTOS_INSUMOS : relacionado
  USUARIOS o|--o{ MOVIMIENTOS_INSUMOS : registra
  TIPOS_EQUIPO ||--o{ PROGRAMA_MANTENIMIENTO_ANUAL : programa
  USUARIOS o|--o{ PROGRAMA_MANTENIMIENTO_ANUAL : actualiza
  USUARIOS o|--o{ PROGRAMA_MANTENIMIENTO_META : actualiza
  EQUIPOS o|--o{ TICKETS_MANTENIMIENTO : reportado
  EMPLEADOS o|--o{ TICKETS_MANTENIMIENTO : solicita
  CATALOGOS_BASES o|--o{ TICKETS_MANTENIMIENTO : base
  USUARIOS o|--o{ TICKETS_MANTENIMIENTO : supervisor
  USUARIOS o|--o{ TICKETS_MANTENIMIENTO : tecnico
  MANTENIMIENTOS o|--o{ TICKETS_MANTENIMIENTO : trabajo
  TICKETS_MANTENIMIENTO ||--o{ MENSAJES_TICKETS : conversacion
  USUARIOS o|--o{ MENSAJES_TICKETS : autor
  TICKETS_MANTENIMIENTO ||--o{ REASIGNACIONES_TICKETS : trazabilidad
  USUARIOS o|--o{ REASIGNACIONES_TICKETS : actores
  TICKETS_MANTENIMIENTO ||--o| REPORTES_TICKETS : pdf
  TICKETS_MANTENIMIENTO ||--o{ NOTIFICACIONES_TICKETS : notifica
  USUARIOS ||--o{ NOTIFICACIONES_TICKETS : destinatario
  TICKETS_MANTENIMIENTO o|--o{ TICKET_EMAIL_LOGS : correo
  EQUIPOS o|--o{ SALIDAS_EQUIPOS : amparado
  EMPLEADOS o|--o{ SALIDAS_EQUIPOS : solicitante
  EQUIPOS ||--o{ BAJAS_EQUIPOS : baja
  EMPLEADOS o|--o{ SOLICITUDES_M365 : solicitante_o_usuario
```

`||` = uno; `o|` = cero o uno; `o{` = cero o muchos. Las entidades `EQUIPOS_CATEGORIA_N` representan tablas físicas `equipos_categoria_<tipoId>` creadas dinámicamente. La relación equipos ↔ dominios de cómputo/misceláneos es por `equipo_id` PK/FK, uno a cero-o-uno; el proceso de sincronización busca mantener los dominios disjuntos.

## Campos por entidad

Convención: `PK` llave primaria, `FK` llave foránea. Se listan columnas de negocio y claves; los campos de auditoría comunes (`created_at`, `updated_at`) se indican cuando aplican. Los tipos se mantienen como en SQL, salvo omisión explícita para abreviar tablas con estructura repetitiva.

### Personas, acceso y catálogos

| Tabla | Columnas y claves |
|---|---|
| `empleados` | `id SERIAL PK`; `nombre VARCHAR(150) NOT NULL`, `no_empleado VARCHAR(50)`, `empresa_id INT FK → catalogos_empresas.id ON DELETE RESTRICT`, `empresa VARCHAR(100)` (compatibilidad temporal), `area VARCHAR(100)`, `puesto VARCHAR(100)`, `email VARCHAR(100)`, `role VARCHAR(20) NOT NULL DEFAULT 'cliente'`, `estado VARCHAR(20) DEFAULT 'activo'`, `base_id INT FK → catalogos_bases.id ON DELETE RESTRICT`; timestamps. |
| `usuarios` | `id SERIAL PK`; `nombre VARCHAR(100) NOT NULL`, `username VARCHAR(50) UNIQUE NOT NULL`, `email VARCHAR(150)`, `password_hash VARCHAR(255) NOT NULL`, `role VARCHAR(20) DEFAULT 'admin'`, `empleado_id INT FK → empleados.id ON DELETE SET NULL`, `pin_hash VARCHAR(255)`; `created_at`. Índice único parcial de `empleado_id` para rol cliente. |
| `estados_equipo` | `id SERIAL PK`; `nombre VARCHAR(50) UNIQUE NOT NULL`, `descripcion TEXT`. |
| `tipos_equipo` | `id SERIAL PK`; `nombre VARCHAR(100) UNIQUE NOT NULL`, `descripcion TEXT`; `codigo_r1pti1 VARCHAR(10)`, `seccion VARCHAR(60)`, `frecuencia VARCHAR(40)`, `orden_programa INT`; `created_at`. |
| `atributos_tipo_equipo` | `id SERIAL PK`; `tipo_equipo_id INT NOT NULL FK → tipos_equipo.id ON DELETE CASCADE`, `nombre VARCHAR(100) NOT NULL`, `clave VARCHAR(50) NOT NULL`, `tipo VARCHAR(20) NOT NULL DEFAULT 'texto'`, `requerido BOOLEAN NOT NULL DEFAULT FALSE`, `orden INT NOT NULL DEFAULT 0`; `UNIQUE(tipo_equipo_id, clave)`. |
| `catalogos_empresas` | `id SERIAL PK`; `nombre VARCHAR(100) UNIQUE NOT NULL`, `acronimo VARCHAR(3) UNIQUE parcial, CHECK NULL o 3 letras mayúsculas`; `created_at`. Fuente canónica de empresas. |
| `catalogos_empresas_alias` | `alias_key TEXT PK` (minúsculas y espacios normalizados), `alias TEXT`, `empresa_id INT FK → catalogos_empresas.id ON DELETE CASCADE`; resuelve acrónimos y variantes antiguas a una sola empresa. |
| `catalogos_bases` | `id SERIAL PK`; `nombre VARCHAR(100) UNIQUE NOT NULL`; `created_at`. |
| `catalogos_areas` | `id SERIAL PK`; `nombre VARCHAR(100) UNIQUE NOT NULL`; `created_at`. |

### Inventario y movimientos de equipo

| Tabla | Columnas y claves |
|---|---|
| `equipos` | `id SERIAL PK`; `item INT`, `personal_asignado VARCHAR(150)`, `empleado_id INT FK → empleados.id SET NULL`, `estado_id INT FK → estados_equipo.id DEFAULT 1`, `tipo_equipo_id INT FK → tipos_equipo.id DEFAULT 1`; `empresa_id INT FK → catalogos_empresas.id ON DELETE RESTRICT`, `empresa VARCHAR(100)` (compatibilidad temporal; acrónimo); ciudad/área, hostname, marca, modelo, `serial VARCHAR(100) UNIQUE`, SO/CPU/RAM/disco/GPU/MAC; BitLocker (`bitlocker_habilitado`, `bitlocker_identificador`, `bitlocker_clave`); `especificaciones_extra JSONB`, `uuid_hardware VARCHAR(64)` con índice único parcial case-insensitive, uso/observaciones; timestamps. |
| `equipos_computo` | `equipo_id INT PK/FK → equipos.id CASCADE`; `subtipo VARCHAR(50) DEFAULT 'Laptop'`; `estado_id INT FK → estados_equipo.id`; personal/empresa/ciudad/área, hostname, marca/modelo/serial, SO/CPU/RAM/disco/GPU/MAC, BitLocker, uso/observaciones; timestamps. |
| `equipos_miscelaneos` | `equipo_id INT PK/FK → equipos.id CASCADE`; `tipo_equipo_id INT FK → tipos_equipo.id`; `subtipo VARCHAR(80) DEFAULT 'Misceláneo'`; `estado_id INT FK → estados_equipo.id`; personal/empresa/ciudad/área, hostname, marca/modelo/serial, estado físico/MAC, uso/observaciones, `especificaciones_extra JSONB`; timestamps. |
| `equipos_categoria_<tipoId>` | `equipo_id INT PK/FK → equipos.id CASCADE`; columnas dinámicas derivadas de atributos del tipo (`TEXT`, `NUMERIC`, `DATE`, `BOOLEAN`); `created_at`, `updated_at`. La migración enumera categorías 1–8; el bootstrap actual crea una tabla para cada tipo existente, incluido el tipo 9. |
| `equipos_auditorias` | `id BIGSERIAL PK`; `equipo_id INT FK → equipos.id SET NULL`; `source_hash VARCHAR(64) UNIQUE NOT NULL`, `uuid_hardware VARCHAR(64)`, `numero_serie VARCHAR(100)`, `hostname VARCHAR(100)`, `fecha_recoleccion TIMESTAMPTZ`, `metodo_coincidencia VARCHAR(20)`, `origen_archivo VARCHAR(255)`, `general_json JSONB NOT NULL`, `inventario_json JSONB NOT NULL`, `created_at`. |
| `asignaciones` | `id SERIAL PK`; `equipo_id INT FK → equipos.id CASCADE`, `empleado_id INT FK → empleados.id SET NULL`, `tipo_movimiento VARCHAR(30) NOT NULL`, `motivo TEXT`, `fecha_movimiento TIMESTAMP`, `usuario_id INT FK → usuarios.id SET NULL`, observaciones/firmas; `created_at`. |
| `historial_asignaciones` | Mismas columnas y referencias que `asignaciones`; tabla histórica/compatibilidad. |
| `salidas_equipos` | `id SERIAL PK`; datos de formato/requisición/solicitante/fechas/dirección/estado; `equipos_json JSONB`; `equipo_id INT FK → equipos.id SET NULL`, `empleado_id INT FK → empleados.id SET NULL`; firmas; timestamps. |
| `bajas_equipos` | `id SERIAL PK`; `equipo_id INT FK → equipos.id CASCADE`; motivo/observaciones/evidencias JSONB, solicitante y autorizador con firmas, ciudad, `fecha_baja`; `restaurado_at`, `restaurado_por`, `motivo_restauracion`; timestamps. La migración actual permite `firma_autoriza` NULL. |
| `solicitudes_m365` | `id SERIAL PK`; formato/orden/fecha; `solicitante_id INT FK → empleados.id SET NULL`, `empleado_id INT FK → empleados.id SET NULL`; datos de licencia, persona, departamento y firmas; estado; timestamps. |

### Mantenimiento, recetas e inventario de materiales

| Tabla | Columnas y claves |
|---|---|
| `mantenimientos` | `id SERIAL PK`; `equipo_id INT FK → equipos.id CASCADE`; tipo/estado/fechas/turno/responsables/técnico; checklist de observaciones, trabajo/material, evidencias JSONB y firmas; `centro_stock_id VARCHAR(10) FK → centros_stock.id`, `receta_version_id INT FK → recetas_versiones.id`; `tarea_r1pti1 SMALLINT`; confirmación y correo; timestamps. |
| `tipos_servicio_mantenimiento` | `id SERIAL PK`; `nombre VARCHAR(150) UNIQUE NOT NULL`, `categoria VARCHAR(20) CHECK preventivo/correctivo/especializado`, `activo BOOLEAN`, `created_at`. |
| `recetas_mantenimiento` | `id SERIAL PK`; nombre/tipo/descripción; `servicio_id INT FK → tipos_servicio_mantenimiento.id SET NULL`; timestamps. |
| `recetas_versiones` | `id SERIAL PK`; `receta_id INT FK → recetas_mantenimiento.id SET NULL`, `version INT`, nombre/tipo/descripción, `insumos JSONB NOT NULL`, `servicio_nombre VARCHAR(150)`, `UNIQUE(receta_id, version)`, `created_at`. |
| `receta_insumos` | `id SERIAL PK`; `receta_id INT FK → recetas_mantenimiento.id CASCADE`, `insumo_id INT FK → insumos.id CASCADE`, `cantidad NUMERIC(10,2) NOT NULL DEFAULT 1`. |
| `insumos` | `id SERIAL PK`; `codigo VARCHAR(50) UNIQUE NOT NULL`, nombre, descripción/categoría/unidad/presentación, saldo legado `stock_actual` y `stock_minimo`, estado; timestamps. |
| `centros_stock` | `id VARCHAR(10) PK`; `nombre VARCHAR(100) UNIQUE NOT NULL`, `activo BOOLEAN`, `created_at`. |
| `stock_insumos_centros` | PK compuesta (`insumo_id`, `centro_stock_id`); ambos FK a `insumos.id CASCADE` y `centros_stock.id`; stock actual/mínimo con CHECK >= 0; `updated_at`. |
| `lotes_insumos` | `id SERIAL PK`; `insumo_id INT FK → insumos.id`, `centro_stock_id VARCHAR(10) FK → centros_stock.id`; número de lote, cantidades inicial/disponible con CHECK, costo/moneda/proveedor/caducidad; `created_at`. |
| `mantenimiento_insumos` | `id SERIAL PK`; `mantenimiento_id INT FK → mantenimientos.id CASCADE`, `insumo_id INT FK → insumos.id RESTRICT`, cantidad; `created_at`. |
| `consumo_lotes` | `id SERIAL PK`; `mantenimiento_insumo_id INT FK → mantenimiento_insumos.id CASCADE`, `lote_id INT FK → lotes_insumos.id`; cantidad/costo/moneda. |
| `movimientos_insumos` | `id SERIAL PK`; `insumo_id INT FK → insumos.id CASCADE`, tipo/cantidad, `mantenimiento_id INT FK → mantenimientos.id SET NULL`, `usuario_id INT FK → usuarios.id SET NULL`, `centro_stock_id VARCHAR(10) FK → centros_stock.id`; motivo; `created_at`. |
| `programa_mantenimiento_anual` | `id SERIAL PK`; año/base/tipo de equipo (`tipo_equipo_id FK → tipos_equipo.id CASCADE`), mes 1–12, semana 1–5, plan/real/notas, `updated_by INT FK → usuarios.id`; `UNIQUE(anio, base, tipo_equipo_id, mes, semana)`; `updated_at`. |
| `programa_mantenimiento_meta` | PK compuesta (`anio`, `base`); notas, `updated_by INT FK → usuarios.id`, `updated_at`. |
| `inventario_migraciones` | `nombre TEXT PK`; marca de migraciones de datos iniciales de inventario. |

### Mesa de ayuda

| Tabla | Columnas y claves |
|---|---|
| `tickets_mantenimiento` | `id SERIAL PK`, `folio VARCHAR(30) UNIQUE NOT NULL`; `equipo_id INT FK → equipos.id SET NULL`, `empleado_id INT FK → empleados.id SET NULL`, `base_id INT FK → catalogos_bases.id RESTRICT`, `supervisor_id` y `tecnico_id INT FK → usuarios.id SET NULL`, `mantenimiento_id INT FK → mantenimientos.id SET NULL`; solicitante/contacto/proyecto/orden/áreas/empresa; servicio/falla/descripción/evidencias/prioridad/estado; fechas de flujo; diagnóstico/solución/rechazo; calificación/cierre/token; timestamps. |
| `mensajes_tickets` | `id SERIAL PK`; `ticket_id INT FK → tickets_mantenimiento.id CASCADE`, `autor_id INT FK → usuarios.id SET NULL`; autor nombre/rol, contenido; `created_at`. |
| `reasignaciones_tickets` | `id SERIAL PK`; `ticket_id INT FK → tickets_mantenimiento.id CASCADE`; técnico anterior/nuevo y autor (`usuarios.id SET NULL`); `created_at`. |
| `reportes_tickets` | `ticket_id INT PK/FK → tickets_mantenimiento.id CASCADE`; `pdf BYTEA NOT NULL`, `created_at`. Cero o un reporte por ticket. |
| `notificaciones_tickets` | `id SERIAL PK`; `usuario_id INT NOT NULL FK → usuarios.id CASCADE`, `ticket_id INT NOT NULL FK → tickets_mantenimiento.id CASCADE`; tipo/leída/fecha. |
| `ticket_email_logs` | `id SERIAL PK`; `ticket_id INTEGER FK → tickets_mantenimiento.id CASCADE`; evento/destinatario/asunto/proveedor/estado, id del proveedor, nombre de adjunto, error; `created_at`. Se crea al inicializar el servicio de correo. |

## Notas de lectura y límites

- El diagrama muestra relaciones SQL por FK. `empleados.empresa_id` y `equipos.empresa_id` referencian el catálogo de empresas; sus campos de texto `empresa` se mantienen temporalmente por compatibilidad y se sincronizan con triggers. Otros textos como `area`, `ciudad`, solicitantes y técnicos siguen sin FK a catálogos.
- `equipos` conserva IDs maestros porque otras tablas apuntan a él. Las tablas `equipos_computo` y `equipos_miscelaneos` son extensiones 1:1; no sustituyen el registro maestro.
- La estructura de `equipos_categoria_<tipoId>` depende de `atributos_tipo_equipo` y puede variar entre instalaciones. Los campos compartidos/técnicos también se copian parcialmente en dominios nuevos de equipo durante la migración de separación.
- `recetas_versiones.insumos`, `equipos.especificaciones_extra`, `salidas_equipos.equipos_json` y evidencias son JSON, no relaciones normalizadas.
- Los archivos de `db/migrations` no son el único origen del esquema: el backend aplica migraciones en `backend/migrations` y además crea/ajusta tablas en el arranque. Para confirmar una instalación concreta hay que consultar su catálogo PostgreSQL (`information_schema`/`pg_constraint`).
