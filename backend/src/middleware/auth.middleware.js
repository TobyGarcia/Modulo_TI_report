const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const pool = require('../config/db');

// Nunca usar una llave conocida como respaldo. En desarrollo se genera una
// efímera para no bloquear el arranque local; producción exige configuración.
const configuredSecret = process.env.JWT_SECRET;
if (!configuredSecret && process.env.NODE_ENV === 'production') {
  throw new Error('JWT_SECRET es obligatorio cuando NODE_ENV=production');
}
const JWT_SECRET = configuredSecret || crypto.randomBytes(48).toString('hex');
if (!configuredSecret) {
  console.warn('JWT_SECRET no está configurado: se usará una llave efímera sólo para desarrollo.');
}

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Acceso denegado: Token de autorización no proporcionado' });
  }

  jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'], issuer: 'sistema-qr', audience: 'sistema-qr-web' }, async (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Token inválido o expirado' });
    }
    if (!Number.isSafeInteger(Number(user.id)) || Number(user.id) <= 0 ||
        !Number.isSafeInteger(user.session_version) || user.session_version < 1) {
      return res.status(401).json({ error: 'Sesión inválida' });
    }
    try {
      const { rows } = await pool.query(`/* auth:active-account */
        SELECT u.id, u.username, u.empleado_id, u.session_version, e.role, e.nombre, e.estado,
          to_jsonb(e)->>'base_id' AS base_id
        FROM usuarios u JOIN empleados e ON e.id = u.empleado_id
        WHERE u.id = $1
      `, [Number(user.id)]);
      const current = rows[0];
      if (!current || current.estado !== 'activo' || current.role !== user.role ||
          current.session_version !== user.session_version ||
          (user.empleado_id != null && Number(current.empleado_id) !== Number(user.empleado_id))) {
        return res.status(401).json({ error: 'Sesión inválida o permisos modificados. Inicia sesión nuevamente.' });
      }
      if (user.auth_provider === 'entra' && user.object_id && user.tenant_id) {
        try { await require('../services/entra-directory.service').assertEntraSessionActive(user,current,pool); }
        catch (identityError) {
          if ([403,404].includes(identityError.status)) {
            await pool.query('UPDATE usuarios SET session_version=session_version+1 WHERE id=$1 AND session_version=$2', [current.id,current.session_version]);
            return res.status(401).json({error:'La cuenta Microsoft está desactivada o su vínculo cambió. Inicia sesión nuevamente.'});
          }
          return res.status(503).json({error:'No fue posible validar la cuenta Microsoft.'});
        }
      }
      req.user = { ...user, ...current };
      next();
    } catch (error) {
      console.error('No se pudo validar la cuenta:', error.code || error.name);
      return res.status(503).json({ error: 'No fue posible validar la sesión' });
    }
  });
}

function issueAccessToken(payload, sessionVersion) {
  if (!Number.isSafeInteger(sessionVersion) || sessionVersion < 1) {
    throw new Error('La cuenta no tiene una versión de sesión válida');
  }
  return jwt.sign({ ...payload, session_version: sessionVersion }, JWT_SECRET, {
    expiresIn: '8h', algorithm: 'HS256', issuer: 'sistema-qr', audience: 'sistema-qr-web'
  });
}

function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'No tienes permisos para realizar esta acción' });
    }
    next();
  };
}

module.exports = {
  authenticateToken,
  authorizeRoles,
  JWT_SECRET,
  issueAccessToken,
};
