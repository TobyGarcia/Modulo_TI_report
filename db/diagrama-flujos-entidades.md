# Mapa funcional de entidades — Sistema QR

Vista simplificada por módulos del esquema vigente en el código al 11-dic-2026. Para la lista completa de entidades, campos, llaves y cardinalidades SQL, consulta [diagrama-entidad-relacion.md](./diagrama-entidad-relacion.md).

```mermaid
flowchart TB
  subgraph PERSONAS[Personas y acceso]
    EMP[empleados]
    USR[usuarios]
    BASE[catalogos_bases]
    EMP -->|base_id| BASE
    USR -->|empleado_id| EMP
  end

  subgraph ASSET[Inventario de equipo]
    EQ[equipos · índice maestro]
    EC[equipos_computo]
    EM[equipos_miscelaneos]
    CAT[equipos_categoria_tipoId]
    TIPO[tipos_equipo]
    EST[estados_equipo]
    ATR[atributos_tipo_equipo]
    AUD[equipos_auditorias]
    EQ --> EC
    EQ --> EM
    EQ --> CAT
    TIPO --> EQ
    TIPO --> EM
    TIPO --> ATR
    EST --> EQ
    EST --> EC
    EST --> EM
    EQ --> AUD
    EMP --> EQ
  end

  subgraph LIFECYCLE[Asignación y trámites]
    ASG[asignaciones]
    HIST[historial_asignaciones]
    OUT[salidas_equipos]
    BAJA[bajas_equipos]
    M365[solicitudes_m365]
    EQ --> ASG
    EMP --> ASG
    USR --> ASG
    EQ --> HIST
    EMP --> HIST
    USR --> HIST
    EQ --> OUT
    EMP --> OUT
    EQ --> BAJA
    EMP --> M365
  end

  subgraph SERVICE[Mantenimiento y stock]
    MANT[mantenimientos]
    TSM[tipos_servicio_mantenimiento]
    REC[recetas_mantenimiento]
    RV[recetas_versiones]
    RI[receta_insumos]
    INS[insumos]
    CENT[centros_stock]
    STOCK[stock_insumos_centros]
    LOTES[lotes_insumos]
    MI[mantenimiento_insumos]
    CL[consumo_lotes]
    MOV[movimientos_insumos]
    PLAN[programa_mantenimiento_anual / meta]
    EQ --> MANT
    CENT --> MANT
    TSM --> REC
    REC --> RV
    RV --> MANT
    REC --> RI
    INS --> RI
    MANT --> MI
    INS --> MI
    INS --> STOCK
    CENT --> STOCK
    INS --> LOTES
    CENT --> LOTES
    MI --> CL
    LOTES --> CL
    INS --> MOV
    CENT --> MOV
    MANT --> MOV
    TIPO --> PLAN
    USR --> PLAN
  end

  subgraph HELP[Centro de ayuda]
    TICKET[tickets_mantenimiento]
    MSG[mensajes_tickets]
    REAS[reasignaciones_tickets]
    PDF[reportes_tickets]
    NOTIF[notificaciones_tickets]
    MAIL[ticket_email_logs]
    EQ --> TICKET
    EMP --> TICKET
    BASE --> TICKET
    MANT --> TICKET
    USR --> TICKET
    TICKET --> MSG
    USR --> MSG
    TICKET --> REAS
    USR --> REAS
    TICKET --> PDF
    TICKET --> NOTIF
    USR --> NOTIF
    TICKET --> MAIL
  end
```

## Flujos principales

1. **Alta de equipo:** `tipos_equipo` determina atributos configurables; `equipos` mantiene el identificador maestro y la ficha se complementa en su tabla de cómputo, misceláneos o de categoría.
2. **Ciclo de resguardo:** `asignaciones` registra movimientos; `historial_asignaciones` conserva el formato compatible; salidas y bajas se modelan en tablas independientes.
3. **Mantenimiento y almacén:** un mantenimiento puede consumir insumos; los consumos pueden distribuirse entre lotes y centros de stock. Las recetas versionadas guardan una fotografía JSON de materiales.
4. **Mesa de ayuda:** tickets se relacionan opcionalmente con persona, equipo, base, técnico/supervisor y mantenimiento. Mensajes, cambios de técnico, reportes PDF, notificaciones y correos son entidades relacionadas.

Las flechas de esta vista resumen relaciones. Consulta la vista ER para conocer obligatoriedad, claves y reglas `ON DELETE`.
