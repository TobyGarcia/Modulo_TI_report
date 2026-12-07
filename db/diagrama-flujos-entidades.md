# Diagrama visual de flujos entre entidades

Este segundo diagrama describe los procesos de negocio y los puntos donde coinciden las entidades. No es el diagrama entidad–relación; ese modelo está en [diagrama-entidad-relacion.md](./diagrama-entidad-relacion.md).

```mermaid
flowchart LR
    subgraph A[1 · Alta y ciclo del equipo]
      TE[tipos_equipo] --> AT[atributos_tipo_equipo]
      TE --> EQ[equipos]
      AT --> DET[equipos_categoria_<tipoId>]
      EQ --> DET
      EE[empleados] --> EQ
      EE --> AS[asignaciones]
      EQ --> AS
      U[usuarios · personal TI] --> AS
      AS --> HA[historial_asignaciones]
      EQ --> AUD[equipos_auditorias]
      EQ --> TR[trámites del equipo]
    end

    subgraph B[2 · Ticket y atención]
      P[empleado o solicitante] --> T[tickets_mantenimiento]
      EQ2[equipos] -. equipo opcional .-> T
      BASE[catalogos_bases] --> T
      T --> NOT[notificaciones_tickets]
      U2[usuarios · supervisor/técnico] --> T
      T --> MSG[mensajes_tickets]
      T --> REA[reasignaciones_tickets]
      T --> M[mantenimientos]
      T --> PDF[reportes_tickets · PDF]
      M --> EQ2
    end

    subgraph C[3 · Consumo y almacén]
      TS[tipos_servicio_mantenimiento] --> REC[recetas_mantenimiento]
      REC --> RV[recetas_versiones]
      REC --> RI[receta_insumos]
      I[insumos] --> RI
      RV --> M
      CS[centros_stock] --> STOCK[stock_insumos_centros]
      I --> STOCK
      CS --> LOT[lotes_insumos]
      I --> LOT
      M --> MI[mantenimiento_insumos]
      I --> MI
      MI --> CL[consumo_lotes]
      LOT --> CL
      MI --> MOV[movimientos_insumos]
      CS --> MOV
      U3[usuarios · operador] --> MOV
    end

    subgraph D[4 · Trámites administrativos]
      EQ3[equipos] --> SAL[salidas_equipos]
      EE2[empleados] --> SAL
      EQ3 --> BAJ[bajas_equipos]
      EE2 --> M365[solicitudes_m365]
    end

    T -. seguimiento técnico converge en .-> M
    M -. el consumo real se registra en .-> MI
    EQ -. persona y estado actual .-> EST[estados_equipo]
    EE -. ubicación de referencia .-> BASE
```

## En qué procesos coinciden

1. **Equipo, empleado y asignación:** `equipos.empleado_id` refleja a quién está asignado actualmente; cada cambio queda como movimiento en `asignaciones` y también se conserva en `historial_asignaciones` por compatibilidad. El estado actual se referencia desde `estados_equipo`.
2. **Ticket y mantenimiento:** el ticket puede nacer ligado a un equipo y a un empleado. El supervisor/técnico asignado son `usuarios`. Al atenderlo, el ticket puede enlazar un registro de `mantenimientos`; ese registro es el puente al trabajo realizado sobre el equipo y los insumos consumidos.
3. **Receta y existencias:** una receta propone materiales (`receta_insumos`) y su versión queda congelada en `recetas_versiones`. Al ejecutar el mantenimiento se registran cantidades reales en `mantenimiento_insumos`; esas líneas se distribuyen a lotes mediante `consumo_lotes` y generan trazabilidad en `movimientos_insumos` para el centro de stock.
4. **Trámites del activo:** salidas y bajas usan el mismo `equipos`; una salida puede incluir también a `empleados`. Las solicitudes M365 se conectan a personas, no a equipos.
5. **Auditoría de inventario:** una detección se guarda en `equipos_auditorias` y puede asociarse a un equipo existente. El registro original de datos se conserva en JSON para revisar coincidencias.

## Lectura rápida del recorrido principal

`Empleado solicita → Ticket → Asignación a técnico → Mantenimiento → Consumo de insumos/lotes → Resolución y reporte PDF → Calificación/cierre`

La conexión Ticket → Mantenimiento es opcional: puede existir un ticket sin equipo o sin mantenimiento asociado. La relación entre consumo y lotes ocurre a través de `mantenimiento_insumos` y `consumo_lotes`, no directamente desde el ticket.
