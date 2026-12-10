const express = require('express');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');
const {
  isRemoteBetaEnabled,
  getRemoteAgentStatus,
  executeOnRemoteAgent,
} = require('../services/remote-agent.service');

const router = express.Router();

const PRESET_COMMANDS = {
  hostname: 'hostname',
  whoami: 'whoami',
  os_win: 'systeminfo | findstr /B /C:"OS Name" /C:"OS Version" /C:"System Boot Time"',
  os_linux: 'uname -a && uptime',
  ip_win: 'ipconfig | findstr /R "IPv4 Adaptador Adapter"',
  ip_linux: 'ip -brief addr',
};

router.use(authenticateToken, authorizeRoles('admin'));

router.get('/status', (req, res) => {
  res.json({
    ...getRemoteAgentStatus(),
    presets: Object.keys(PRESET_COMMANDS),
  });
});

router.post('/test', async (req, res) => {
  if (!isRemoteBetaEnabled()) {
    return res.status(503).json({
      error: 'El módulo remoto beta está deshabilitado en este entorno.',
    });
  }

  const rawHostname = typeof req.body?.hostname === 'string' ? req.body.hostname.trim() : '';
  const hostOverride = typeof req.body?.hostOverride === 'string' ? req.body.hostOverride.trim() : '';
  const port = Number.parseInt(req.body?.port, 10) || 22;
  const preset = typeof req.body?.preset === 'string' ? req.body.preset.trim() : '';
  const customCommand = typeof req.body?.customCommand === 'string' ? req.body.customCommand.trim() : '';

  if (!rawHostname && !hostOverride) {
    return res.status(400).json({ error: 'Debes indicar un hostname (ej. ITZCAMITMINIPC) o una IP.' });
  }

  if (port < 1 || port > 65535) {
    return res.status(400).json({ error: 'Puerto SSH inválido.' });
  }

  const command = customCommand || PRESET_COMMANDS[preset] || PRESET_COMMANDS.hostname;

  try {
    const result = await executeOnRemoteAgent({
      hostname: rawHostname || hostOverride,
      hostOverride: hostOverride || null,
      port,
      command,
      timeoutMs: 15000,
    });
    return res.json({
      ...result,
      command,
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: err.message || 'No se pudo ejecutar la prueba remota',
    });
  }
});

module.exports = router;
