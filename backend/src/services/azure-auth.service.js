const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { config, fail, UUID, requestJson } = require('./entra-directory.service');
const hash = value => crypto.createHash('sha256').update(value).digest('base64url');
function sanitizeReturnTo(value) {
  return typeof value === 'string' && /^\/(?!\/)/.test(value) && !/[\\\r\n]/.test(value) && !value.toLowerCase().startsWith('/auth/callback') ? value : '/aplicacion';
}
function isAzureAuthConfigured() { try { config(); return true; } catch { return false; } }
async function beginMicrosoftLogin(returnTo, db = pool) {
  const c = config(), state = crypto.randomBytes(32).toString('base64url'), browser = crypto.randomBytes(32).toString('base64url');
  const nonce = crypto.randomBytes(32).toString('base64url'), verifier = crypto.randomBytes(48).toString('base64url');
  await db.query(`INSERT INTO entra_oauth_flows(state_hash,browser_hash,nonce,verifier,return_to,expires_at) VALUES($1,$2,$3,$4,$5,now()+interval '10 minutes')`, [hash(state), hash(browser), nonce, verifier, sanitizeReturnTo(returnTo)]);
  await db.query('DELETE FROM entra_oauth_flows WHERE expires_at < now()');
  const params = new URLSearchParams({ client_id: c.clientId, response_type: 'code', redirect_uri: c.redirectUri, response_mode: 'query', scope: 'openid profile email', state, nonce, code_challenge: hash(verifier), code_challenge_method: 'S256', prompt: 'select_account' });
  return { browser, url: `${c.authority}/${c.tenantId}/oauth2/v2.0/authorize?${params}` };
}
let jwksCache;
async function verifyMicrosoftToken(token, nonce, fetchImpl = fetch) {
  const c = config(), decoded = jwt.decode(token, { complete: true });
  if (!decoded || decoded.header.alg !== 'RS256' || typeof decoded.header.kid !== 'string') throw fail(401, 'Token de Microsoft inválido.');
  const issuer = `${c.authority}/${c.tenantId}/v2.0`;
  async function keys(force = false) {
    if (!force && jwksCache?.issuer === issuer && jwksCache.until > Date.now()) return jwksCache.keys;
    const metadata = await requestJson(`${issuer}/.well-known/openid-configuration`, {}, fetchImpl);
    if (metadata.issuer !== issuer || new URL(metadata.jwks_uri).origin !== c.authority) throw fail(401, 'Emisor de Microsoft inválido.');
    const data = await requestJson(metadata.jwks_uri, {}, fetchImpl);
    jwksCache = { issuer, keys: data.keys || [], until: Date.now() + 3600000 }; return jwksCache.keys;
  }
  let jwk = (await keys()).find(k => k.kid === decoded.header.kid && k.kty === 'RSA' && (!k.use || k.use === 'sig'));
  if (!jwk) jwk = (await keys(true)).find(k => k.kid === decoded.header.kid && k.kty === 'RSA' && (!k.use || k.use === 'sig'));
  if (!jwk) throw fail(401, 'Firma de Microsoft desconocida.');
  let claims;
  try { claims = jwt.verify(token, crypto.createPublicKey({ key: jwk, format: 'jwk' }), { algorithms: ['RS256'], issuer, audience: c.clientId, clockTolerance: 30, maxAge: '10m' }); }
  catch { throw fail(401, 'Firma, emisor, vigencia o destinatario de Microsoft inválidos.'); }
  if (!claims.exp || !claims.iat || claims.tid?.toLowerCase() !== c.tenantId || !UUID.test(claims.oid || '') || claims.nonce !== nonce) throw fail(401, 'Identidad, tenant o nonce de Microsoft inválidos.');
  return { tenant_id: c.tenantId, object_id: claims.oid.toLowerCase() };
}
async function exchangeCodeForMicrosoftIdentity({ code, state, browser, fetchImpl = fetch, db = pool }) {
  if (typeof code !== 'string' || !code || code.length > 8192 || typeof state !== 'string' || state.length > 200 || typeof browser !== 'string' || browser.length > 200) throw fail(400, 'Sesión de Microsoft inválida. Vuelve a iniciar sesión.');
  const { rows } = await db.query(`UPDATE entra_oauth_flows SET consumed_at=now() WHERE state_hash=$1 AND browser_hash=$2 AND consumed_at IS NULL AND expires_at>now() RETURNING *`, [hash(state), hash(browser)]);
  const flow = rows[0];
  if (!flow) throw fail(400, 'La sesión de Microsoft expiró, ya se utilizó o corresponde a otro navegador.');
  const c = config(), data = await requestJson(`${c.authority}/${c.tenantId}/oauth2/v2.0/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', client_id: c.clientId, client_secret: c.clientSecret, code, redirect_uri: c.redirectUri, code_verifier: flow.verifier }) }, fetchImpl);
  return { ...await verifyMicrosoftToken(data.id_token, flow.nonce, fetchImpl), returnTo: flow.return_to };
}
module.exports = { beginMicrosoftLogin, exchangeCodeForMicrosoftIdentity, verifyMicrosoftToken, isAzureAuthConfigured, sanitizeReturnTo };
