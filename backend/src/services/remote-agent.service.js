const crypto = require('crypto');
const { WebSocketServer, WebSocket } = require('ws');

const WS_PATH = '/ws/remote-agent';
const HEARTBEAT_INTERVAL_MS = 25000;

let activeAgent = null;
const pendingRequests = new Map();

function isRemoteBetaEnabled() {
  return String(process.env.REMOTE_BETA_ENABLED || '').toLowerCase() === 'true';
}

function tokensMatch(provided, expected) {
  if (!provided || !expected) return false;
  const a = crypto.createHash('sha256').update(String(provided)).digest();
  const b = crypto.createHash('sha256').update(String(expected)).digest();
  return crypto.timingSafeEqual(a, b);
}

function extractAgentToken(req) {
  const auth = req.headers['authorization'] || '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  const headerToken = req.headers['x-agent-token'];
  return typeof headerToken === 'string' ? headerToken.trim() : '';
}

function rejectUpgrade(socket, statusCode, message) {
  socket.write(`HTTP/1.1 ${statusCode} ${message}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}

function clearPendingForSocket(ws, reason) {
  for (const [requestId, entry] of pendingRequests.entries()) {
    if (entry.ws === ws) {
      clearTimeout(entry.timer);
      pendingRequests.delete(requestId);
      entry.reject(new Error(reason));
    }
  }
}

function attachRemoteAgentWebSocket(httpServer) {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(req.url, 'http://localhost').pathname;
    } catch {
      return rejectUpgrade(socket, 400, 'Bad Request');
    }

    if (pathname !== WS_PATH) {
      return rejectUpgrade(socket, 404, 'Not Found');
    }

    if (!isRemoteBetaEnabled()) {
      return rejectUpgrade(socket, 503, 'Remote Beta Disabled');
    }

    const expectedToken = process.env.REMOTE_AGENT_TOKEN || '';
    const providedToken = extractAgentToken(req);
    if (!expectedToken || !tokensMatch(providedToken, expectedToken)) {
      return rejectUpgrade(socket, 401, 'Unauthorized');
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws, req) => {
    if (activeAgent && activeAgent.ws !== ws && activeAgent.ws.readyState === WebSocket.OPEN) {
      activeAgent.ws.close(4000, 'Reemplazado por una nueva conexión del agente');
    }

    const agentInfo = {
      ws,
      bridgeHostname: 'desconocido',
      connectedAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
      remoteAddress: req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'desconocido',
      isAlive: true,
    };
    activeAgent = agentInfo;
    console.log(`[RemoteAgent] Agente conectado desde ${agentInfo.remoteAddress}`);

    ws.on('pong', () => {
      agentInfo.isAlive = true;
      agentInfo.lastSeenAt = new Date().toISOString();
    });

    ws.on('message', (raw) => {
      let payload;
      try {
        payload = JSON.parse(raw.toString('utf8'));
      } catch {
        return;
      }

      agentInfo.lastSeenAt = new Date().toISOString();

      if (payload.type === 'hello') {
        if (typeof payload.bridgeHostname === 'string' && payload.bridgeHostname.trim()) {
          agentInfo.bridgeHostname = payload.bridgeHostname.trim().slice(0, 120);
        }
        return;
      }

      if (payload.type === 'heartbeat') {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'heartbeat_ack', ts: Date.now() }));
        }
        return;
      }

      if (payload.type === 'exec_result' && payload.requestId) {
        const pending = pendingRequests.get(payload.requestId);
        if (!pending) return;
        clearTimeout(pending.timer);
        pendingRequests.delete(payload.requestId);
        pending.resolve({
          ok: Boolean(payload.ok),
          stdout: typeof payload.stdout === 'string' ? payload.stdout : '',
          stderr: typeof payload.stderr === 'string' ? payload.stderr : '',
          code: payload.code ?? null,
          durationMs: payload.durationMs ?? null,
          target: payload.target || null,
          error: payload.error || null,
        });
      }
    });

    ws.on('close', () => {
      clearPendingForSocket(ws, 'El agente remoto se desconectó durante la ejecución');
      if (activeAgent && activeAgent.ws === ws) {
        activeAgent = null;
      }
      console.log('[RemoteAgent] Agente desconectado');
    });

    ws.on('error', (err) => {
      console.error('[RemoteAgent] Error en WebSocket:', err.message);
    });
  });

  const keepaliveTimer = setInterval(() => {
    if (!activeAgent) return;
    const { ws } = activeAgent;
    if (!activeAgent.isAlive) {
      ws.terminate();
      return;
    }
    activeAgent.isAlive = false;
    if (ws.readyState === WebSocket.OPEN) {
      ws.ping();
    }
  }, HEARTBEAT_INTERVAL_MS);

  if (typeof keepaliveTimer.unref === 'function') {
    keepaliveTimer.unref();
  }

  return wss;
}

function getRemoteAgentStatus() {
  const enabled = isRemoteBetaEnabled();
  const connected = Boolean(activeAgent && activeAgent.ws.readyState === WebSocket.OPEN);
  return {
    enabled,
    tokenConfigured: Boolean(process.env.REMOTE_AGENT_TOKEN),
    connected,
    agent: connected
      ? {
          bridgeHostname: activeAgent.bridgeHostname,
          connectedAt: activeAgent.connectedAt,
          lastSeenAt: activeAgent.lastSeenAt,
        }
      : null,
  };
}

function executeOnRemoteAgent({ hostname, hostOverride, port = 22, command, timeoutMs = 15000 }) {
  if (!isRemoteBetaEnabled()) {
    return Promise.reject(new Error('El módulo remoto beta está deshabilitado (REMOTE_BETA_ENABLED != true)'));
  }
  if (!activeAgent || activeAgent.ws.readyState !== WebSocket.OPEN) {
    return Promise.reject(new Error('No hay ningún agente local conectado en 172.26.10.0/24'));
  }

  const ws = activeAgent.ws;
  const requestId = crypto.randomUUID();

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingRequests.delete(requestId);
      reject(new Error('Tiempo de espera agotado esperando respuesta del agente local'));
    }, timeoutMs + 4000);

    pendingRequests.set(requestId, { ws, resolve, reject, timer });

    ws.send(
      JSON.stringify({
        type: 'ssh_exec',
        requestId,
        hostname,
        hostOverride: hostOverride || null,
        port,
        command,
        timeoutMs,
      }),
      (err) => {
        if (err) {
          clearTimeout(timer);
          pendingRequests.delete(requestId);
          reject(err);
        }
      }
    );
  });
}

module.exports = {
  WS_PATH,
  isRemoteBetaEnabled,
  attachRemoteAgentWebSocket,
  getRemoteAgentStatus,
  executeOnRemoteAgent,
};
