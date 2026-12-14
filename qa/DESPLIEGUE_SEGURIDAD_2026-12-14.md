# Despliegue de seguridad en el servidor existente

Las correcciones de permisos y revocación se publican desde
`codex/seguridad-integrada-2026-12-14` sobre el último `main` comprobado.

Para conservar los datos del servidor, el proceso se arranca con
`DATABASE_INIT_MODE=security-only`. Este modo aplica exclusivamente las dos
migraciones de seguridad y omite la inicialización antigua que sincroniza roles,
crea datos y elimina empleados con nombres duplicados. Un error cancela el
arranque; no existe retorno automático al modo de inicialización completa.

El modo `bootstrap` conserva el comportamiento anterior y sólo debe utilizarse
para una instalación nueva o una migración de datos deliberada.

La entrega se prepara en un directorio independiente. Conserva el archivo de
configuración privado dentro del servidor y reutiliza la interfaz visual ya
desplegada. Se verifica el contenido del backend contra los objetos de Git y se
genera un respaldo nativo de PostgreSQL antes de activar la versión.

`APP_REVISION` identifica el commit del backend en `/health`. La versión de
`/version.json` corresponde al frontend, que se conserva sin reconstruir.

La comprobación de arranque usa un puerto limitado a `127.0.0.1` mediante `HOST`.
Las pruebas de revocación utilizan exclusivamente una base desechable local
`sistema_qr_test`, cuentas ficticias y las mismas fuentes del backend desplegado.
No cambian contraseñas, PIN, roles o vínculos de personas existentes.

Los respaldos, secretos y logs de ejecución permanecen fuera de Git. El informe
final de despliegue contendrá sólo versiones, resultados y comprobaciones de
integridad; nunca credenciales ni contenidos de la base.
