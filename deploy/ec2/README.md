# Despliegue independiente en EC2

Esta configuración usa una imagen de aplicación Node compilada y Caddy para
HTTPS. El panel está en `/admin`, la PWA de técnicos en `/tecnico` y las
etiquetas en `/scan/:id`. Comparten aplicación, API y sesión por origen: no
son contenedores ni límites de seguridad separados. Render conserva su propio
`render.yaml` y sus variables; no se modifica su configuración.

## Antes de iniciar

- Usa una base PostgreSQL exclusiva de producción, con TLS y respaldos. El
  servidor ejecuta cambios de esquema y datos al arrancar; no apuntes a la
  base de pruebas de Render. El proveedor debe aceptar conexiones desde EC2.
- Apunta un dominio propio a la IP pública estable de EC2. Caddy necesita un
  nombre apto para certificados públicos; no se garantiza un certificado para
  el hostname proporcionado por AWS. La cámara, la PWA y Teams requieren HTTPS.
- Permite TCP 80 y 443 en el grupo de seguridad y firewall. SSH debe conservar
  su regla de acceso. Comprueba antes que los puertos no los use otro servicio.
- Docker y el plugin Docker Compose deben estar instalados. No se publica el
  puerto de la API ni se instala PostgreSQL en el contenedor. La aplicación
  confía en un único salto de proxy para identificar al cliente; conserva la
  API inaccesible desde redes externas y ajusta esa configuración si cambia la
  topología de proxies.

## Configuración y arranque

Desde el directorio del repositorio en EC2:

```sh
if [ ! -e .env.ec2 ]; then
  cp .env.ec2.example .env.ec2
  chmod 600 .env.ec2
else
  echo '.env.ec2 ya existe; se conserva sin cambios.'
fi
```

Edita `.env.ec2` en el servidor con el dominio, `DATABASE_URL`, un `JWT_SECRET`
único y, para una base sin usuarios, las credenciales iniciales. Usa valores
distintos de Render. Para generar un secreto se puede utilizar
`openssl rand -hex 32`. No compartas el archivo ni ejecutes comandos que
muestren sus valores en un chat o registro. Configura opcionalmente el webhook
de Teams, orígenes CORS adicionales y la CA que indique el proveedor de BD.

```sh
docker compose --env-file .env.ec2 -f docker-compose.ec2.yml config --quiet
docker compose --env-file .env.ec2 -f docker-compose.ec2.yml up -d --build
docker compose --env-file .env.ec2 -f docker-compose.ec2.yml ps
```

Después verifica `https://TU_DOMINIO/health`, el inicio de sesión, los tres
flujos y la creación de una etiqueta QR. `/health` verifica el proceso HTTP,
no garantiza que la base de datos siga disponible. Retira las variables de
administrador inicial de `.env.ec2` una vez creada la cuenta y recrea la app.
El acceso de Teams deberá actualizarse para usar el dominio de EC2 cuando se
decida publicar esa integración.

El endpoint de QR usa `https://SITE_DOMAIN` como origen público. El generador
del frontend usa la URL configurada en el panel o el origen actual; verifica que
el navegador no conserve una URL anterior antes de imprimir etiquetas.
Instala la PWA de técnicos desde `/tecnico`. Las instalaciones anteriores que
utilizaban la identidad de supervisión deben instalarse de nuevo desde esa ruta.
Las etiquetas QR ya impresas conservan su URL original.

## Actualizaciones

Un `push` no actualiza EC2 automáticamente. Tras probar y publicar un cambio,
actualiza el repositorio del servidor y ejecuta el comando `up -d --build`
anterior. Conserva `.env.ec2` y los volúmenes `caddy_data` y `caddy_config`.
No uses `docker compose down -v`: eliminaría datos persistentes de Caddy.
El repositorio sigue incluyendo pruebas, migraciones y la configuración de
Render; `.dockerignore` evita enviarlos innecesariamente al contexto de build.
