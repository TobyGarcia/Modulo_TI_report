const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const jwt = require('jsonwebtoken');

const pool = require('../src/config/db');
const { JWT_SECRET } = require('../src/middleware/auth.middleware');
const {
  buildAzureAuthorizeUrl,
  createSignedOAuthState,
  exchangeCodeForMicrosoftIdentity,
  isAzureAuthConfigured,
  resolveActiveUserByEmail,
  sanitizeReturnTo,
  verifySignedOAuthState
} = require('../src/services/azure-auth.service');
const authRoutes = require('../src/routes/auth.routes');
const { buildEc2EnvLines, formatComposeEnvValue, syncEc2EnvFile } = require('../../scripts/sync-ec2-env.cjs');

function makeUnsignedJwt(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.fakesig`;
}

function withAzureEnv(overrides, fn) {
  const keys = ['AZURE_TENANT_ID', 'AZURE_CLIENT_ID', 'AZURE_CLIENT_SECRET', 'AZURE_REDIRECT_URI', 'AZURE_TENANT_DOMAIN', 'AZURE_SCOPES'];
  const prev = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  for (const k of keys) {
    if (overrides[k] === undefined) delete process.env[k];
    else process.env[k] = overrides[k];
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const k of keys) {
        if (prev[k] === undefined) delete process.env[k];
        else process.env[k] = prev[k];
      }
    });
}

test('sanitizeReturnTo bloquea redirecciones externas y /auth/callback', () => {
  assert.equal(sanitizeReturnTo('/tecnico'), '/tecnico');
  assert.equal(sanitizeReturnTo('/scan/15?action=scan'), '/scan/15?action=scan');
  assert.equal(sanitizeReturnTo('//evil.example/phish'), '/');
  assert.equal(sanitizeReturnTo('https://evil.example'), '/');
  assert.equal(sanitizeReturnTo('/auth/callback?code=1'), '/');
});

test('isAzureAuthConfigured y buildAzureAuthorizeUrl validan configuración y state firmado', async () => {
  await withAzureEnv({}, async () => {
    assert.equal(isAzureAuthConfigured(), false);
    assert.throws(() => buildAzureAuthorizeUrl({ returnTo: '/tecnico' }), { status: 503 });
  });

  await withAzureEnv(
    {
      AZURE_TENANT_ID: '5982731c-2eb6-4989-a0db-2a598ff16b3a',
      AZURE_CLIENT_ID: '1fff21f5-0000-0000-0000-000000000003',
      AZURE_CLIENT_SECRET: 'super-secret-value',
      AZURE_REDIRECT_URI: 'https://it.itzamna.mx/auth/callback'
    },
    async () => {
      assert.equal(isAzureAuthConfigured(), true);
      const url = new URL(buildAzureAuthorizeUrl({ returnTo: '/supervisor' }));
      assert.equal(url.origin, 'https://login.microsoftonline.com');
      assert.equal(url.pathname, '/5982731c-2eb6-4989-a0db-2a598ff16b3a/oauth2/v2.0/authorize');
      assert.equal(url.searchParams.get('client_id'), '1fff21f5-0000-0000-0000-000000000003');
      assert.equal(url.searchParams.get('redirect_uri'), 'https://it.itzamna.mx/auth/callback');
      assert.equal(url.searchParams.get('scope'), 'openid profile email');
      const verified = verifySignedOAuthState(url.searchParams.get('state'));
      assert.equal(verified.returnTo, '/supervisor');
    }
  );
});

test('exchangeCodeForMicrosoftIdentity valida id_token, aud, tid, dominio y rechaza tokens ajenos', async () => {
  await withAzureEnv(
    {
      AZURE_TENANT_ID: '5982731c-2eb6-4989-a0db-2a598ff16b3a',
      AZURE_CLIENT_ID: '1fff21f5-0000-0000-0000-000000000003',
      AZURE_CLIENT_SECRET: 'super-secret-value',
      AZURE_REDIRECT_URI: 'https://it.itzamna.mx/auth/callback',
      AZURE_TENANT_DOMAIN: 'itzamna.mx'
    },
    async () => {
      const state = createSignedOAuthState('/tecnico');
      const validIdToken = makeUnsignedJwt({
        aud: '1fff21f5-0000-0000-0000-000000000003',
        tid: '5982731c-2eb6-4989-a0db-2a598ff16b3a',
        exp: Math.floor(Date.now() / 1000) + 600,
        email: 'Usuario.TI@Itzamna.mx',
        name: 'Usuario TI'
      });

      const identity = await exchangeCodeForMicrosoftIdentity({
        code: 'auth-code-123',
        state,
        fetchImpl: async () => ({
          ok: true,
          status: 200,
          json: async () => ({ id_token: validIdToken, access_token: 'ms-access' })
        })
      });
      assert.deepEqual(identity, {
        email: 'usuario.ti@itzamna.mx',
        nombre: 'Usuario TI',
        returnTo: '/tecnico'
      });

      const wrongAudToken = makeUnsignedJwt({
        aud: 'otro-client-id',
        tid: '5982731c-2eb6-4989-a0db-2a598ff16b3a',
        exp: Math.floor(Date.now() / 1000) + 600,
        email: 'usuario.ti@itzamna.mx'
      });
      await assert.rejects(
        () =>
          exchangeCodeForMicrosoftIdentity({
            code: 'auth-code-123',
            state,
            fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ id_token: wrongAudToken }) })
          }),
        { status: 401 }
      );

      const wrongDomainToken = makeUnsignedJwt({
        aud: '1fff21f5-0000-0000-0000-000000000003',
        tid: '5982731c-2eb6-4989-a0db-2a598ff16b3a',
        exp: Math.floor(Date.now() / 1000) + 600,
        email: 'externo@gmail.com'
      });
      await assert.rejects(
        () =>
          exchangeCodeForMicrosoftIdentity({
            code: 'auth-code-123',
            state,
            fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ id_token: wrongDomainToken }) })
          }),
        { status: 403 }
      );
    }
  );
});

test('resolveActiveUserByEmail emite JWT para cuentas activas y aprovisiona cliente sin PIN previo', async () => {
  const adminDb = {
    async query() {
      return {
        rows: [
          {
            id: 7,
            username: 'jtovar',
            empleado_id: 14,
            session_version: 2,
            employee_role: 'admin',
            employee_nombre: 'Josué Tovar',
            employee_email: 'jtovar@itzamna.mx',
            user_email: 'jtovar@itzamna.mx'
          }
        ]
      };
    }
  };
  const adminSession = await resolveActiveUserByEmail('jtovar@itzamna.mx', adminDb);
  const decodedAdmin = jwt.verify(adminSession.token, JWT_SECRET, {
    algorithms: ['HS256'],
    issuer: 'sistema-qr',
    audience: 'sistema-qr-web'
  });
  assert.equal(decodedAdmin.id, 7);
  assert.equal(decodedAdmin.role, 'admin');
  assert.equal(decodedAdmin.session_version, 2);

  let insertedClient = false;
  const clientDb = {
    async query(sql) {
      if (sql.includes('FROM usuarios u')) return { rows: [] };
      if (sql.includes('FROM empleados')) {
        return {
          rows: [
            {
              id: 22,
              nombre: 'Ana Empleada',
              email: 'ana@itzamna.mx',
              area: 'Operaciones',
              empresa: 'ITZ OIL & GAS',
              puesto: 'Analista',
              role: 'cliente'
            }
          ]
        };
      }
      if (sql.includes('WHERE empleado_id = $1')) return { rows: [] };
      if (sql.includes('INSERT INTO usuarios')) {
        insertedClient = true;
        return {
          rows: [{ id: 88, username: 'cliente_22', empleado_id: 22, session_version: 1, user_email: 'ana@itzamna.mx' }]
        };
      }
      throw new Error(`Consulta inesperada: ${sql}`);
    }
  };
  const clientSession = await resolveActiveUserByEmail('ana@itzamna.mx', clientDb);
  assert.equal(insertedClient, true);
  assert.equal(clientSession.user.role, 'cliente');
  assert.equal(clientSession.user.empleado_id, 22);

  const missingDb = { async query() { return { rows: [] }; } };
  await assert.rejects(() => resolveActiveUserByEmail('nadie@itzamna.mx', missingDb), { status: 403 });
});

test('rutas /api/auth/microsoft/* responden acorde a configuración y validan state', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  const server = app.listen(0);
  const originalQuery = pool.query;
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    await withAzureEnv({}, async () => {
      const cfg = await fetch(`${base}/api/auth/microsoft/config`).then((r) => r.json());
      assert.equal(cfg.enabled, false);
      const loginRes = await fetch(`${base}/api/auth/microsoft/login`, { redirect: 'manual' });
      assert.equal(loginRes.status, 503);
    });

    await withAzureEnv(
      {
        AZURE_TENANT_ID: '5982731c-2eb6-4989-a0db-2a598ff16b3a',
        AZURE_CLIENT_ID: '1fff21f5-0000-0000-0000-000000000003',
        AZURE_CLIENT_SECRET: 'super-secret-value',
        AZURE_REDIRECT_URI: 'https://it.itzamna.mx/auth/callback'
      },
      async () => {
        const cfg = await fetch(`${base}/api/auth/microsoft/config`).then((r) => r.json());
        assert.equal(cfg.enabled, true);
        const loginRes = await fetch(`${base}/api/auth/microsoft/login?returnTo=/tecnico`, { redirect: 'manual' });
        assert.equal(loginRes.status, 302);
        assert.match(loginRes.headers.get('location') || '', /^https:\/\/login\.microsoftonline\.com\//);

        const badExchange = await fetch(`${base}/api/auth/microsoft/exchange`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: 'abc', state: 'invalid-state' })
        });
        assert.equal(badExchange.status, 400);
      }
    );
  } finally {
    pool.query = originalQuery;
    await new Promise((resolve) => server.close(resolve));
  }
});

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
