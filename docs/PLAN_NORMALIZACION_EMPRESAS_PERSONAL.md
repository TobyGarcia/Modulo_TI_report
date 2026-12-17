# Plan de normalización de empresas y personal

## Objetivo

Evitar que importaciones creen empresas duplicadas o fusionen personas incorrectamente. Este plan separa el diagnóstico, la decisión de identidad y la migración. No contiene un `UPDATE`/`DELETE` listo para producción.

## Diagnóstico confirmado en el código

- `empleados.empresa` y `equipos.empresa` guardan texto y no tienen FK al catálogo.
- Empleados usan el nombre del catálogo; equipos suelen usar el acrónimo. La UI y las rutas dependen de esa diferencia, así que no se debe reemplazar `equipos.empresa` por nombre completo con un `UPDATE` aislado.
- En el arranque, `server.js` inserta en `catalogos_empresas` cada texto distinto encontrado en empleados y equipos. Un acrónimo y el nombre de la misma compañía pueden terminar como dos catálogos.
- El seed de personal tiene personas y alias escritos dentro del SQL. La resolución por nombre/correo puede elegir un registro existente sin una identidad estable.
- El importador CSV de correo sí detecta varios nombres ambiguos y conflictos de correo; conservar y ampliar esa protección al normalizar el resto de las importaciones.

## Modelo objetivo

1. `catalogos_empresas` es la fuente canónica: un registro por compañía, nombre oficial y acrónimo único normalizado.
2. Crear `catalogos_empresas_alias` (o equivalente) con `empresa_id`, alias normalizado, origen y estado de revisión. Incluir nombres históricos, acrónimos y variantes confirmadas. Un alias debe resolver a una sola empresa.
3. Añadir `empresa_id` nullable a `empleados` y `equipos`, poblarlo solo con mapeos inequívocos y añadir FK. La migración añade triggers de compatibilidad: resuelven el texto viejo a `empresa_id`, guardan el nombre canónico en empleados y el acrónimo en equipos, y rechazan valores desconocidos. Mantener columnas de texto temporalmente mientras la aplicación se migra a joins.
4. Para empleados, usar `no_empleado` si es estable y único, o el object ID de Entra si se incorpora como identificador de origen. El correo es un atributo mutable, no una clave de identidad. Nombre normalizado sirve para sugerir coincidencias, nunca para fusionar automáticamente cuando haya más de un candidato.
5. Los valores desconocidos o ambiguos de una importación van a un reporte/cola de revisión y no crean catálogo o personas silenciosamente.

## Fases de trabajo

### Fase 1: solo lectura

Ejecutar [la auditoría previa](../db/audits/20261217_pre_sanitizacion.sql) contra una restauración aislada del respaldo. Guardar sus resultados y verificar conteos, relaciones y valores originales. Resolver con RH/TI los homónimos, cuentas compartidas/genéricas, empleados sin base y empresa DHT. No derivar decisiones de identidad solo del nombre o dominio de correo.

### Fase 2: mapeos aprobados

Preparar tablas de mapeo explícitas para empresa antigua → empresa canónica y empleado duplicado → empleado maestro. Cada fila debe conservar evidencia, decisión y revisor. No incluir el caso Luis Ocaña hasta resolverlo. Verificar que no haya dos destinos para el mismo alias ni correos compartidos no autorizados.

### Fase 3: migración de prueba

Restaurar el dump en una base aislada y ensayar una migración transaccional. Para la empresa, poblar `empresa_id` en empleados/equipos. Para fusiones de empleados, reasignar todas las FK antes de eliminar duplicados: equipos, usuarios, asignaciones, historial de asignaciones, salidas, solicitudes M365 y tickets; descubrir también referencias adicionales con el catálogo de constraints de PostgreSQL. Mantener un registro de IDs borrados y maestros elegidos. Comparar conteos y validar que ninguna referencia se pierda.

La migración preparada es [20261217_normalize_companies_and_merge_employees.sql](../db/migrations/20261217_normalize_companies_and_merge_employees.sql). Usa los 39 IDs duplicados enumerados en la guía, conserva los IDs maestros con correo/usuario y los maestros sugeridos para los registros importados, mueve sus equipos y todas las FK entrantes, y guarda un log antes de borrar las filas repetidas. También corrige empresas a seis registros canónicos y conserva DHT. El caso Luis Ocaña (141/145) sigue separado por la ambigüedad confirmada en el tenant. El respaldo tiene 0 correos de empleado repetidos; la migración agrega un índice único parcial insensible a mayúsculas/espacios. La transacción aborta si encuentra IDs ausentes, atributos incompatibles o más de una cuenta de acceso/identidad Entra para el mismo maestro.

### Fase 4: aplicación e importadores

- Cambiar el descubrimiento automático del catálogo en `server.js` por carga de catálogo canónico/migración explícita; no convertir cualquier texto visto en datos a una empresa nueva.
- Actualizar creación, edición, asignación, filtros, etiquetas y reportes para usar `empresa_id` y derivar nombre/acrónimo desde el catálogo.
- Cambiar seeds/importadores a `INSERT ... ON CONFLICT` por identificador estable y reportar filas ambiguas o no resueltas sin escribirlas.
- Importar primero en staging, mostrar altas/actualizaciones/conflictos y aplicar solo las filas válidas en una transacción.

### Fase 5: restricciones y retiro de legado

Después de resolver colisiones, añadir índices únicos sobre claves canónicas normalizadas y FK. No imponer unicidad global de correo hasta confirmar que no hay buzones compartidos. Cuando todos los consumidores lean `empresa_id`, retirar gradualmente los campos texto duplicados o convertirlos en vistas/campos derivados.

## Criterios de aceptación

- Cada equipo y empleado con empresa tiene un `empresa_id` que referencia exactamente un catálogo canónico.
- Todo alias conocido resuelve a una sola compañía; alias desconocidos y ambiguos no generan empresas automáticamente.
- Importar dos veces el mismo archivo no duplica compañías/personas ni produce cambios secundarios.
- La importación no asigna una persona por coincidencia de nombre ambigua ni cambia su identidad por correo.
- Ninguna FK a un empleado eliminado queda sin migrar; equipos, historial y usuarios conservan su relación prevista.
- La UI muestra el mismo nombre y acrónimo esperados en inventario, asignaciones, filtros y etiquetas.
- El proceso fue ensayado desde el dump en una restauración aislada y los resultados se revisaron antes de aplicarlo a producción.

## Alcance aplicado en código y límite de datos

La aplicación ya no crea empresas tomando cada texto de empleados/equipos como un catálogo distinto. Carga seis empresas canónicas, resuelve nombres antiguos y acrónimos por alias, guarda `empresa_id` y rechaza empresas desconocidas en lugar de incorporarlas silenciosamente. La importación de CSV acepta `displayName`, `userPrincipalName` y `userType` del tenant, ignora invitados, no crea empleados a partir de usuarios del directorio sin correspondencia local, y deja sin aplicar los nombres con varias cuentas Member cuando no hay UPN principal ya vinculado.

La migración está preparada, pero **no se ejecutó contra el dump**. Esta máquina no permitió iniciar un PostgreSQL aislado para restaurarlo; no se conectó a producción ni se modificó el archivo de respaldo. Primero debe ensayarse la migración en la restauración aislada y revisar sus resultados antes de aplicarla a la base activa.
