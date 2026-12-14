# Revocación de sesiones ante cambios de acceso

Implementación local del 14 de diciembre de 2026 sobre la primera integración de
seguridad (`db0b12f`), en `codex/seguridad-integrada-2026-12-14`. La fase de
credenciales quedó en `c7e066d`; esta ampliación cubre rol, estado y vínculo.

Cambiar el PIN, la contraseña, el rol o el empleado vinculado invalida los JWT
anteriores de la cuenta. Desactivar o reactivar un empleado revoca las sesiones de
todas sus cuentas vinculadas. Las siguientes peticiones protegidas reciben **401**; al iniciar
sesión con las credenciales vigentes se emite un token que vuelve a funcionar.
Las sesiones de empleados ajenos al cambio se conservan. Restaurar el rol o el
vínculo original y reactivar a la persona no restablece el acceso de ningún JWT
revocado: se exige un nuevo inicio de sesión con los permisos vigentes.

## Implementación

- `usuarios.session_version` es un contador entero positivo con valor inicial 1.
- La migración `backend/migrations/20261214_session_revocation.sql` añade el campo
  y un trigger. Cualquier cambio efectivo de `password_hash` o `pin_hash` incrementa
  el contador en la misma transacción, incluidos cambios hechos por SQL. La lógica
  cubre las rutas de Usuarios y Personal sin duplicar revocación en cada formulario.
- Ambos inicios de sesión incorporan `session_version` en el JWT firmado, usando
  la versión leída junto con la credencial que se validó. No se incluye ningún hash
  en el token ni se actualiza su versión después de validar una credencial antigua.
- El middleware comprueba el contador vigente en la consulta de cuenta que ya
  ejecutaba cada petición. No agrega una segunda consulta de autenticación.
- Una versión antigua, ausente, mal formada o diferente se rechaza. Restaurar un
  hash anterior no restaura su contador. Tampoco se permite reducirlo mediante una
  actualización ordinaria. Guardar los mismos hashes o editar metadatos no lo cambia.
- La migración es transaccional y repetible: conserva cuentas, hashes y versiones.
  El arranque la aplica antes de escuchar peticiones; si falla, no inicia la API.
- La migración adicional `backend/migrations/20261214_session_access_revocation.sql`
  incorpora dos triggers: cambios efectivos de `usuarios.role` o `empleado_id`
  incrementan el contador de esa cuenta; cambios de `empleados.role` o `estado`
  incrementan los contadores de todas sus cuentas. `IS DISTINCT FROM` detecta
  también cambios hacia o desde NULL. La reactivación vuelve a incrementar el
  contador; restaurar un valor anterior nunca lo reduce.
- Las dos migraciones son aditivas y se aplican, en ese orden, antes de arrancar.
  Repetirlas no reinicia versiones ni desactiva los nuevos triggers.
- `PUT /api/usuarios/:id` ahora guarda el rol canónico de Personal, los datos de
  la cuenta y el vínculo en una transacción. Antes sólo actualizaba el rol técnico
  e ignoraba `empleado_id`. El nuevo vínculo hereda el rol de su empleado: no
  transfiere automáticamente los permisos elevados de la persona anterior.
- Los empleados destino inexistentes, inactivos u ocupados se rechazan. También
  se rechaza pedir un rol distinto al del nuevo empleado en esa misma vinculación.
  Los bloqueos se ordenan por empleado antes de bloquear la cuenta; si su vínculo
  cambió durante la edición, se responde 409 y se revierte todo.
- La cuenta maestra `postgres` y la cuenta de quien administra permanecen
  protegidas. Una cuenta alternativa de la misma persona no permite modificar el
  rol de la cuenta maestra. Un error de guardado revierte también las revocaciones.

**Compatibilidad:** los JWT emitidos antes de incorporar `session_version` también
se rechazan. Cuando esta rama se despliegue en otro entorno, las personas con esas
sesiones tendrán que iniciar sesión nuevamente. Esta entrega no se ha desplegado.

## Pruebas ejecutadas

Node.js 22.23.2 y PostgreSQL 16 real en un contenedor desechable, sin volúmenes,
publicado sólo en loopback. Todas las cuentas y credenciales son ficticias. No se
leyeron configuraciones de producción ni se accedió por SSH o a la base del
servidor. El contenedor de prueba se eliminó al terminar.

| Escenario con API y PostgreSQL reales | Resultado |
| --- | --- |
| Contraseña cambiada desde `PUT /api/usuarios/:id` | Sesiones anteriores rechazadas; nuevo login permitido; otras cuentas conservan acceso. |
| Contraseña cambiada desde `PUT /api/empleados/:id` | Token anterior rechazado; nuevo token autorizado. |
| PIN renovado desde `POST /api/usuarios/:id/generar-pin` | Revoca JWT obtenidos tanto por PIN como por contraseña; nuevos tokens funcionan. |
| PIN renovado desde `POST /api/empleados/:id/generar-pin` | Mismo comportamiento; también se probó la creación inicial de una cuenta con PIN. |
| Contraseña de un cliente modificada | También revoca su JWT obtenido previamente con PIN. |
| Reutilización del token revocado | 401 en perfil, consulta de usuarios e intento de modificación; el registro objetivo no cambia. |
| Cambio de credenciales dentro de una transacción revertida | Se revierten hash y contador; el token original sigue válido. |
| Restauración del hash anterior después de confirmar un cambio | El token revocado sigue rechazado; nuevo login con la contraseña restaurada funciona. |
| Dos cambios concurrentes en una cuenta | El contador aumenta dos veces; el token anterior sigue rechazado. |
| Renovación mientras se está validando un PIN para login | El JWT emitido con la versión anterior no permite acceder; el PIN nuevo sí. |
| Migración repetida y tokens sin versión o con versión inválida | Datos conservados; tokens rechazados; login normal permitido. |
| Edición de metadatos o escritura de los mismos hashes | La sesión vigente conserva acceso. |
| Rol cambiado desde Personal o Usuarios y restaurado después | Los JWT de administrador y del rol intermedio siguen rechazados; el nuevo login refleja el rol vigente. |
| Desactivación por DELETE de Personal y reactivación por PUT | No hay login durante la desactivación; al reactivar, los tokens anteriores siguen respondiendo 401. |
| Desactivación/reactivación de un cliente | Revoca tanto sus sesiones por PIN como por contraseña. |
| Empleado vinculado cambiado y restaurado desde Usuarios | El token viejo no recupera acceso; la identidad nueva hereda su rol y se conservan los equipos sin reasignarlos. |
| Vínculo eliminado con NULL y restaurado | Se rechazan los JWT anteriores, incluso uno que no incluía el claim opcional de empleado. |
| Cambios directos por SQL y restauración de rol o vínculo | El contador aumenta y los JWT antiguos siguen rechazados. |
| Varias cuentas del mismo empleado | Todas se revocan al desactivar/reactivar; las de otra persona siguen funcionando. |
| Dos cambios concurrentes que restituyen rol, estado o vínculo | Regresan los valores originales, pero los JWT antiguos no recuperan acceso. |
| Guardar rol, estado y vínculo sin modificarlos | La versión y la sesión se conservan. |
| Vínculos inválidos, ocupados o con elevación implícita de rol | Rechazados sin cambios en cuentas, empleados o versiones. |
| Intentos de cliente/técnico de cambiar permisos o desactivar a terceros | 403; no cambian datos ni provocan revocaciones ajenas. |
| Intento de modificar la cuenta maestra mediante una cuenta alternativa | 403; datos y sesiones legítimas conservados. |
| Fallo real de PostgreSQL después de modificar el rol canónico | Se revierten rol, cuenta y versiones; sin cambios parciales. |
| Cambios de rol, estado y vínculo en una transacción revertida | Se conservan la identidad, las versiones y las sesiones previas. |

La integración contiene **26 escenarios de revocación**, incluidos **15 nuevos**
para esta ampliación. Resultado de la ejecución completa:
**85 pruebas de backend, 13 de frontend y compilación
aprobadas, 0 fallos y 0 pruebas omitidas**. Se conserva además la matriz anterior:
**332 peticiones no autorizadas rechazadas**, sin consultas de negocio ni
transacciones.

La aplicación web existente ya elimina su sesión cuando `/api/auth/me` responde
401/403 al verificarla; el portal del cliente también lo hace al refrescar sus
tickets. Se revisó ese código y se compiló el frontend, sin modificarlo. No se
realizó una prueba manual del navegador en esta entrega.

[Resultados de esta ejecución](security-validation-access-revocation-2026-12-14.json).
[Resultados de la fase anterior de credenciales](security-validation-session-revocation-2026-12-14.json).
Los logs completos están en `scratch/security-qa/`. Para repetir en una base
desechable, con Docker Desktop iniciado:

```powershell
npx.cmd --yes --package node@22.23.2 node qa/security-local.cjs
```

El ejecutor filtra configuraciones heredadas y sólo utiliza el contenedor que crea.
No ejecuta la inicialización completa de la aplicación sobre una base existente.

## Alcance

La revocación se comprueba al autenticar cada petición después de confirmar el
cambio de credenciales o acceso; no cancela peticiones que ya habían sido autorizadas antes
de esa confirmación. Los códigos privados de consulta de tickets son un mecanismo
independiente del JWT de sesión y conservan su comportamiento actual.

Los triggers protegen los cambios confirmados mientras esta migración está activa;
no reconstruyen eventos históricos previos a su instalación. Los demás pendientes
están en el [informe general](SEGURIDAD_LOCAL_2026-12-14.md).

El proyecto externo de inventario, los datos del servidor y el despliegue no se
modificaron. Los cambios y las migraciones permanecen en la rama local de seguridad.
