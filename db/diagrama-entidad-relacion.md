# Diagrama entidad–relación

Modelo consolidado a partir de `db/init.sql`, la inicialización de `backend/src/server.js` y las migraciones activas hasta diciembre de 2026. El diagrama muestra relaciones implementadas mediante claves foráneas; `PK` identifica la llave primaria y `FK` una llave foránea.

```mermaid
erDiagram
    CATALOGOS_BASES ||--o{ EMPLEADOS : ubica
    CATALOGOS_BASES ||--o{ TICKETS_MANTENIMIENTO : clasifica
    EMPLEADOS o|--o{ USUARIOS : cuenta
    EMPLEADOS ||--o{ EQUIPOS : responsable_actual
    ESTADOS_EQUIPO ||--o{ EQUIPOS : estado
    TIPOS_EQUIPO ||--o{ EQUIPOS : categoria
    TIPOS_EQUIPO ||--o{ ATRIBUTOS_TIPO_EQUIPO : define
    EQUIPOS ||--o| EQUIPOS_CATEGORIA : detalle_dinamico
    EQUIPOS ||--o{ EQUIPOS_AUDITORIAS : detectado_en

    EQUIPOS ||--o{ ASIGNACIONES : movimientos
    EMPLEADOS o|--o{ ASIGNACIONES : recibe
    USUARIOS o|--o{ ASIGNACIONES : registra
    EQUIPOS ||--o{ HISTORIAL_ASIGNACIONES : compatibilidad
    EMPLEADOS o|--o{ HISTORIAL_ASIGNACIONES : historico
    USUARIOS o|--o{ HISTORIAL_ASIGNACIONES : actor

    EQUIPOS o|--o{ MANTENIMIENTOS : recibe
    RECETAS_MANTENIMIENTO o|--o{ RECETAS_VERSIONES : versiona
    TIPOS_SERVICIO_MANTENIMIENTO o|--o{ RECETAS_MANTENIMIENTO : clasifica
    RECETAS_VERSIONES o|--o{ MANTENIMIENTOS : receta_aplicada
    MANTENIMIENTOS ||--o{ MANTENIMIENTO_INSUMOS : consume
    INSUMOS ||--o{ MANTENIMIENTO_INSUMOS : material
    RECETAS_MANTENIMIENTO ||--o{ RECETA_INSUMOS : componentes
    INSUMOS ||--o{ RECETA_INSUMOS : incluido

    CENTROS_STOCK ||--o{ STOCK_INSUMOS_CENTROS : almacena
    INSUMOS ||--o{ STOCK_INSUMOS_CENTROS : saldo_por_centro
    CENTROS_STOCK ||--o{ LOTES_INSUMOS : contiene
    INSUMOS ||--o{ LOTES_INSUMOS : lote_de
    MANTENIMIENTO_INSUMOS ||--o{ CONSUMO_LOTES : se_abastece_de
    LOTES_INSUMOS ||--o{ CONSUMO_LOTES : aporta
    INSUMOS ||--o{ MOVIMIENTOS_INSUMOS : bitacora
    CENTROS_STOCK o|--o{ MOVIMIENTOS_INSUMOS : centro
    MANTENIMIENTOS o|--o{ MOVIMIENTOS_INSUMOS : origen
    USUARIOS o|--o{ MOVIMIENTOS_INSUMOS : registra
    CENTROS_STOCK o|--o{ MANTENIMIENTOS : centro_de_consumo

    EQUIPOS o|--o{ TICKETS_MANTENIMIENTO : reportado
    EMPLEADOS o|--o{ TICKETS_MANTENIMIENTO : solicita
    USUARIOS o|--o{ TICKETS_MANTENIMIENTO : supervisor
    USUARIOS o|--o{ TICKETS_MANTENIMIENTO : tecnico
    MANTENIMIENTOS o|--o{ TICKETS_MANTENIMIENTO : trabajo_asociado
    TICKETS_MANTENIMIENTO ||--o{ MENSAJES_TICKETS : conversacion
    USUARIOS o|--o{ MENSAJES_TICKETS : autor
    TICKETS_MANTENIMIENTO ||--o{ REASIGNACIONES_TICKETS : cambios_tecnico
    USUARIOS o|--o{ REASIGNACIONES_TICKETS : tecnicos_y_autor
    TICKETS_MANTENIMIENTO ||--o| REPORTES_TICKETS : reporte_pdf
    TICKETS_MANTENIMIENTO ||--o{ NOTIFICACIONES_TICKETS : notifica
    USUARIOS ||--o{ NOTIFICACIONES_TICKETS : destinatario

    EQUIPOS o|--o{ SALIDAS_EQUIPOS : amparado
    EMPLEADOS o|--o{ SALIDAS_EQUIPOS : solicitante
    EQUIPOS ||--o{ BAJAS_EQUIPOS : baja
    EMPLEADOS o|--o{ SOLICITUDES_M365 : persona_vinculada
```

## Entidades y llaves principales

| Área | Entidades (llaves principales y foráneas relevantes) |
|---|---|
| Personas y acceso | `empleados (PK id, FK base_id)`; `usuarios (PK id, FK empleado_id)` |
| Inventario QR | `equipos (PK id, FK empleado_id, estado_id, tipo_equipo_id)`; `estados_equipo (PK id)`; `tipos_equipo (PK id)`; `atributos_tipo_equipo (PK id, FK tipo_equipo_id)`; tablas dinámicas `equipos_categoria_<tipoId> (PK/FK equipo_id)`; `equipos_auditorias (PK id, FK equipo_id)` |
| Asignaciones | `asignaciones (PK id, FK equipo_id, empleado_id, usuario_id)`; `historial_asignaciones (PK id, mismas FK)` —tabla de compatibilidad/histórico mantenida en paralelo— |
| Mesa de ayuda | `tickets_mantenimiento (PK id, FK equipo_id, empleado_id, base_id, supervisor_id, tecnico_id, mantenimiento_id)`; `mensajes_tickets (PK id, FK ticket_id, autor_id)`; `reasignaciones_tickets (PK id, FK ticket_id y usuarios anterior/nuevo/autor)`; `reportes_tickets (PK/FK ticket_id)`; `notificaciones_tickets (PK id, FK usuario_id, ticket_id)` |
| Mantenimiento | `mantenimientos (PK id, FK equipo_id, receta_version_id, centro_stock_id)`; `tipos_servicio_mantenimiento (PK id)`; `recetas_mantenimiento (PK id, FK servicio_id)`; `recetas_versiones (PK id, FK receta_id)`; `receta_insumos (PK id, FK receta_id, insumo_id)`; `mantenimiento_insumos (PK id, FK mantenimiento_id, insumo_id)` |
| Almacén | `insumos (PK id)`; `centros_stock (PK id)`; `stock_insumos_centros (PK/FK insumo_id + centro_stock_id)`; `lotes_insumos (PK id, FK insumo_id, centro_stock_id)`; `consumo_lotes (PK id, FK mantenimiento_insumo_id, lote_id)`; `movimientos_insumos (PK id, FK insumo_id, centro_stock_id, mantenimiento_id, usuario_id)` |
| Trámites | `salidas_equipos (PK id, FK equipo_id, empleado_id)`; `bajas_equipos (PK id, FK equipo_id)`; `solicitudes_m365 (PK id, FK solicitante_id, empleado_id)` |
| Catálogos | `catalogos_bases (PK id)`; `catalogos_empresas (PK id)`; `catalogos_areas (PK id)` |

## Cómo leerlo

- `||` significa exactamente uno, `o|` cero o uno y `o{` cero o muchos.
- El vínculo `EMPLEADOS–USUARIOS` se define por `usuarios.empleado_id`; puede haber más de una cuenta asociada a una persona, aunque existe un índice único parcial para cuentas con rol `cliente`.
- Los campos `empresa`, `area`, nombres de solicitantes, firmas, fotos/evidencias y algunas listas de equipos se conservan como texto o JSON. No son relaciones FK con catálogos.
- El detalle de equipo es una familia de tablas físicas (`equipos_categoria_1`, `equipos_categoria_2`, etc.) con una relación 1:1 por `equipo_id`. Se representa como `EQUIPOS_CATEGORIA` para evitar repetir una entidad por categoría.
- `recetas_versiones.insumos` guarda una fotografía JSON de la receta, además del enlace opcional a la receta original; `mantenimientos.receta_version_id` conserva la versión usada.
- `reportes_tickets` puede contener cero o un PDF por ticket. Las relaciones opcionales permiten conservar tickets o movimientos aunque se elimine o desvincule alguna persona, equipo o mantenimiento.
