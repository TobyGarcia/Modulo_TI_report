const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_JSON_PATHS = [
  '/home/josuetovar/TI_inventario_runtime/private/app-env.json',
  path.resolve(__dirname, '../app-env.json')
];

function formatComposeEnvValue(value) {
  const str = String(value ?? '');
  if (str.includes('$') && !str.includes("'")) {
    return `'${str}'`;
  }
  if (/[\s#"']/.test(str) || str.includes('$')) {
    return `"${str.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\$/g, () => '$$')}"`;
  }
  return str;
}

function resolveSiteDomain(config, explicitDomain) {
  if (explicitDomain && String(explicitDomain).trim()) {
    return String(explicitDomain).trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  }
  for (const candidate of [config.SITE_DOMAIN, config.PUBLIC_QR_BASE_URL, config.AZURE_REDIRECT_URI]) {
    if (!candidate) continue;
    try {
      const parsed = new URL(String(candidate).includes('://') ? String(candidate) : `https://${candidate}`);
      if (parsed.hostname) return parsed.hostname;
    } catch {
      // Ignorar URL inválida y probar siguiente candidato.
    }
  }
  return 'it.itzamna.mx';
}

function buildEc2EnvLines(config, { siteDomain } = {}) {
  const domain = resolveSiteDomain(config, siteDomain);
  const corsList = String(config.CORS_ORIGINS || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .filter((item) => item !== `https://${domain}`);

  const lines = [
    '# Archivo generado desde app-env.json para docker-compose.ec2.yml.',
    '# Ejecutar: docker compose --env-file .env.ec2 -f docker-compose.ec2.yml up -d --build',
    `SITE_DOMAIN=${domain}`,
    '',
    `DATABASE_URL=${formatComposeEnvValue(config.DATABASE_URL || '')}`,
    `DB_SSL=${formatComposeEnvValue(config.DB_SSL ?? 'false')}`,
    `DB_SSL_CA=${formatComposeEnvValue(config.DB_SSL_CA || '')}`,
    '',
    `JWT_SECRET=${formatComposeEnvValue(config.JWT_SECRET || '')}`,
    `CORS_ORIGINS=${formatComposeEnvValue(corsList.join(','))}`,
    '',
    `BOOTSTRAP_ADMIN_USERNAME=${formatComposeEnvValue(config.BOOTSTRAP_ADMIN_USERNAME || '')}`,
    `BOOTSTRAP_ADMIN_PASSWORD=${formatComposeEnvValue(config.BOOTSTRAP_ADMIN_PASSWORD || '')}`,
    `TEAMS_NOTIFICATION_WEBHOOK_URL=${formatComposeEnvValue(config.TEAMS_NOTIFICATION_WEBHOOK_URL || '')}`,
    '',
    '# Correo (Brevo o Microsoft Graph)',
    `EMAIL_PROVIDER=${formatComposeEnvValue(config.EMAIL_PROVIDER || '')}`,
    `BREVO_API_KEY=${formatComposeEnvValue(config.BREVO_API_KEY || '')}`,
    `EMAIL_FROM=${formatComposeEnvValue(config.EMAIL_FROM || '')}`,
    `EMAIL_FROM_NAME=${formatComposeEnvValue(config.EMAIL_FROM_NAME || '')}`,
    `EMAIL_EVIDENCE_BCC=${formatComposeEnvValue(config.EMAIL_EVIDENCE_BCC || '')}`,
    `M365_TENANT_ID=${formatComposeEnvValue(config.M365_TENANT_ID || '')}`,
    `M365_CLIENT_ID=${formatComposeEnvValue(config.M365_CLIENT_ID || '')}`,
    `M365_CLIENT_SECRET=${formatComposeEnvValue(config.M365_CLIENT_SECRET || '')}`,
    '',
    '# Autenticación Microsoft Entra ID',
    `AZURE_TENANT_ID=${formatComposeEnvValue(config.AZURE_TENANT_ID || '')}`,
    `AZURE_CLIENT_ID=${formatComposeEnvValue(config.AZURE_CLIENT_ID || '')}`,
    `AZURE_CLIENT_SECRET=${formatComposeEnvValue(config.AZURE_CLIENT_SECRET || '')}`,
    `AZURE_REDIRECT_URI=${formatComposeEnvValue(config.AZURE_REDIRECT_URI || `https://${domain}/auth/callback`)}`,
    `AZURE_TENANT_DOMAIN=${formatComposeEnvValue(config.AZURE_TENANT_DOMAIN || '')}`,
    `AZURE_SCOPES=${formatComposeEnvValue(config.AZURE_SCOPES || '')}`,
    `AUTH_LOCAL_LOGIN_ENABLED=${formatComposeEnvValue(config.AUTH_LOCAL_LOGIN_ENABLED ?? 'true')}`,
    '',
    '# SharePoint (Microsoft Graph / Power Automate)',
    `SHAREPOINT_ENABLED=${formatComposeEnvValue(config.SHAREPOINT_ENABLED ?? 'false')}`,
    `SHAREPOINT_SITE_HOST=${formatComposeEnvValue(config.SHAREPOINT_SITE_HOST || '')}`,
    `SHAREPOINT_SITE_PATH=${formatComposeEnvValue(config.SHAREPOINT_SITE_PATH || '')}`,
    `SHAREPOINT_DRIVE_NAME=${formatComposeEnvValue(config.SHAREPOINT_DRIVE_NAME || '')}`,
    `SHAREPOINT_ROOT_FOLDER=${formatComposeEnvValue(config.SHAREPOINT_ROOT_FOLDER || '')}`,
    `SHAREPOINT_WEBHOOK_URL=${formatComposeEnvValue(config.SHAREPOINT_WEBHOOK_URL || '')}`,
    `SHAREPOINT_TENANT_ID=${formatComposeEnvValue(config.SHAREPOINT_TENANT_ID || '')}`,
    `SHAREPOINT_CLIENT_ID=${formatComposeEnvValue(config.SHAREPOINT_CLIENT_ID || '')}`,
    `SHAREPOINT_CLIENT_SECRET=${formatComposeEnvValue(config.SHAREPOINT_CLIENT_SECRET || '')}`,
    ''
  ];

  return lines.join('\n');
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--json' && argv[i + 1]) {
      args.jsonPath = argv[i + 1];
      i += 1;
    } else if (token === '--out' && argv[i + 1]) {
      args.outPath = argv[i + 1];
      i += 1;
    } else if (token === '--domain' && argv[i + 1]) {
      args.siteDomain = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

function syncEc2EnvFile({ jsonPath, outPath, siteDomain } = {}) {
  const resolvedJsonPath = jsonPath
    || process.env.APP_ENV_JSON
    || DEFAULT_JSON_PATHS.find((candidate) => fs.existsSync(candidate));

  if (!resolvedJsonPath || !fs.existsSync(resolvedJsonPath)) {
    throw new Error('No se encontró app-env.json. Pasa --json <ruta> o define APP_ENV_JSON.');
  }

  const config = JSON.parse(fs.readFileSync(resolvedJsonPath, 'utf8'));
  const targetPath = path.resolve(outPath || path.resolve(__dirname, '../.env.ec2'));
  const content = buildEc2EnvLines(config, { siteDomain });

  fs.writeFileSync(targetPath, content, { encoding: 'utf8', mode: 0o600 });
  try {
    fs.chmodSync(targetPath, 0o600);
  } catch {
    // En Windows NTFS los bits POSIX se omiten sin afectar el archivo.
  }

  return { jsonPath: resolvedJsonPath, outPath: targetPath };
}

if (require.main === module) {
  try {
    const args = parseArgs(process.argv.slice(2));
    const result = syncEc2EnvFile(args);
    console.log(`Archivo ${path.basename(result.outPath)} generado correctamente desde ${result.jsonPath}`);
  } catch (error) {
    console.error('Error al generar .env.ec2:', error.message);
    process.exitCode = 1;
  }
}

module.exports = {
  buildEc2EnvLines,
  formatComposeEnvValue,
  resolveSiteDomain,
  syncEc2EnvFile
};
