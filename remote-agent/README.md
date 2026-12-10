# Agente Remoto SSH (Beta) — `172.26.10.0/24`

Este agente corre dentro de tu red local (`172.26.10.0/24`), se conecta por WebSocket saliente hacia el backend beta en Render y ejecuta comandos SSH locales hacia equipos por hostname (por ejemplo `ITZCAMITMINIPC`).

## 1. Configuración rápida

1. Instala dependencias (una sola vez):
   ```bash
   cd remote-agent
   npm install
   ```

2. Crea tu archivo `.env` a partir de `.env.example`:
   ```bash
   cp .env.example .env
   ```

3. Edita `.env` con tus datos:
   - `RENDER_WS_URL`: `wss://sistema-qr-beta-api.onrender.com/ws/remote-agent` (o `ws://localhost:3000/ws/remote-agent` si pruebas en local).
   - `REMOTE_AGENT_TOKEN`: el mismo token secreto que configuraste en Render (`REMOTE_AGENT_TOKEN`).
   - `SSH_USER` y `SSH_PASSWORD`: usuario y contraseña local del equipo de pruebas (`ITZCAMITMINIPC`).
   - `SSH_HOST_MAP` *(opcional)*: si el DNS local no resuelve el hostname, puedes mapearlo a su IP fija:
     ```env
     SSH_HOST_MAP={"ITZCAMITMINIPC":"172.26.10.50"}
     ```

## 2. Arrancar el agente

```bash
npm start
```

Cuando veas `[Agent] Conectado a Render. Listo para recibir pruebas SSH.`, abre el panel web beta con usuario `admin`, ve a **Remoto SSH (Beta)** en el menú lateral y prueba contra `ITZCAMITMINIPC`.
