const crypto = require('node:crypto');
const pool = require('../config/db');
const { issueAccessToken } = require('../middleware/auth.middleware');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (status, message) => Object.assign(new Error(message), { status });
function config() {
  const tenantId = String(process.env.AZURE_TENANT_ID || '').toLowerCase();
  const clientId = process.env.AZURE_CLIENT_ID, clientSecret = process.env.AZURE_CLIENT_SECRET, redirectUri = process.env.AZURE_REDIRECT_URI;
  if (!UUID.test(tenantId) || !clientId || !clientSecret || !redirectUri) throw fail(503, 'Configura un tenant concreto de Microsoft Entra y los permisos de directorio.');
  let authority = 'https://login.microsoftonline.com', graph = 'https://graph.microsoft.com/v1.0';
  // Fixture endpoints are impossible outside a disposable loopback test database.
  if (process.env.ENTRA_TEST_PROVIDER_URL) {
    const db = new URL(process.env.DATABASE_URL || 'invalid:'), fixture = new URL(process.env.ENTRA_TEST_PROVIDER_URL);
    if (process.env.NODE_ENV !== 'test' || !['127.0.0.1', 'localhost'].includes(db.hostname) || db.pathname !== '/sistema_qr_test' || fixture.protocol !== 'http:' || fixture.hostname !== '127.0.0.1') throw fail(503, 'El proveedor de prueba requiere una base desechable en loopback.');
    authority = fixture.origin; graph = `${authority}/v1.0`;
  } else if (process.env.NODE_ENV === 'production' && new URL(redirectUri).protocol !== 'https:') throw fail(503, 'Microsoft requiere un callback HTTPS en producción.');
  return { tenantId, clientId, clientSecret, redirectUri, authority, graph };
}
async function requestJson(url, options = {}, fetchImpl = fetch) {
  let response;
  try { response = await fetchImpl(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(12000) }); }
  catch { throw fail(503, 'El directorio Microsoft no está disponible. Intenta nuevamente.'); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw fail(response.status === 404 ? 404 : 503, response.status === 404 ? 'La persona no existe en el directorio.' : 'No se pudo consultar Microsoft. Revisa la configuración y el consentimiento de User.Read.All.');
  return data;
}
let tokenCache;
async function graphToken(fetchImpl = fetch) {
  const c = config(), key = `${c.authority}/${c.tenantId}/${c.clientId}`;
  if (tokenCache?.key === key && tokenCache.until > Date.now()) return tokenCache.token;
  const data = await requestJson(`${c.authority}/${c.tenantId}/oauth2/v2.0/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: c.clientId, client_secret: c.clientSecret, scope: 'https://graph.microsoft.com/.default' }) }, fetchImpl);
  if (!data.access_token) throw fail(503, 'Microsoft no entregó acceso al directorio.');
  tokenCache = { key, token: data.access_token, until: Date.now() + Math.max(0, Math.min(Number(data.expires_in) || 0, 3600) - 60) * 1000 };
  return data.access_token;
}
const fields = 'id,displayName,mail,userPrincipalName,department,jobTitle,companyName,officeLocation,accountEnabled,userType';
function publicProfile(p) {
  if (!UUID.test(p?.id || '') || p.accountEnabled !== true) throw fail(403, 'Selecciona una cuenta activa de usuario del tenant autorizado.');
  return { object_id: p.id.toLowerCase(), tenant_id: config().tenantId, nombre: String(p.displayName || p.userPrincipalName).slice(0, 150),
    email: String(p.mail || p.userPrincipalName || '').toLowerCase().slice(0, 150), area: String(p.department || '').slice(0, 100),
    puesto: String(p.jobTitle || '').slice(0, 100), empresa: String(p.companyName || '').slice(0, 100), ubicacion: String(p.officeLocation || '').slice(0, 150) };
}
async function directoryPerson(objectId, fetchImpl = fetch) {
  if (!UUID.test(objectId || '')) throw fail(400, 'Identificador de persona inválido.');
  return publicProfile(await requestJson(`${config().graph}/users/${objectId}?$select=${fields}`, { headers: { Authorization: `Bearer ${await graphToken(fetchImpl)}` } }, fetchImpl));
}
async function searchDirectory(query, fetchImpl = fetch) {
  if (typeof query !== 'string' || query.trim().length < 2 || query.trim().length > 100) throw fail(400, 'Escribe de 2 a 100 caracteres.');
  const clean = query.trim();
  const token = await graphToken(fetchImpl);
  const searchClean = clean.replace(/"/g, '').replace(/\\/g, '');
  const searchUrl = new URL(`${config().graph}/users`);
  searchUrl.searchParams.set('$select', fields);
  searchUrl.searchParams.set('$top', '15');
  searchUrl.searchParams.set('$count', 'true');
  searchUrl.searchParams.set('$filter', 'accountEnabled eq true');
  searchUrl.searchParams.set('$search', `"displayName:${searchClean}" OR "mail:${searchClean}" OR "userPrincipalName:${searchClean}"`);
  try {
    const data = await requestJson(searchUrl, {
      headers: { Authorization: `Bearer ${token}`, ConsistencyLevel: 'eventual' }
    }, fetchImpl);
    return (data.value || []).slice(0, 15).filter(p => p.accountEnabled === true).map(publicProfile);
  } catch (err) {
    if (err.status === 503) throw err;
    const text = clean.replace(/'/g, "''");
    const fallbackUrl = new URL(`${config().graph}/users`);
    fallbackUrl.searchParams.set('$select', fields);
    fallbackUrl.searchParams.set('$top', '15');
    fallbackUrl.searchParams.set('$filter', `accountEnabled eq true and (startswith(displayName,'${text}') or startswith(mail,'${text}') or startswith(userPrincipalName,'${text}'))`);
    const data = await requestJson(fallbackUrl, { headers: { Authorization: `Bearer ${token}` } }, fetchImpl);
    return (data.value || []).slice(0, 15).filter(p => p.accountEnabled === true).map(publicProfile);
  }
}

async function searchPeopleDirectory(query, db = pool, fetchImpl = fetch) {
  if (typeof query !== 'string' || query.trim().length < 2 || query.trim().length > 100) {
    throw fail(400, 'Escribe de 2 a 100 caracteres.');
  }
  const clean = query.trim();
  const likePattern = `%${clean}%`;

  const { rows: localRows } = await db.query(
    `SELECT e.id AS empleado_id, e.nombre, COALESCE(e.email, '') AS email,
            COALESCE(e.area, '') AS area, COALESCE(e.puesto, '') AS puesto,
            COALESCE(e.empresa, '') AS empresa, i.tenant_id, i.object_id
     FROM empleados e
     LEFT JOIN entra_identidades i ON i.empleado_id = e.id
     WHERE e.estado = 'activo'
       AND (e.nombre ILIKE $1 OR COALESCE(e.email, '') ILIKE $1)
     ORDER BY e.nombre ASC
     LIMIT 15`,
    [likePattern]
  );

  let entraMatches = [];
  try {
    entraMatches = await searchDirectory(clean, fetchImpl);
  } catch {
    // Si User.Read.All aún no está concedido en Entra ID, se respalda con empleados locales.
    entraMatches = [];
  }

  const merged = [];
  const seenByEmail = new Set();
  const seenByOid = new Set();
  const localByEmail = new Map(
    localRows.filter((r) => r.email).map((r) => [r.email.trim().toLowerCase(), r])
  );

  for (const person of entraMatches) {
    const emailKey = String(person.email || '').trim().toLowerCase();
    const localMatch = emailKey ? localByEmail.get(emailKey) : null;
    merged.push({
      ...person,
      empleado_id: localMatch?.empleado_id || null,
      source: 'entra'
    });
    if (emailKey) seenByEmail.add(emailKey);
    if (person.object_id) seenByOid.add(person.object_id);
  }

  for (const row of localRows) {
    const emailKey = String(row.email || '').trim().toLowerCase();
    if ((emailKey && seenByEmail.has(emailKey)) || (row.object_id && seenByOid.has(row.object_id))) {
      continue;
    }
    merged.push({
      empleado_id: row.empleado_id,
      object_id: row.object_id || null,
      tenant_id: row.tenant_id || null,
      nombre: row.nombre,
      email: row.email,
      area: row.area,
      puesto: row.puesto,
      empresa: row.empresa,
      source: 'local'
    });
  }

  return merged.slice(0, 15);
}
// Never bind by mutable name/email, nor grant a TI role from directory attributes.
async function provisionPerson(profile, db, { login = false } = {}) {
  if (profile.tenant_id !== config().tenantId || !UUID.test(profile.object_id)) throw fail(403, 'Identidad ajena al tenant.');
  await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`entra:${profile.tenant_id}:${profile.object_id}`]);
  let { rows } = await db.query(`SELECT e.* FROM entra_identidades i JOIN empleados e ON e.id=i.empleado_id WHERE i.tenant_id=$1 AND i.object_id=$2 FOR UPDATE OF e`, [profile.tenant_id, profile.object_id]);
  let employee = rows[0];
  if (employee && employee.estado !== 'activo') throw fail(403, 'La cuenta está desactivada en el sistema.');
  if (!employee) {
    ({ rows } = await db.query(`INSERT INTO empleados(nombre,email,area,puesto,empresa,role,estado) VALUES($1,$2,$3,$4,$5,'cliente','activo') RETURNING *`, [profile.nombre, profile.email, profile.area, profile.puesto, profile.empresa]));
    employee = rows[0];
    await db.query('INSERT INTO entra_identidades(tenant_id,object_id,empleado_id) VALUES($1,$2,$3)', [profile.tenant_id, profile.object_id, employee.id]);
  } else await db.query('UPDATE empleados SET nombre=$2,email=$3,area=$4,puesto=$5,empresa=$6 WHERE id=$1', [employee.id, profile.nombre, profile.email, profile.area, profile.puesto, profile.empresa]);
  if (!login) return { ...profile, empleado_id: employee.id };
  ({ rows } = await db.query('SELECT * FROM usuarios WHERE empleado_id=$1 ORDER BY id FOR UPDATE', [employee.id]));
  if (rows.length > 1) throw fail(409, 'La identidad tiene varias cuentas locales. TI debe revisar la vinculación.');
  let account = rows[0];
  if (!account) {
    const previousBinding = await db.query('SELECT id FROM usuarios WHERE username=$1',[`entra_${profile.object_id}`]);
    if(previousBinding.rowCount)throw fail(403,'El vínculo de esta cuenta fue cambiado por TI. Solicita la revisión de su identidad.');
    ({ rows } = await db.query(`INSERT INTO usuarios(nombre,username,email,password_hash,role,empleado_id) VALUES($1,$2,$3,$4,'cliente',$5) RETURNING *`,
      [profile.nombre, `entra_${profile.object_id}`, profile.email, crypto.randomBytes(48).toString('base64url'), employee.id]));
    account = rows[0];
  }
  const user = { id: account.id, username: account.username, role: employee.role, nombre: profile.nombre, empleado_id: employee.id,
    email: profile.email, area: profile.area, puesto: profile.puesto, empresa: profile.empresa, tenant_id: profile.tenant_id, object_id: profile.object_id, auth_provider: 'entra' };
  return { user, token: issueAccessToken(user, account.session_version) };
}
async function resolveEntraSession(identity, dbPool = pool) {
  const profile = await directoryPerson(identity.object_id), db = await dbPool.connect();
  try { await db.query('BEGIN'); const result = await provisionPerson(profile, db, { login: true }); await db.query('COMMIT'); return result; }
  catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
}
const sessionChecks = new Map();
async function assertEntraSessionActive(user, account, db = pool) {
  const c = config();
  if (user.tenant_id !== c.tenantId || !UUID.test(user.object_id || '')) throw fail(403,'La identidad Microsoft ya no corresponde al tenant.');
  const binding = await db.query('SELECT empleado_id FROM entra_identidades WHERE tenant_id=$1 AND object_id=$2', [c.tenantId,user.object_id]);
  if (Number(binding.rows[0]?.empleado_id) !== Number(account.empleado_id)) throw fail(403,'La identidad Microsoft fue desvinculada.');
  const key = `${c.tenantId}:${user.object_id}:${account.session_version}`;
  if (sessionChecks.get(key) > Date.now()) return;
  await directoryPerson(user.object_id);
  const ttl = process.env.NODE_ENV === 'test' && process.env.ENTRA_TEST_PROVIDER_URL ? 0 : 60000;
  if(sessionChecks.size>5000)sessionChecks.clear();
  sessionChecks.set(key,Date.now()+ttl);
}
module.exports = { config, fail, UUID, requestJson, directoryPerson, searchDirectory, searchPeopleDirectory, provisionPerson, resolveEntraSession, assertEntraSessionActive };
