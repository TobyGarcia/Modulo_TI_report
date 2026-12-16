# 📱 Sistema de Inventario de Equipos y Mantenimientos con QR

Sistema web integral para la administración, control de inventario de equipos de cómputo, generación/escaneo de códigos QR, programación de mantenimientos preventivos/correctivos y firma digital de reportes de servicio.

---

## 🚀 Características Principales

- **Gestión de Inventario de Equipos**: Registro detallado de hardware, software, asignaciones y estado físico.
- **Generación y Escaneo de QR**: Generación de etiquetas con código QR por equipo y soporte para escaneo mediante cámara o lector de barras/QR.
- **Mantenimientos y Bitácora SGI**: Programación de mantenimientos (preventivos y correctivos), captura de firmas digitales (técnico y responsable), evidencias e historial.
- **Importación/Exportación**: Carga masiva de equipos mediante archivos Excel (`.xlsx`) y generación de reportes en PDF.
- **Inicio de sesión con Microsoft Entra ID**: OAuth 2.0 / OpenID Connect con correo corporativo, validación del tenant y vinculación segura de la sesión.
- **Acceso desde Microsoft Teams**: Login integrado con Teams SDK, además de autenticación compatible con navegador e iframe.
- **Autenticación local y Roles**: Inicio de sesión local configurable y sesiones JWT con permisos por rol.
- **Mesa de Ayuda con QR**: Consulta de tickets y acceso desde las pestañas de Supervisión TI y Mesa de Ayuda para empleados en Teams.
- **Dominio productivo**: La aplicación y las pestañas de Teams están configuradas para `https://it.itzamna.mx`.
- **Despliegue Contenedorizado**: Configuración completa con Docker y Docker Compose para levantar PostgreSQL, Backend, Frontend y Ngrok con un solo comando.

---

## 🛠️ Tecnologías Utilizadas

### **Frontend**
- **React 18** + **Vite**
- **Tailwind CSS** (Estilos y diseño responsivo)
- **Lucide React** (Iconografía)
- **qrcode.react** & **html2canvas** / **jsPDF** (Generación de QR y documentos PDF)
- **Microsoft Teams JavaScript SDK** (Autenticación integrada en Teams)

### **Backend**
- **Node.js** + **Express**
- **PostgreSQL** (`pg` driver)
- **JSONWebToken (JWT)** & **BcryptJS** (Seguridad y hashing de contraseñas)
- **Multer** & **XLSX** (Procesamiento de archivos y Excel)

### **Infraestructura**
- **Docker** & **Docker Compose**
- **Ngrok** (Opcional, para exposición segura mediante túneles HTTPS)

---

## 📋 Requisitos Previos

Antes de comenzar, asegúrate de tener instalado:

- [Git](https://git-scm.com/)
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Recomendado para la ejecución completa)
- *Opcional*: [Node.js 22](https://nodejs.org/) y [PostgreSQL 16+](https://www.postgresql.org/) si deseas ejecutarlo sin Docker. Node 22 también es necesario para las herramientas de Capacitor.

---

## ⚡ Inicio Rápido con Docker Compose

1. **Clonar el repositorio:**
   ```bash
   git clone https://github.com/TobyGarcia/Modulo_TI_report.git
   cd Modulo_TI_report
   ```

2. **Configurar variables de entorno:**
   Copia el archivo `.env.example` a `.env`:
   ```bash
   cp .env.example .env
   ```
   Define valores únicos y seguros para `POSTGRES_PASSWORD` y `JWT_SECRET`. Para una base nueva, define también `BOOTSTRAP_ADMIN_USERNAME` y `BOOTSTRAP_ADMIN_PASSWORD` (12 caracteres o más); ya no se crean usuarios con contraseñas conocidas. Configura `CORS_ORIGINS` con el dominio público autorizado.

   El modo predeterminado es `DATABASE_INIT_MODE=security-only`, para conservar datos existentes. **Únicamente en una instalación nueva con esquema vacío**, cambia temporalmente ese valor a `bootstrap` antes del primer arranque. Si ya existen tablas, el inicializador lo rechaza sin ejecutar reparaciones ni fusionar personas.

3. **Iniciar los servicios:**
   ```bash
   docker-compose up -d --build
   ```

   Después de la instalación inicial, deja `DATABASE_INIT_MODE=security-only` en `.env` y recrea sólo el backend con `docker compose up -d --force-recreate backend`. No borres volúmenes para actualizar. PostgreSQL ya no monta `db/init.sql`: la instalación nueva la realiza explícitamente el backend, para evitar dos inicializadores distintos.

4. **Acceder a la aplicación:**
   - **Frontend:** [http://localhost:5173](http://localhost:5173)
   - **Backend API:** [http://localhost:3000](http://localhost:3000)
   - **Ngrok Web UI (si está activo):** [http://localhost:4040](http://localhost:4040)

---

## 🔐 Inicio de sesión con Microsoft Entra ID

El login de Microsoft se configura desde el registro de una aplicación en Microsoft Entra ID. Define en `.env` las variables `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` y `AZURE_REDIRECT_URI`. La URL de redirección debe coincidir exactamente con la URI registrada en Entra ID; para producción usa `https://it.itzamna.mx/auth/callback`. Opcionalmente, `AZURE_TENANT_DOMAIN` limita el acceso al dominio corporativo esperado y `AZURE_SCOPES` permite ajustar los scopes OIDC (por defecto: `openid profile email`).

`AUTH_LOCAL_LOGIN_ENABLED=true` mantiene habilitado el acceso local con contraseña. Para deshabilitarlo en una instalación que use sólo Microsoft, configúralo en `false`. No guardes el secreto de Entra ID en el repositorio: configura los valores en el entorno de despliegue. `.env.example` contiene únicamente valores vacíos o de ejemplo.

En navegador normal, el login vuelve a la aplicación mediante la ruta `/auth/callback`. Dentro de Microsoft Teams se usa la autenticación del Teams SDK; el manifiesto de la aplicación declara las pestañas `/supervisor` y `/aplicacion` en `https://it.itzamna.mx`. Consulta [teams-app/README.md](teams-app/README.md) para generar e instalar el paquete de Teams.

---

## 🔑 Cuenta inicial

En una instalación nueva no existen credenciales predeterminadas. Con `DATABASE_INIT_MODE=bootstrap`, el backend crea la primera cuenta administradora sólo si se proporcionan `BOOTSTRAP_ADMIN_USERNAME` y `BOOTSTRAP_ADMIN_PASSWORD` y el esquema está vacío. Después, utiliza `security-only` y administra las cuentas desde Personal. Reiniciar no debe convertir roles, fusionar homónimos ni reconstruir movimientos históricos.

---

## 🌐 Producción

La aplicación está publicada en [`https://it.itzamna.mx`](https://it.itzamna.mx) y las pestañas de Microsoft Teams usan ese mismo dominio. El despliegue productivo se ejecuta con Docker Compose en EC2, Caddy proporciona HTTPS y PostgreSQL se configura mediante `DATABASE_URL`.

Para configurar el servidor, arrancar la aplicación o aplicar una actualización, sigue la [guía de despliegue EC2](deploy/ec2/README.md). Un cambio en GitHub no actualiza automáticamente el servidor; después de publicar una versión, hay que actualizar el repositorio en EC2 y reconstruir los contenedores según esa guía. Conserva el archivo `.env.ec2` y los volúmenes persistentes durante las actualizaciones.

---

## 📁 Estructura del Proyecto

```text
Sistema_QR/
├── backend/               # Servidor API REST (Express + Node.js)
│   ├── src/
│   │   ├── config/        # Configuración de base de datos PostgreSQL
│   │   ├── middleware/    # Middlewares de autenticación JWT
│   │   ├── routes/        # Rutas de usuarios, equipos y mantenimientos
│   │   └── services/      # Servicios de Excel y generación de QR
│   ├── Dockerfile
│   └── package.json
├── frontend/              # Aplicación Cliente (React + Vite + Tailwind)
│   ├── src/
│   │   ├── components/    # Vistas y modales (Bitácora, Mantenimientos, QR, Formularios)
│   │   └── utils/         # Generadores de PDF y utilidades
│   ├── Dockerfile
│   └── package.json
├── db/                    # Scripts de base de datos
│   └── init.sql           # Esquema e inserción inicial de datos
├── docker-compose.yml     # Orquestación de contenedores
├── .env.example           # Plantilla de variables de entorno
├── teams-app/              # Manifiesto, iconos y guía del paquete Microsoft Teams
├── .gitignore             # Archivos excluidos de Git
└── README.md              # Documentación del proyecto
```

---

## 🛡️ Seguridad

> **IMPORTANTE**: No subas `.env` con credenciales reales. En producción, `JWT_SECRET` es obligatorio y los orígenes permitidos se definen con `CORS_ORIGINS`. La consulta y calificación pública de tickets requiere además el código privado generado al registrar el ticket; el navegador lo conserva únicamente en el dispositivo que lo creó.

---

## 📄 Licencia

Este proyecto está distribuido bajo la licencia **MIT**.
