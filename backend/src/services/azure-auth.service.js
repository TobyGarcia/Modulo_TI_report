const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { JWT_SECRET, issueAccessToken } = require('../middleware/auth.middleware');

const OAUTH_BIND_COOKIE = 'entra_oauth_bind';

function createAuthError(status, message) {
  return Object.assign(new Error(message), { status });
}

function getAzureConfig() {
  return {
    tenantId: String(process.env.AZURE_TENANT_ID || '').trim(),
    clientId: String(process.env.AZURE_CLIENT_ID || '').trim(),
    clientSecret: String(process.env.AZURE_CLIENT_SECRET || '').trim(),
    redirectUri: String(process.env.AZURE_REDIRECT_URI || '').trim(),
    tenantDomain: String(process.env.AZURE_TENANT_DOMAIN || '').trim(),
    scopes: String(process.env.AZURE_SCOPES || 'openid profile email').trim()
  };
}

function isAzureAuthConfigured() {
  const { tenantId, clientId, clientSecret, redirectUri } = getAzureConfig();
  return Boolean(tenantId && clientId && clientSecret && redirectUri);
}

function isLocalLoginEnabled() {
  return String(process.env.AUTH_LOCAL_LOGIN_ENABLED || 'true').trim().toLowerCase() !== 'false';
}

function sanitizeLoginHint(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) {
    throw createAuthError(400, 'Ingresa un correo electrónico corporativo válido.');
  }
  return raw;
}

function sanitizeReturnTo(value) {
  const raw = String(value || '').trim();
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\') || raw.toLowerCase().startsWith('/auth/callback')) {
    return '/';
  }
  try {
    const parsed = new URL(raw, 'https://local.invalid');
    if (parsed.origin !== 'https://local.invalid') return '/';
    const normalized = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (normalized.toLowerCase().startsWith('/auth/callback')) return '/';
    return normalized;
  } catch {
    return '/';
  }
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function parseCookies(cookieHeader) {
  const result = {};
  if (typeof cookieHeader !== 'string' || !cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function createSignedOAuthState(returnTo = '/', { browserToken } = {}) {
  const nonce = crypto.randomBytes(16).toString('hex');
  const bindToken = browserToken || crypto.randomBytes(24).toString('hex');
  const state = jwt.sign(
    {
      purpose: 'azure-oauth-state',
      nonce,
      bindHash: sha256Hex(bindToken),
      returnTo: sanitizeReturnTo(returnTo)
    },
    JWT_SECRET,
    {
      expiresIn: '10m',
      algorithm: 'HS256',
      issuer: 'sistema-qr',
      audience: 'sistema-qr-oauth'
    }
  );
  return { state, nonce, bindToken };
}

function verifySignedOAuthState(stateToken, { browserToken } = {}) {
  if (typeof stateToken !== 'string' || !stateToken.trim()) {
    throw createAuthError(400, 'El parámetro state de Microsoft es inválido o está vacío.');
  }
  let decoded;
  try {
    decoded = jwt.verify(stateToken.trim(), JWT_SECRET, {
      algorithms: ['HS256'],
      issuer: 'sistema-qr',
      audience: 'sistema-qr-oauth'
    });
  } catch {
    throw createAuthError(400, 'La sesión de inicio con Microsoft expiró o es inválida. Intenta nuevamente.');
  }
  if (decoded?.purpose !== 'azure-oauth-state' || !decoded.nonce || !decoded.bindHash) {
    throw createAuthError(400, 'La sesión de inicio con Microsoft es inválida.');
  }
  if (!browserToken || typeof browserToken !== 'string') {
    throw createAuthError(400, 'Falta la cookie de verificación del navegador para completar el acceso con Microsoft.');
  }
  const actualBuf = Buffer.from(sha256Hex(browserToken), 'hex');
  const expectedBuf = Buffer.from(String(decoded.bindHash), 'hex');
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    throw createAuthError(400, 'La sesión de inicio con Microsoft no coincide con este navegador.');
  }
  return {
    returnTo: sanitizeReturnTo(decoded.returnTo),
    nonce: String(decoded.nonce)
  };
}

function buildAzureAuthorizeUrl({ returnTo = '/', loginHint = '', browserToken } = {}) {
  const config = getAzureConfig();
  if (!config.tenantId || !config.clientId || !config.clientSecret || !config.redirectUri) {
    throw createAuthError(503, 'El inicio de sesión con Microsoft Entra ID no está configurado en el servidor.');
  }

  const normalizedHint = sanitizeLoginHint(loginHint);
  const { state, nonce, bindToken } = createSignedOAuthState(returnTo, { browserToken });
  const params = new URLSearchParams({
    client_id: config.clientId,
    response_type: 'code',
    redirect_uri: config.redirectUri,
    response_mode: 'query',
    scope: config.scopes,
    state,
    nonce
  });

  if (normalizedHint) {
    params.set('login_hint', normalizedHint);
  } else {
    params.set('prompt', 'select_account');
  }

  return {
    url: `https://login.microsoftonline.com/${encodeURIComponent(config.tenantId)}/oauth2/v2.0/authorize?${params.toString()}`,
    bindToken
  };
}

function decodeJwtPayload(token) {
  if (typeof token !== 'string') throw createAuthError(401, 'Token de Microsoft inválido.');
  const parts = token.split('.');
  if (parts.length !== 3) throw createAuthError(401, 'Token de identidad de Microsoft malformado.');
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    throw createAuthError(401, 'No se pudo leer el token de identidad de Microsoft.');
  }
}

function validateAllowedTenantDomain(email, configuredDomains) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized || !normalized.includes('@')) {
    throw createAuthError(401, 'Microsoft no devolvió un correo electrónico válido.');
  }
  const domains = String(configuredDomains || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (!domains.length) return normalized;

  const domain = normalized.split('@')[1];
  if (!domains.includes(domain)) {
    throw createAuthError(403, `Tu correo (@${domain}) no pertenece a un dominio autorizado.`);
  }
  return normalized;
}

async function exchangeCodeForMicrosoftIdentity({ code, state, browserToken, fetchImpl = fetch }) {
  const { returnTo, nonce } = verifySignedOAuthState(state, { browserToken });
  if (typeof code !== 'string' || !code.trim()) {
    throw createAuthError(400, 'Código de autorización de Microsoft requerido.');
  }

  const config = getAzureConfig();
  if (!config.tenantId || !config.clientId || !config.clientSecret || !config.redirectUri) {
    throw createAuthError(503, 'El inicio de sesión con Microsoft Entra ID no está configurado en el servidor.');
  }

  const tokenUrl = `https://login.microsoftonline.com/${encodeURIComponent(config.tenantId)}/oauth2/v2.0/token`;
  const tokenRes = await fetchImpl(tokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code: code.trim(),
      redirect_uri: config.redirectUri,
      scope: config.scopes
    })
  });

  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.id_token) {
    const detail = tokenData.error_description || tokenData.error || `HTTP ${tokenRes.status}`;
    throw createAuthError(401, `No se pudo validar el acceso con Microsoft (${detail}).`);
  }

  const claims = decodeJwtPayload(tokenData.id_token);
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(config.clientId)) {
    throw createAuthError(401, 'El token de Microsoft no corresponde a esta aplicación.');
  }

  const isMultiTenant = ['common', 'organizations', 'consumers'].includes(config.tenantId.toLowerCase());
  if (!isMultiTenant) {
    if (claims.tid !== config.tenantId) {
      throw createAuthError(401, 'El token de Microsoft no pertenece al directorio autorizado.');
    }
    const expectedIssuers = [
      `https://login.microsoftonline.com/${config.tenantId}/v2.0`,
      `https://sts.windows.net/${config.tenantId}/`
    ];
    if (!claims.iss || !expectedIssuers.includes(claims.iss)) {
      throw createAuthError(401, 'El emisor del token de Microsoft no coincide con el directorio autorizado.');
    }
  }

  if (typeof claims.exp !== 'number' || claims.exp * 1000 <= Date.now() - 60000) {
    throw createAuthError(401, 'El token de Microsoft expiró o no tiene vigencia válida.');
  }
  if (!claims.nonce || claims.nonce !== nonce) {
    throw createAuthError(401, 'El nonce de autenticación de Microsoft no coincide.');
  }

  const rawUpn = claims.upn && !String(claims.upn).includes('#EXT#') ? claims.upn : '';
  let email = claims.email || claims.preferred_username || rawUpn || '';
  let nombre = claims.name || '';

  if (!email && tokenData.access_token) {
    const profileRes = await fetchImpl('https://graph.microsoft.com/v1.0/me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });
    if (!profileRes.ok) {
      throw createAuthError(401, `Microsoft Graph no devolvió el perfil del usuario (HTTP ${profileRes.status}).`);
    }
    const profile = await profileRes.json().catch(() => ({}));
    email = profile.mail || (!String(profile.userPrincipalName || '').includes('#EXT#') ? profile.userPrincipalName : '') || '';
    nombre = nombre || profile.displayName || '';
  }

  const normalizedEmail = validateAllowedTenantDomain(email, config.tenantDomain);
  return { email: normalizedEmail, nombre, returnTo };
}

function buildAppUserPayload(row) {
  if (row.employee_role === 'cliente') {
    return {
      id: row.id,
      role: 'cliente',
      nombre: row.employee_nombre,
      empleado_id: row.empleado_id,
      email: row.employee_email || row.user_email || null,
      area: row.area,
      empresa: row.empresa,
      puesto: row.puesto,
      auth_provider: 'entra'
    };
  }
  return {
    id: row.id,
    username: row.username,
    role: row.employee_role,
    nombre: row.employee_nombre,
    empleado_id: row.empleado_id,
    auth_provider: 'entra'
  };
}

async function resolveActiveUserByEmail(email, db = pool) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail) {
    throw createAuthError(401, 'No se pudo determinar el correo del usuario.');
  }

  // Se prioriza empleados.email (fuente canónica) y sólo se usa usuarios.email
  // cuando el empleado no tiene correo registrado, evitando desincronizaciones.
  const existingResult = await db.query(
    `SELECT u.id, u.username, u.empleado_id, u.session_version,
            e.role AS employee_role, e.nombre AS employee_nombre,
            e.email AS employee_email, u.email AS user_email,
            e.area, e.empresa, e.puesto
     FROM usuarios u
     JOIN empleados e ON e.id = u.empleado_id
     WHERE e.estado = 'activo'
       AND LOWER(COALESCE(NULLIF(TRIM(e.email), ''), TRIM(COALESCE(u.email, '')))) = $1`,
    [normalizedEmail]
  );

  if (existingResult.rows.length > 1) {
    throw createAuthError(401, 'Existe más de una cuenta asociada a este correo corporativo. Contacta a TI.');
  }

  if (existingResult.rows.length === 1) {
    const row = existingResult.rows[0];
    const payload = buildAppUserPayload(row);
    const token = issueAccessToken(payload, row.session_version);
    return { token, user: payload };
  }

  // Si es empleado activo con rol cliente y aún no tiene fila en usuarios,
  // se aprovisiona su cuenta ligada al empleado para conservar session_version.
  const employeeResult = await db.query(
    `SELECT id, nombre, email, area, empresa, puesto, role
     FROM empleados
     WHERE estado = 'activo'
       AND LOWER(TRIM(COALESCE(email, ''))) = $1`,
    [normalizedEmail]
  );

  if (employeeResult.rows.length > 1) {
    throw createAuthError(401, 'Existe más de un empleado activo con este correo corporativo.');
  }
  if (employeeResult.rows.length === 0) {
    throw createAuthError(403, `Tu cuenta de Microsoft (${normalizedEmail}) no está registrada o activa en el sistema. Solicita acceso a TI.`);
  }

  const employee = employeeResult.rows[0];
  if (employee.role !== 'cliente') {
    throw createAuthError(403, `Tu usuario de personal TI (${normalizedEmail}) aún no tiene cuenta habilitada en el sistema. Solicita activación a un administrador.`);
  }

  const findByEmployee = async () => {
    const res = await db.query(
      `SELECT id, username, empleado_id, session_version, email AS user_email
       FROM usuarios
       WHERE empleado_id = $1
       LIMIT 1`,
      [employee.id]
    );
    return res.rows[0];
  };

  let accountRow = await findByEmployee();
  if (!accountRow) {
    const randomHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
    try {
      const inserted = await db.query(
        `INSERT INTO usuarios (nombre, username, email, password_hash, role, empleado_id)
         VALUES ($1, $2, $3, $4, 'cliente', $5)
         RETURNING id, username, empleado_id, session_version, email AS user_email`,
        [employee.nombre, `cliente_${employee.id}`, employee.email || normalizedEmail, randomHash, employee.id]
      );
      accountRow = inserted.rows[0];
    } catch (err) {
      if (err?.code === '23505') {
        accountRow = await findByEmployee();
      } else {
        throw err;
      }
    }
  }

  if (!accountRow) {
    throw createAuthError(500, 'No fue posible aprovisionar la cuenta de cliente.');
  }

  const payload = buildAppUserPayload({
    ...accountRow,
    employee_role: 'cliente',
    employee_nombre: employee.nombre,
    employee_email: employee.email || normalizedEmail,
    area: employee.area,
    empresa: employee.empresa,
    puesto: employee.puesto
  });
  const token = issueAccessToken(payload, accountRow.session_version);
  return { token, user: payload };
}

module.exports = {
  OAUTH_BIND_COOKIE,
  buildAzureAuthorizeUrl,
  createSignedOAuthState,
  exchangeCodeForMicrosoftIdentity,
  isAzureAuthConfigured,
  isLocalLoginEnabled,
  parseCookies,
  resolveActiveUserByEmail,
  sanitizeLoginHint,
  sanitizeReturnTo,
  validateAllowedTenantDomain,
  verifySignedOAuthState
};
