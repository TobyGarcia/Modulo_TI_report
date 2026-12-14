# Revocación de sesiones al cambiar PIN o contraseña

Implementación local del 14 de diciembre de 2026 sobre la primera integración de
seguridad (`db0b12f`), en `codex/seguridad-integrada-2026-12-14`.

Cambiar o renovar el PIN o la contraseña ahora invalida todos los JWT anteriores
de esa cuenta. Las siguientes peticiones protegidas reciben **401**; al iniciar
sesión con las credenciales vigentes se emite un token que vuelve a funcionar.
Las sesiones de otras cuentas se conservan.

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

La nueva integración contiene **11 escenarios de revocación**. Resultado de la
ejecución completa: **70 pruebas de backend, 13 de frontend y compilación
aprobadas, 0 fallos y 0 pruebas omitidas**. Se conserva además la matriz anterior:
**332 peticiones no autorizadas rechazadas**, sin consultas de negocio ni
transacciones.

La aplicación web existente ya elimina su sesión cuando `/api/auth/me` responde
401/403 al verificarla; el portal del cliente también lo hace al refrescar sus
tickets. Se revisó ese código y se compiló el frontend, sin modificarlo. No se
realizó una prueba manual del navegador en esta entrega.

[Resultados de esta ejecución](security-validation-session-revocation-2026-12-14.json).
Los logs completos están en `scratch/security-qa/`. Para repetir en una base
desechable, con Docker Desktop iniciado:

```powershell
npx.cmd --yes --package node@22.23.2 node qa/security-local.cjs
```

El ejecutor filtra configuraciones heredadas y sólo utiliza el contenedor que crea.
No ejecuta la inicialización completa de la aplicación sobre una base existente.

## Alcance

La revocación se comprueba al autenticar cada petición después de confirmar el
cambio de credenciales; no cancela peticiones que ya habían sido autorizadas antes
de esa confirmación. Los códigos privados de consulta de tickets son un mecanismo
independiente del JWT de sesión y conservan su comportamiento actual.

La revocación permanente por cambios exclusivamente de rol, estado o vínculo de
empleado sigue pendiente; esos cambios conservan la validación vigente de la fase
anterior. Los demás pendientes están en el [informe general](SEGURIDAD_LOCAL_2026-12-14.md).

El proyecto externo de inventario, los datos del servidor y el despliegue no se
modificaron. Los cambios y la migración permanecen en la rama local de seguridad.
