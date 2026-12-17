const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildEc2EnvLines, formatComposeEnvValue, syncEc2EnvFile } = require('../../scripts/sync-ec2-env.cjs');
test('sync-ec2-env genera .env.ec2 desde app-env.json escapando signos $', () => {
  assert.equal(formatComposeEnvValue('postgresql://u:p$Itz@127.0.0.1:5435/db'), "'postgresql://u:p$Itz@127.0.0.1:5435/db'");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-ec2-'));
  try {
    const jsonPath = path.join(tmpDir, 'app-env.json');
    const outPath = path.join(tmpDir, '.env.ec2');
    fs.writeFileSync(
      jsonPath,
      JSON.stringify({
        DATABASE_URL: 'postgresql://user:pass$Itzamna@127.0.0.1:5435/db',
        DB_SSL: 'false',
        JWT_SECRET: 'secret-jwt-value',
        CORS_ORIGINS: 'https://it.itzamna.mx,http://localhost',
        PUBLIC_QR_BASE_URL: 'https://it.itzamna.mx',
        EMAIL_PROVIDER: 'brevo',
        BREVO_API_KEY: 'xkeysib-test',
        EMAIL_FROM: 'soporte@itzamna.mx',
        EMAIL_FROM_NAME: 'Mesa de Ayuda TI',
        AZURE_TENANT_ID: '5982731c-2eb6-4989-a0db-2a598ff16b3a',
        AZURE_CLIENT_ID: '1fff21f5-0000-0000-0000-000000000003',
        AZURE_CLIENT_SECRET: 'secret-azure',
        AZURE_REDIRECT_URI: 'https://it.itzamna.mx/auth/callback'
      }),
      'utf8'
    );
    syncEc2EnvFile({ jsonPath, outPath });
    const written = fs.readFileSync(outPath, 'utf8');
    assert.match(written, /^SITE_DOMAIN=it\.itzamna\.mx$/m);
    assert.match(written, /^DATABASE_URL='postgresql:\/\/user:pass\$Itzamna@127\.0\.0\.1:5435\/db'$/m);
    assert.match(written, /^CORS_ORIGINS=http:\/\/localhost$/m);
    assert.match(written, /^EMAIL_PROVIDER=brevo$/m);
    assert.match(written, /^AZURE_REDIRECT_URI=https:\/\/it\.itzamna\.mx\/auth\/callback$/m);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
