const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { authenticateToken, issueAccessToken } = require('../middleware/auth.middleware');
const { createRateLimiter } = require('../middleware/security.middleware');
const {
  OAUTH_BIND_COOKIE,
  buildAzureAuthorizeUrl,
  exchangeCodeForMicrosoftIdentity,
  isAzureAuthConfigured,
  isLocalLoginEnabled,
  parseCookies,
  resolveActiveUserByEmail
} = require('../services/azure-auth.service');

const router = express.Router();

// POST /api/auth/login - Inicio de Sesión
const loginRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Demasiados intentos de inicio de sesión. Intenta nuevamente en unos minutos.'
});
const microsoftRateLimit = createRateLimiter({ windowMs: 60000, max: 120, message: 'Demasiados intentos de acceso Microsoft. Espera un minuto.' });

const microsoftExchangeRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Demasiados intentos de inicio de sesión con Microsoft. Intenta nuevamente en unos minutos.'
});

router.post('/login', loginRateLimit, async (req, res) => {
  try {
    if (!isLocalLoginEnabled()) {
      return res.status(403).json({
        error: 'El inicio de sesión con usuario y contraseña está deshabilitado. Inicia sesión con tu correo corporativo de Microsoft Entra ID.'
      });
    }
    const { username, password } = req.body;

    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
      return res.status(400).json({ error: 'Usuario y contraseña son requeridos' });
    }

    const result = await pool.query(`
      SELECT u.*, e.role AS employee_role, e.nombre AS employee_nombre, e.estado AS employee_estado
      FROM usuarios u JOIN empleados e ON e.id = u.empleado_id
      WHERE u.username = $1 AND e.estado = 'activo'
    `, [username]);

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    const user = result.rows[0];
    const validPassword = await bcrypt.compare(password, user.password_hash);

    if (!validPassword) {
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }
    if (user.employee_role === 'cliente' && process.env.ENABLE_LEGACY_CLIENT_PASSWORD !== 'true') return res.status(403).json({error:'Los solicitantes ingresan con su cuenta corporativa de Microsoft.'});

    // La versión queda ligada a las credenciales usadas para iniciar sesión.
    const payload = { id: user.id, username: user.username, role: user.employee_role, nombre: user.employee_nombre, empleado_id: user.empleado_id };
    const token = issueAccessToken(payload, user.session_version);

    res.json({
      message: 'Inicio de sesión exitoso',
      token,
      user: payload
    });
  } catch (err) {
    console.error('Error al iniciar sesión:', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/auth/microsoft/config - Indica si SSO con Microsoft Entra ID está habilitado
router.get('/microsoft/config', (req, res) => {
  res.json({
    enabled: isAzureAuthConfigured(),
    localLoginEnabled: isLocalLoginEnabled()
  });
});

// GET /api/auth/microsoft/login - Inicia flujo OAuth2 hacia Microsoft Entra ID
router.get('/microsoft/login', microsoftRateLimit, (req, res) => {
  try {
    const { url, bindToken } = buildAzureAuthorizeUrl({
      returnTo: req.query?.returnTo,
      loginHint: req.query?.loginHint || req.query?.email
    });
    const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https' || process.env.NODE_ENV === 'production';
    res.cookie(OAUTH_BIND_COOKIE, bindToken, {
      httpOnly: true,
      sameSite: isSecure ? 'none' : 'lax',
      secure: Boolean(isSecure),
      maxAge: 10 * 60 * 1000,
      path: '/api/auth/microsoft/exchange'
    });
    if (req.query?.mode === 'json') {
      return res.json({ url });
    }
    return res.redirect(url);
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.message || 'No se pudo iniciar sesión con Microsoft' });
  }
});

// POST /api/auth/microsoft/exchange - Intercambia code/state por sesión JWT del sistema
router.post('/microsoft/exchange', microsoftExchangeRateLimit, async (req, res) => {
  try {
    const { code, state } = req.body || {};
    const cookies = parseCookies(req.headers.cookie);
    const browserToken = cookies[OAUTH_BIND_COOKIE];
    const identity = await exchangeCodeForMicrosoftIdentity({ code, state, browserToken });
    const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https' || process.env.NODE_ENV === 'production';
    res.clearCookie(OAUTH_BIND_COOKIE, {
      httpOnly: true,
      sameSite: isSecure ? 'none' : 'lax',
      secure: Boolean(isSecure),
      path: '/api/auth/microsoft/exchange'
    });
    const session = await resolveActiveUserByEmail(identity.email);
    return res.json({
      message: 'Inicio de sesión con Microsoft exitoso',
      token: session.token,
      user: session.user,
      returnTo: identity.returnTo
    });
  } catch (err) {
    if (!err.status) console.error('Error en intercambio Microsoft Entra ID:', err);
    return res.status(err.status || 500).json({ error: err.message || 'No se pudo completar el inicio de sesión con Microsoft' });
  }
});

// GET /api/auth/me - Obtener información vigente del usuario actual desde BD
router.get('/me', authenticateToken, async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Sesión inválida' });
    }

    const result = await pool.query(`
      SELECT u.id, u.username, u.empleado_id,
             e.role AS employee_role, e.nombre AS employee_nombre,
             e.email, e.area, e.empresa, e.puesto, e.estado AS employee_estado
      FROM usuarios u
      JOIN empleados e ON e.id = u.empleado_id
      WHERE u.id = $1 AND e.estado = 'activo'
    `, [userId]);

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Sesión inválida o cuenta inactiva' });
    }

    const row = result.rows[0];
    const userPayload = row.employee_role === 'cliente'
      ? {
          id: row.id,
          role: 'cliente',
          nombre: row.employee_nombre,
          empleado_id: row.empleado_id,
          email: row.email,
          area: row.area,
          empresa: row.empresa,
          puesto: row.puesto
        }
      : {
          id: row.id,
          username: row.username,
          role: row.employee_role,
          nombre: row.employee_nombre,
          empleado_id: row.empleado_id
        };

    res.json({ user: userPayload });
  } catch (err) {
    console.error('Error al consultar sesión actual:', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

module.exports = router;
