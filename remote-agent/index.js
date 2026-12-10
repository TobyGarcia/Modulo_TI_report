require('dotenv').config();
const os = require('os');
const WebSocket = require('ws');
const { Client } = require('ssh2');

const RENDER_WS_URL = (process.env.RENDER_WS_URL || '').trim();
const REMOTE_AGENT_TOKEN = (process.env.REMOTE_AGENT_TOKEN || '').trim();
const SSH_USER = (process.env.SSH_USER || '').trim();
const SSH_PASSWORD = process.env.SSH_PASSWORD || '';
const DEFAULT_SSH_PORT = Number.parseInt(process.env.SSH_PORT || '22', 10) || 22;
const SSH_DNS_SUFFIX = (process.env.SSH_DNS_SUFFIX || '').trim();

let hostMap = {};
try {
  hostMap = JSON.parse(process.env.SSH_HOST_MAP || '{}');
} catch (err) {
  console.warn('[Agent] SSH_HOST_MAP no es un JSON válido, se ignorará:', err.message);
}

if (!RENDER_WS_URL || !REMOTE_AGENT_TOKEN) {
  console.error('[Agent] Faltan RENDER_WS_URL o REMOTE_AGENT_TOKEN en .env');
  process.exit(1);
}

if (!SSH_USER || !SSH_PASSWORD) {
  console.error('[Agent] Faltan SSH_USER o SSH_PASSWORD en .env');
  process.exit(1);
}

function resolveTargetHost(hostname, hostOverride) {
  if (hostOverride) return hostOverride;
  const key = String(hostname || '').trim();
  if (hostMap[key]) return hostMap[key];
  const upperKey = key.toUpperCase();
  if (hostMap[upperKey]) return hostMap[upperKey];
  if (SSH_DNS_SUFFIX && key && !key.includes('.')) {
    return `${key}${SSH_DNS_SUFFIX.startsWith('.') ? SSH_DNS_SUFFIX : `.${SSH_DNS_SUFFIX}`}`;
  }
  return key;
}

function runSshCommand({ host, port, command, timeoutMs }) {
  const startedAt = Date.now();
  return new Promise((resolve) => {
    const conn = new Client();
    let settled = false;
    let stdout = '';
    let stderr = '';

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(execTimer);
      try {
        conn.end();
      } catch {}
      resolve({
        ...result,
        durationMs: Date.now() - startedAt,
        target: `${host}:${port}`,
      });
    };

    const execTimer = setTimeout(() => {
      finish({
        ok: false,
        stdout,
        stderr,
        code: null,
        error: `Timeout SSH tras ${timeoutMs}ms conectando/ejecutando en ${host}:${port}`,
      });
    }, timeoutMs);

    conn.on('ready', () => {
      conn.exec(command, (err, stream) => {
        if (err) {
          return finish({
            ok: false,
            stdout,
            stderr,
            code: null,
            error: `Error al abrir canal exec: ${err.message}`,
          });
        }

        stream.on('data', (chunk) => {
          stdout += chunk.toString('utf8');
        });
        stream.stderr.on('data', (chunk) => {
          stderr += chunk.toString('utf8');
        });
        stream.on('close', (code) => {
          finish({
            ok: code === 0,
            stdout: stdout.trimEnd(),
            stderr: stderr.trimEnd(),
            code: code ?? 0,
            error: code === 0 ? null : `El comando terminó con código ${code}`,
          });
        });
      });
    });

    conn.on('error', (err) => {
      finish({
        ok: false,
        stdout,
        stderr,
        code: null,
        error: `Error SSH (${host}:${port}): ${err.message}`,
      });
    });

    conn.on('keyboard-interactive', (_name, _instructions, _lang, prompts, finishPrompts) => {
      finishPrompts(prompts.map(() => SSH_PASSWORD));
    });

    conn.connect({
      host,
      port,
      username: SSH_USER,
      password: SSH_PASSWORD,
      readyTimeout: Math.min(timeoutMs, 10000),
      tryKeyboard: true,
    });
  });
}

let reconnectDelayMs = 2000;
const MAX_RECONNECT_MS = 30000;

function connect() {
  console.log(`[Agent] Conectando a ${RENDER_WS_URL} ...`);
  const ws = new WebSocket(RENDER_WS_URL, {
    headers: {
      Authorization: `Bearer ${REMOTE_AGENT_TOKEN}`,
    },
  });

  let heartbeatTimer = null;

  ws.on('open', () => {
    console.log('[Agent] Conectado a Render. Listo para recibir pruebas SSH.');
    reconnectDelayMs = 2000;
    ws.send(JSON.stringify({ type: 'hello', bridgeHostname: os.hostname() }));

    heartbeatTimer = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'heartbeat', ts: Date.now() }));
      }
    }, 25000);
  });

  ws.on('message', async (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString('utf8'));
    } catch {
      return;
    }

    if (msg.type !== 'ssh_exec' || !msg.requestId) return;

    const targetHost = resolveTargetHost(msg.hostname, msg.hostOverride);
    const port = Number.parseInt(msg.port, 10) || DEFAULT_SSH_PORT;
    const timeoutMs = Number.parseInt(msg.timeoutMs, 10) || 15000;

    console.log(`[Agent] Ejecutando en ${targetHost}:${port} -> ${msg.command}`);
    const result = await runSshCommand({
      host: targetHost,
      port,
      command: msg.command,
      timeoutMs,
    });

    if (ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'exec_result',
          requestId: msg.requestId,
          ...result,
        })
      );
    }
  });

  ws.on('close', (code, reason) => {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    console.warn(
      `[Agent] Conexión cerrada (${code} ${reason?.toString() || ''}). Reintentando en ${reconnectDelayMs / 1000}s...`
    );
    setTimeout(connect, reconnectDelayMs);
    reconnectDelayMs = Math.min(reconnectDelayMs * 2, MAX_RECONNECT_MS);
  });

  ws.on('error', (err) => {
    console.error('[Agent] Error de conexión:', err.message);
  });
}

connect();
