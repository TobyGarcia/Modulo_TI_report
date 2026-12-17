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
  OAUTH_BIND_COOKIE,
  buildAzureAuthorizeUrl,
  createSignedOAuthState,
  exchangeCodeForMicrosoftIdentity,
  isAzureAuthConfigured,
  isLocalLoginEnabled,
  resolveActiveUserByEmail,
  sanitizeLoginHint,
  sanitizeReturnTo,
  verifySignedOAuthState
} = require('../src/services/azure-auth.service');
const authRoutes = require('../src/routes/auth.routes');
const { searchPeopleDirectory } = require('../src/services/entra-directory.service');
const { formatComposeEnvValue, syncEc2EnvFile } = require('../../scripts/sync-ec2-env.cjs');

function makeUnsignedJwt(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.fakesig`;
}

function withAzureEnv(overrides, fn) {
  const keys = ['AZURE_TENANT_ID', 'AZURE_CLIENT_ID', 'AZURE_CLIENT_SECRET', 'AZURE_REDIRECT_URI', 'AZURE_TENANT_DOMAIN', 'AZURE_SCOPES', 'AUTH_LOCAL_LOGIN_ENABLED'];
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

test('sanitizeReturnTo bloquea redirecciones externas, backslashes y /auth/callback', () => {
  assert.equal(sanitizeReturnTo('/tecnico'), '/tecnico');
  assert.equal(sanitizeReturnTo('/scan/15?action=scan'), '/scan/15?action=scan');
  assert.equal(sanitizeReturnTo('//evil.example/phish'), '/');
  assert.equal(sanitizeReturnTo('/\\evil.example/phish'), '/');
  assert.equal(sanitizeReturnTo('https://evil.example'), '/');
  assert.equal(sanitizeReturnTo('/auth/callback?code=1'), '/');
});

test('isAzureAuthConfigured y buildAzureAuthorizeUrl validan configuración, cookie binding y nonce', async () => {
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
      const { url: rawUrl, bindToken } = buildAzureAuthorizeUrl({ returnTo: '/supervisor' });
      const url = new URL(rawUrl);
      assert.equal(url.origin, 'https://login.microsoftonline.com');
      assert.equal(url.pathname, '/5982731c-2eb6-4989-a0db-2a598ff16b3a/oauth2/v2.0/authorize');
      assert.equal(url.searchParams.get('client_id'), '1fff21f5-0000-0000-0000-000000000003');
      assert.equal(url.searchParams.get('redirect_uri'), 'https://it.itzamna.mx/auth/callback');
      assert.equal(url.searchParams.get('scope'), 'openid profile email');
      assert.equal(url.searchParams.get('prompt'), 'select_account');
      assert.ok(url.searchParams.get('nonce'));
      const verified = verifySignedOAuthState(url.searchParams.get('state'), { browserToken: bindToken });
      assert.equal(verified.returnTo, '/supervisor');
      assert.equal(verified.nonce, url.searchParams.get('nonce'));
      assert.throws(() => verifySignedOAuthState(url.searchParams.get('state'), { browserToken: 'wrong-cookie' }), { status: 400 });

      const { url: hintedRawUrl } = buildAzureAuthorizeUrl({ returnTo: '/admin', loginHint: 'Usuario@Itzamna.mx' });
      const hintedUrl = new URL(hintedRawUrl);
      assert.equal(hintedUrl.searchParams.get('login_hint'), 'usuario@itzamna.mx');
      assert.equal(hintedUrl.searchParams.get('prompt'), null);

      assert.equal(sanitizeLoginHint('  User@Itzamna.mx '), 'user@itzamna.mx');
      assert.throws(() => sanitizeLoginHint('no-es-correo'), { status: 400 });
    }
  );
});

test('exchangeCodeForMicrosoftIdentity valida id_token, aud, tid, iss, nonce, exp y dominio', async () => {
  await withAzureEnv(
    {
      AZURE_TENANT_ID: '5982731c-2eb6-4989-a0db-2a598ff16b3a',
      AZURE_CLIENT_ID: '1fff21f5-0000-0000-0000-000000000003',
      AZURE_CLIENT_SECRET: 'super-secret-value',
      AZURE_REDIRECT_URI: 'https://it.itzamna.mx/auth/callback',
      AZURE_TENANT_DOMAIN: 'itzamna.mx'
    },
    async () => {
      const { state, nonce, bindToken } = createSignedOAuthState('/tecnico');
      const validIdToken = makeUnsignedJwt({
        aud: '1fff21f5-0000-0000-0000-000000000003',
        tid: '5982731c-2eb6-4989-a0db-2a598ff16b3a',
        iss: 'https://login.microsoftonline.com/5982731c-2eb6-4989-a0db-2a598ff16b3a/v2.0',
        nonce,
        exp: Math.floor(Date.now() / 1000) + 600,
        email: 'Usuario.TI@Itzamna.mx',
        name: 'Usuario TI'
      });

      const identity = await exchangeCodeForMicrosoftIdentity({
        code: 'auth-code-123',
        state,
        browserToken: bindToken,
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

      const wrongNonceToken = makeUnsignedJwt({
        aud: '1fff21f5-0000-0000-0000-000000000003',
        tid: '5982731c-2eb6-4989-a0db-2a598ff16b3a',
        iss: 'https://login.microsoftonline.com/5982731c-2eb6-4989-a0db-2a598ff16b3a/v2.0',
        nonce: 'wrong-nonce',
        exp: Math.floor(Date.now() / 1000) + 600,
        email: 'usuario.ti@itzamna.mx'
      });
      await assert.rejects(
        () =>
          exchangeCodeForMicrosoftIdentity({
            code: 'auth-code-123',
            state,
            browserToken: bindToken,
            fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ id_token: wrongNonceToken }) })
          }),
        { status: 401 }
      );

      const wrongIssToken = makeUnsignedJwt({
        aud: '1fff21f5-0000-0000-0000-000000000003',
        tid: '5982731c-2eb6-4989-a0db-2a598ff16b3a',
        iss: 'https://login.microsoftonline.com/otro-tenant/v2.0',
        nonce,
        exp: Math.floor(Date.now() / 1000) + 600,
        email: 'usuario.ti@itzamna.mx'
      });
      await assert.rejects(
        () =>
          exchangeCodeForMicrosoftIdentity({
            code: 'auth-code-123',
            state,
            browserToken: bindToken,
            fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ id_token: wrongIssToken }) })
          }),
        { status: 401 }
      );

      const wrongDomainToken = makeUnsignedJwt({
        aud: '1fff21f5-0000-0000-0000-000000000003',
        tid: '5982731c-2eb6-4989-a0db-2a598ff16b3a',
        iss: 'https://login.microsoftonline.com/5982731c-2eb6-4989-a0db-2a598ff16b3a/v2.0',
        nonce,
        exp: Math.floor(Date.now() / 1000) + 600,
        email: 'externo@gmail.com'
      });
      await assert.rejects(
        () =>
          exchangeCodeForMicrosoftIdentity({
            code: 'auth-code-123',
            state,
            browserToken: bindToken,
            fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ id_token: wrongDomainToken }) })
          }),
        { status: 403 }
      );
    }
  );
});

test('resolveActiveUserByEmail emite JWT para cuentas activas y maneja race 23505 en cliente', async () => {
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

  let lookupCount = 0;
  const raceClientDb = {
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
      if (sql.includes('WHERE empleado_id = $1')) {
        lookupCount += 1;
        return lookupCount === 1
          ? { rows: [] }
          : { rows: [{ id: 88, username: 'cliente_22', empleado_id: 22, session_version: 1, user_email: 'ana@itzamna.mx' }] };
      }
      if (sql.includes('INSERT INTO usuarios')) {
        throw Object.assign(new Error('duplicate'), { code: '23505' });
      }
      throw new Error(`Consulta inesperada: ${sql}`);
    }
  };
  const clientSession = await resolveActiveUserByEmail('ana@itzamna.mx', raceClientDb);
  assert.equal(clientSession.user.role, 'cliente');
  assert.equal(clientSession.user.empleado_id, 22);

  const missingDb = { async query() { return { rows: [] }; } };
  await assert.rejects(() => resolveActiveUserByEmail('nadie@itzamna.mx', missingDb), { status: 403 });
});

test('rutas /api/auth/microsoft/* establecen cookie de navegador, validan state y controlan login local', async () => {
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
        const loginRes = await fetch(`${base}/api/auth/microsoft/login?returnTo=/tecnico&loginHint=dev@itzamna.mx`, { redirect: 'manual' });
        assert.equal(loginRes.status, 302);
        assert.match(loginRes.headers.get('location') || '', /^https:\/\/login\.microsoftonline\.com\//);
        const setCookie = loginRes.headers.get('set-cookie') || '';
        assert.match(setCookie, new RegExp(`${OAUTH_BIND_COOKIE}=`));

        const badExchange = await fetch(`${base}/api/auth/microsoft/exchange`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: 'abc', state: 'invalid-state' })
        });
        assert.equal(badExchange.status, 400);
      }
    );

    await withAzureEnv({ AUTH_LOCAL_LOGIN_ENABLED: 'false' }, async () => {
      assert.equal(isLocalLoginEnabled(), false);
      const cfg = await fetch(`${base}/api/auth/microsoft/config`).then((r) => r.json());
      assert.equal(cfg.localLoginEnabled, false);
      const localDenied = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'secret' })
      });
      assert.equal(localDenied.status, 403);
    });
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

test('searchPeopleDirectory busca por nombre o correo y respalda con empleados locales si Entra no tiene User.Read.All', async () => {
  const fakeDb = {
    async query(sql, params) {
      assert.match(sql, /nombre ILIKE \$1 OR COALESCE\(e\.email, ''\) ILIKE \$1/);
      assert.equal(params[0], '%alejandro%');
      return {
        rows: [
          {
            empleado_id: 31,
            nombre: 'Luis Alejandro Pérez',
            email: 'alejandro.perez@itzamna.mx',
            area: 'TI',
            puesto: 'Soporte',
            empresa: 'ITZ OIL & GAS',
            tenant_id: null,
            object_id: null
          }
        ]
      };
    }
  };
  await withAzureEnv({}, async () => {
    const results = await searchPeopleDirectory('alejandro', fakeDb);
    assert.equal(results.length, 1);
    assert.equal(results[0].empleado_id, 31);
    assert.equal(results[0].email, 'alejandro.perez@itzamna.mx');
    assert.equal(results[0].source, 'local');
  });
});
