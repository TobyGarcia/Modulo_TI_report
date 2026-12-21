#!/usr/bin/env node
/*
 * Exporta usuarios activos de Microsoft Entra mediante Graph.
 *
 * Sólo lee el directorio y escribe un JSON local con permisos 0600. No toca
 * la base de datos ni crea/modifica identidades. Requiere que un administrador
 * ejecute el proceso en un entorno donde estén configuradas las variables
 * AZURE_TENANT_ID, AZURE_CLIENT_ID y AZURE_CLIENT_SECRET.
 *
 * Uso:
 *   node scripts/export-entra-directory.cjs --output entra-users.json
 */
const fs = require('node:fs');
const path = require('node:path');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fields = 'id,displayName,mail,userPrincipalName,department,jobTitle,companyName,officeLocation,accountEnabled,userType';

function parseArgs(argv) {
  const args = { output: null };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--output') args.output = argv[++index];
    else if (value === '--help' || value === '-h') args.help = true;
    else throw new Error(`Argumento no reconocido: ${value}`);
  }
  return args;
}

function config() {
  const tenantId = String(process.env.AZURE_TENANT_ID || '').trim().toLowerCase();
  const clientId = String(process.env.AZURE_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.AZURE_CLIENT_SECRET || '').trim();
  if (!UUID.test(tenantId) || !clientId || !clientSecret) {
    throw new Error('Configura AZURE_TENANT_ID, AZURE_CLIENT_ID y AZURE_CLIENT_SECRET en el entorno administrador.');
  }
  return { tenantId, clientId, clientSecret };
}

async function requestJson(url, options = {}) {
  let response;
  try {
    response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(20000) });
  } catch {
    throw new Error('No fue posible conectarse con Microsoft Graph.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const code = data?.error?.code || `HTTP_${response.status}`;
    throw new Error(`Microsoft Graph rechazó la consulta (${code}). Verifica el permiso de aplicación User.Read.All.`);
  }
  return data;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Uso: node scripts/export-entra-directory.cjs --output entra-users.json');
    return;
  }
  if (!args.output) throw new Error('Indica --output para no imprimir datos del directorio en la consola.');
  const { tenantId, clientId, clientSecret } = config();
  const token = await requestJson(`https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
      scope: 'https://graph.microsoft.com/.default',
    }),
  });
  if (!token.access_token) throw new Error('Microsoft no entregó un token de aplicación.');

  const users = [];
  let next = `https://graph.microsoft.com/v1.0/users?$select=${encodeURIComponent(fields)}&$filter=accountEnabled%20eq%20true&$top=999`;
  while (next) {
    const page = await requestJson(next, { headers: { Authorization: `Bearer ${token.access_token}` } });
    for (const user of Array.isArray(page.value) ? page.value : []) {
      if (user.accountEnabled === true && UUID.test(user.id || '')) users.push(user);
    }
    next = page['@odata.nextLink'] || null;
  }

  const output = {
    exported_at: new Date().toISOString(),
    tenant_id: tenantId,
    source: 'Microsoft Graph /v1.0/users',
    read_only: true,
    value: users,
  };
  const destination = path.resolve(args.output);
  fs.writeFileSync(destination, `${JSON.stringify(output, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  console.log(`Export de Entra escrito en ${destination} (${users.length} cuentas activas).`);
}

main().catch(error => {
  console.error(`No fue posible exportar Entra: ${error.message}`);
  process.exitCode = 1;
});
