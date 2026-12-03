// Solo lectura: verifica identidad, acceso a un sitio y bibliotecas disponibles.
// No muestra el token ni los valores secretos.
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

if (existsSync('.env')) loadEnvFile('.env');
const required = ['GRAPH_TENANT_ID', 'GRAPH_CLIENT_ID', 'GRAPH_CLIENT_SECRET', 'GRAPH_SITE_URL'];
const missing = required.filter((name) => !process.env[name]?.trim());
if (missing.length) {
  console.error(`Faltan variables: ${missing.join(', ')}. Configura el archivo .env del entorno de pruebas.`);
  process.exit(1);
}

let siteUrl;
try {
  siteUrl = new URL(process.env.GRAPH_SITE_URL);
  if (siteUrl.protocol !== 'https:' || !siteUrl.hostname.toLowerCase().endsWith('.sharepoint.com') || siteUrl.username || siteUrl.password || siteUrl.search || siteUrl.hash) throw new Error();
} catch {
  console.error('GRAPH_SITE_URL debe ser una URL HTTPS de un sitio de SharePoint Online, sin credenciales ni parámetros.');
  process.exit(1);
}

const tenant = process.env.GRAPH_TENANT_ID.trim();
if (!/^[a-zA-Z0-9.-]+$/.test(tenant)) {
  console.error('GRAPH_TENANT_ID no tiene un formato válido.');
  process.exit(1);
}

const tokenResponse = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`, {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({
    client_id: process.env.GRAPH_CLIENT_ID.trim(),
    client_secret: process.env.GRAPH_CLIENT_SECRET,
    grant_type: 'client_credentials',
    scope: 'https://graph.microsoft.com/.default',
  }),
});
if (!tokenResponse.ok) {
  console.error(`No se pudo autenticar la aplicación (HTTP ${tokenResponse.status}). Revisa las credenciales y el consentimiento del administrador.`);
  process.exit(1);
}
const { access_token: token } = await tokenResponse.json();
if (!token) throw new Error('Microsoft Entra no devolvió un token de acceso.');
async function graph(path) {
  const response = await fetch(`https://graph.microsoft.com/v1.0${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`Microsoft Graph devolvió HTTP ${response.status}; verifica la URL, el consentimiento y el permiso asignado al sitio de pruebas.`);
  return response.json();
}

try {
  const path = siteUrl.pathname.split('/').filter(Boolean).map(encodeURIComponent).join('/');
  const site = await graph(`/sites/${siteUrl.hostname}:/${path}`);
  const drives = await graph(`/sites/${encodeURIComponent(site.id)}/drives?$select=id,name,webUrl`);
  console.log(`Conexión correcta con el sitio: ${site.displayName || site.name}`);
  console.log('Bibliotecas disponibles:');
  for (const drive of drives.value || []) console.log(`- ${drive.name} (${drive.id})`);
  if (!drives.value?.length) console.log('- Ninguna visible para esta aplicación.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
