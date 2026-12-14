# Integración local de seguridad y permisos

Fecha: 14 de diciembre de 2026. Proyecto original `TobyGarcia/Modulo_TI_report`.

Las correcciones locales de `codex/fix-permisos-importador` se integraron sobre
`origin/main`, commit `2f456619e2cfb15ef6bac80dfebd8c19c28ab9d8`. La referencia de
GitHub se comprobó nuevamente al terminar la integración y seguía en ese commit.
El resultado está en la rama `codex/seguridad-integrada-2026-12-14`.

Se trabajó en un worktree independiente para conservar los cambios pendientes de
la copia principal. No se copiaron sus cambios visuales ni se retrocedió el código
de las versiones recientes. El frontend conserva exactamente el contenido del
commit base. No se accedió por SSH al servidor, no se conectó a su base de datos,
no se utilizaron sus respaldos y no se desplegó ni publicó esta rama.
El programa externo de inventario y su base de datos tampoco se modificaron.

## Problemas corregidos

| Problema | Comportamiento integrado |
| --- | --- |
| Bajas accesibles con cualquier sesión | Todas las rutas del módulo exigen administrador o supervisor, antes de consultar datos o iniciar transacciones. |
| Pases de salida accesibles con cualquier sesión | Lectura, altas, edición y eliminación exigen administrador o supervisor. |
| Historial global de asignaciones accesible para clientes | Consulta reservada a administrador, supervisor y técnico. |
| JWT que conservaban permisos de cuentas desactivadas, eliminadas o modificadas | Cada petición protegida comprueba en PostgreSQL que exista la cuenta, que el empleado siga activo y que coincidan el rol y el vínculo de empleado. Un fallo de validación de la base responde 503 y cierra el acceso. |
| Datos excesivos en los equipos del cliente | Se devuelve una lista explícita de campos de sus equipos; se excluyen claves BitLocker y firmas. La consulta usa la identidad de la sesión, no parámetros del navegador. |
| Claves de recuperación incluidas en el listado de bajas | Se elimina `bitlocker_clave` de ese listado. Esto no elimina las claves de otras funciones internas o exportaciones autorizadas. |
| PIN repetido que abría la primera cuenta coincidente | Si dos clientes activos coinciden con el PIN, no se emite token y se responde 401. Una coincidencia única conserva el acceso normal. |
| Datos de inicio de sesión de tipo inesperado | Se rechazan con 400 antes de consultar el usuario o comparar su contraseña. |
| Técnico que consultaba los correos de un ticket ajeno cambiando el ID | La ruta de correos aplica el mismo alcance por ticket que el detalle y el chat: responsable asignado o ticket nuevo de su base; administrador y supervisor conservan el acceso de supervisión. |
| Error SQL al abrir un ticket por su número | Se corrige la conversión a texto en la comparación por folio y se distingue un ID numérico válido de un folio. Se prueban ambas formas de consulta. |
| Importaciones duplicadas, ambiguas o parcialmente guardadas | El importador planifica todo el lote, reconoce hashes anteriores y contenido equivalente, rechaza identidades contradictorias y guarda todo en una transacción. Las importaciones concurrentes se serializan; un error revierte todo el lote. |
| Importación sin sincronizar la separación reciente de cómputo y misceláneos | Las tablas de dominio se sincronizan en la misma transacción que la ficha y la captura. La reversión también incluye estas tablas. |

El importador conserva asignaciones, estado administrativo e historial. En equipos
existentes sólo completa campos técnicos vacíos. La vista previa no guarda datos;
al confirmar se vuelve a comprobar la identidad con el estado vigente de la base.
Los JSON inválidos, UUID incorrectos, caracteres NUL e identidades ambiguas se
rechazan sin guardar el primer archivo del lote.

## Validación realizada

Los resultados de esta sección corresponden a la primera entrega (`db0b12f`).
La ampliación posterior de revocación de sesiones pasó **70 pruebas de backend,
13 de frontend y compilación**; véase [Revocación de sesiones](REVOCACION_SESIONES_2026-12-14.md).

Entorno: Node.js 22.23.2 y PostgreSQL 16 en un contenedor desechable, publicado sólo
en `127.0.0.1` en un puerto aleatorio. Los datos, cuentas, PIN y contraseñas son
ficticios. Los costes bcrypt reducidos presentes en las pruebas corresponden
únicamente a estas cuentas ficticias; las rutas de alta de producción conservan
su configuración.

| Comprobación | Resultado |
| --- | --- |
| Backend, incluidos PostgreSQL real y pruebas de integración HTTP | 58 aprobadas, 0 fallidas, 0 omitidas |
| Frontend | 13 aprobadas, 0 fallidas, 0 omitidas |
| Compilación de producción del frontend | Correcta |
| Matriz de permisos por HTTP en 14 módulos | 332 peticiones denegadas correctamente; 0 consultas de negocio y 0 transacciones |
| Cuentas inactivas, eliminadas, cambio de rol o de vínculo de empleado | JWT existente rechazado mientras la cuenta no cumple la validación vigente |
| JWT con firma, emisor, audiencia, algoritmo o caducidad incorrectos | Rechazados |
| Acceso por ID a conversaciones, correos y acciones sobre tickets ajenos | Rechazado; registros sin cambios |
| Acceso autorizado a tickets propios, por ID y por folio | Conservado |
| Intento de consultar tickets de otro empleado mediante parámetros | Sólo devuelve los tickets de la identidad autenticada |
| Consulta pública por folio | Exige el código privado correcto; no devuelve su hash |
| PIN único frente a PIN coincidente en dos cuentas activas | Único permitido; coincidencia ambigua rechazada sin token |
| Importación repetida, hashes históricos, formato equivalente y concurrencia | Sin equipos ni capturas duplicados en los escenarios probados |
| Error real de PostgreSQL al procesar el segundo archivo | Reversión del lote, enriquecimiento, capturas y tablas de dominio; historial conservado |
| Limpieza de la base de pruebas | Contenedor eliminado al finalizar |

La matriz cubre asignaciones, auditorías, bajas, catálogos, tablero, empleados,
equipos, insumos, M365, mantenimientos, remoto, salidas, tickets y usuarios. Prueba
llamadas directas a la API, independientemente de los botones visibles en React.
Las pruebas de alcance de tickets y clientes, revocación por estado/rol/vínculo e
importación se ejecutan además con PostgreSQL real.

Antes de corregir la ruta de correos se reprodujo un 200 para el técnico ajeno,
cuando debía responder 403. También se reprodujo `upper(integer)` al abrir el
detalle por número. Las mismas pruebas pasan después de la corrección. Los logs
de esa reproducción se conservaron sólo en `scratch/security-qa/`.

No se ejecutó en esta entrega el corpus opcional de los 21 equipos originales.
Se validaron lotes ficticios con capturas múltiples, equivalencias, conflictos,
fallos y concurrencia. No se afirma haber reimportado ni revisado datos reales.
Tampoco se realizó una revisión manual de pantallas ni una descarga del PDF del
servidor; los ensayos de reportes usan exclusivamente datos locales de prueba.

Resumen verificable: [security-validation-2026-12-14.json](security-validation-2026-12-14.json).
Logs completos de la última ejecución: `scratch/security-qa/backend.log`,
`frontend.log`, `build.log` y `report.json` (ignorados por Git).

## Cómo repetir las pruebas sin utilizar la base del servidor

Requisitos: Docker Desktop iniciado y npm disponible. Desde este worktree:

```powershell
npm.cmd ci --prefix backend --ignore-scripts --no-audit --no-fund
npm.cmd ci --prefix frontend --ignore-scripts --no-audit --no-fund
npx.cmd --yes --package node@22.23.2 node qa/security-local.cjs
```

El ejecutor no acepta una URL de base de datos: crea su propio contenedor sin
volúmenes, usuario y contraseña aleatorios, y lo elimina al terminar. Filtra las
variables heredadas de la consola; no propaga configuraciones de base de datos,
correo, Teams, SSH ni `NODE_OPTIONS`. Los procesos de prueba sólo reciben la URL
local que creó el ejecutor. No arranca el servidor de la aplicación ni sus tareas
de inicialización. Las pruebas PostgreSQL también rechazan URLs que no sean de
loopback o cuyo nombre de base no sea `sistema_qr_test`.

En GitHub Actions se agregó PostgreSQL desechable para que estas pruebas de
integración no queden omitidas por falta de una base configurada.

## Pendientes de seguridad

Esta validación acredita los escenarios descritos; no es una garantía de ausencia
de vulnerabilidades en todo el producto ni modifica la versión desplegada.

1. **Crítico: exposición histórica de datos sensibles.** La auditoría anterior
   detectó exportaciones y respaldos versionados con datos sensibles. Esta entrega
   no retira archivos del historial de Git, no cambia la visibilidad del repositorio
   y no rota claves de recuperación. Requiere una actuación independiente sobre
   repositorio y credenciales afectadas; un cambio de permisos en la aplicación
   no revoca copias de archivos ya descargados.
2. **Revocación al cambiar credenciales: corregida en local.** PIN y contraseña
   incrementan una versión de sesión y los JWT anteriores reciben 401. La migración
   y las pruebas están en [Revocación de sesiones](REVOCACION_SESIONES_2026-12-14.md).
   Sigue pendiente extender esa revocación permanente a cambios sólo de estado,
   rol o vínculo de empleado, para evitar reutilización tras restaurar esos valores.
3. **Alta: identidad del cliente y PIN.** La ambigüedad ahora se rechaza, pero la
   generación de PIN todavía no garantiza unicidad. Resolver la identidad mediante
   un identificador de empleado y PIN, o una autenticación corporativa definida
   para el proyecto original. La réplica con Entra es otra especificación.
4. **Alta: transporte y dependencias.** Revisar HTTPS de extremo a extremo y las
   dependencias de carga de archivos y otras bibliotecas. No se actualizó el árbol
   de dependencias ni se ejecutó `npm audit fix` en esta integración.
5. **Siguiente fase: permisos administrables.** El proyecto original conserva sus
   roles actuales. Los permisos configurables por pantalla y función descritos
   para la réplica todavía no están implementados en este backend.

El servidor y sus datos permanecen sin cambios. Para que estas correcciones rijan
allí hará falta una revisión y un despliegue posterior de esta rama.
