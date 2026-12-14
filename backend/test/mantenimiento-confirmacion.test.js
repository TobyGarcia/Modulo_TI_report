const { sessionFixture } = require('./helpers/session-fixture');
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const pool = require('../src/config/db');
const { JWT_SECRET } = require('../src/middleware/auth.middleware');
const { sendScheduledMaintenanceEmail } = require('../src/services/email.service');
const router = require('../src/routes/mantenimientos.routes');

function invokeRouter(method, url, { body = {}, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const [pathname, queryString = ''] = url.split('?');
    const query = Object.fromEntries(new URLSearchParams(queryString).entries());
    const normalizedHeaders = Object.fromEntries(
      Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])
    );

    const req = {
      method: method.toUpperCase(),
      url,
      originalUrl: url,
      path: pathname,
      query,
      body,
      headers: normalizedHeaders,
      protocol: 'https',
      get(name) {
        return normalizedHeaders[name.toLowerCase()] || (name.toLowerCase() === 'host' ? 'sistema-qr.test' : undefined);
      }
    };

    const res = {
      statusCode: 200,
      headers: {},
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      type(contentType) {
        this.headers['content-type'] = contentType;
        return this;
      },
      set(name, value) {
        this.headers[name.toLowerCase()] = value;
        return this;
      },
      json(payload) {
        this.body = payload;
        resolve(this);
        return this;
      },
      send(payload) {
        this.body = payload;
        resolve(this);
        return this;
      }
    };

    router.handle(req, res, (err) => {
      if (err) reject(err);
      else resolve(res);
    });
  });
}

test('sendScheduledMaintenanceEmail omite sin proveedor y envía con Brevo incluyendo enlaces de 1 clic', async () => {
  const prevEnv = {
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
    BREVO_API_KEY: process.env.BREVO_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
    M365_TENANT_ID: process.env.M365_TENANT_ID
  };
  const originalFetch = global.fetch;

  try {
    delete process.env.EMAIL_PROVIDER;
    delete process.env.BREVO_API_KEY;
    delete process.env.EMAIL_FROM;
    delete process.env.M365_TENANT_ID;

    const skipped = await sendScheduledMaintenanceEmail({
      to: { email: 'ana@empresa.com', name: 'Ana López' },
      equipment: { hostname: 'PC-ANA-01', marca: 'Dell', modelo: 'Latitude 5430', serial: 'SN123' },
      schedule: { fecha_programada: '2026-12-15', hora_programada: '10:00', tecnico_nombre: 'Carlos TI', observaciones_equipo: 'Limpieza' },
      confirmUrl: 'https://sistema-qr.test/api/mantenimientos/confirmar/abc',
      rescheduleUrl: 'https://sistema-qr.test/api/mantenimientos/confirmar/abc?accion=reprogramar'
    });
    assert.equal(skipped.skipped, true);

    process.env.EMAIL_PROVIDER = 'brevo';
    process.env.BREVO_API_KEY = 'test-key';
    process.env.EMAIL_FROM = 'ti@empresa.com';

    let capturedPayload = null;
    global.fetch = async (_url, options) => {
      capturedPayload = JSON.parse(options.body);
      return {
        ok: true,
        status: 201,
        json: async () => ({ messageId: 'msg-123' })
      };
    };

    const sent = await sendScheduledMaintenanceEmail({
      to: { email: 'ana@empresa.com', name: 'Ana López' },
      equipment: { hostname: 'PC-ANA-01', marca: 'Dell', modelo: 'Latitude 5430', serial: 'SN123' },
      schedule: { fecha_programada: '2026-12-15', hora_programada: '10:00', tecnico_nombre: 'Carlos TI', observaciones_equipo: 'Limpieza' },
      confirmUrl: 'https://sistema-qr.test/api/mantenimientos/confirmar/abc',
      rescheduleUrl: 'https://sistema-qr.test/api/mantenimientos/confirmar/abc?accion=reprogramar'
    });

    assert.equal(sent.skipped, false);
    assert.equal(sent.messageId, 'msg-123');
    assert.ok(capturedPayload.htmlContent.includes('https://sistema-qr.test/api/mantenimientos/confirmar/abc'));
    assert.ok(capturedPayload.htmlContent.includes('?accion=reprogramar'));
    assert.ok(capturedPayload.htmlContent.includes('PC-ANA-01'));
  } finally {
    global.fetch = originalFetch;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('POST /programar envía correo con token y GET /confirmar/:token actualiza confirmación pública', async () => {
  const originalQuery = pool.query;
  const originalFetch = global.fetch;
  const prevEnv = {
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
    BREVO_API_KEY: process.env.BREVO_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM
  };

  let storedToken = null;
  let storedState = null;

  try {
    process.env.EMAIL_PROVIDER = 'brevo';
    process.env.BREVO_API_KEY = 'test-key';
    process.env.EMAIL_FROM = 'ti@empresa.com';

    let sentEmailBody = null;
    global.fetch = async (_url, options) => {
      sentEmailBody = JSON.parse(options.body);
      return { ok: true, status: 201, json: async () => ({ messageId: 'msg-999' }) };
    };

    pool.query = async (sql, params = []) => {
      const auth = sessionFixture(sql, params, { 1: { role: 'tecnico', nombre: 'Carlos TI' } }); if (auth) return auth;
      if (sql.includes('ALTER TABLE mantenimientos')) return { rows: [] };
      if (sql.includes('INSERT INTO mantenimientos')) {
        return {
          rows: [{
            id: 77,
            equipo_id: params[0],
            tipo_mantenimiento: params[1],
            estado: 'programado',
            fecha_programada: params[2],
            hora_programada: params[3],
            turno: params[4],
            tecnico_nombre: params[5],
            observaciones_equipo: params[6]
          }]
        };
      }
      if (sql.includes('FROM equipos WHERE id = $1')) {
        return {
          rows: [{
            id: 10,
            hostname: 'LAP-010',
            marca: 'Lenovo',
            modelo: 'ThinkPad T14',
            serial: 'SER-010',
            personal_asignado: 'Ana López',
            empleado_id: 5
          }]
        };
      }
      if (sql.includes('FROM empleados WHERE id = $1')) {
        return { rows: [{ id: 5, nombre: 'Ana López', email: 'ana@empresa.com' }] };
      }
      if (sql.includes('SET confirmacion_token = $1')) {
        storedToken = params[0];
        storedState = 'pendiente';
        return { rows: [] };
      }
      if (sql.includes('SET correo_confirmacion_enviado = TRUE')) {
        return { rows: [] };
      }
      if (sql.includes('WHERE m.confirmacion_token = $1')) {
        if (params[0] !== storedToken) return { rows: [] };
        return {
          rows: [{
            id: 77,
            fecha_programada: '2026-12-20',
            hora_programada: '11:00',
            tecnico_nombre: 'Carlos TI',
            estado: 'programado',
            hostname: 'LAP-010',
            marca: 'Lenovo',
            modelo: 'ThinkPad T14',
            serial: 'SER-010'
          }]
        };
      }
      if (sql.includes("confirmacion_usuario = 'confirmado'")) {
        storedState = 'confirmado';
        return { rows: [] };
      }
      if (sql.includes("confirmacion_usuario = 'reprogramar_solicitado'")) {
        storedState = 'reprogramar_solicitado';
        return { rows: [] };
      }
      return { rows: [] };
    };

    const tokenJwt = jwt.sign({ id: 1, role: 'tecnico', nombre: 'Carlos TI', session_version: 1 }, JWT_SECRET, {
      algorithm: 'HS256',
      issuer: 'sistema-qr',
      audience: 'sistema-qr-web'
    });

    const createRes = await invokeRouter('POST', '/programar', {
      headers: { Authorization: `Bearer ${tokenJwt}` },
      body: {
        equipo_id: 10,
        tipo_mantenimiento: 'preventivo',
        fecha_programada: '2026-12-20',
        hora_programada: '11:00',
        tecnico_nombre: 'Carlos TI',
        observaciones_equipo: 'Revisión general'
      }
    });

    assert.equal(createRes.statusCode, 201);
    assert.equal(createRes.body.emailNotification.sent, true);
    assert.equal(createRes.body.emailNotification.recipient, 'ana@empresa.com');
    assert.match(storedToken, /^[a-f0-9]{48}$/);
    assert.ok(sentEmailBody.htmlContent.includes(`/api/mantenimientos/confirmar/${storedToken}`));

    const invalidRes = await invokeRouter('GET', '/confirmar/token-invalido');
    assert.equal(invalidRes.statusCode, 404);

    const confirmRes = await invokeRouter('GET', `/confirmar/${storedToken}`);
    assert.equal(confirmRes.statusCode, 200);
    assert.equal(storedState, 'confirmado');
    assert.ok(confirmRes.body.includes('Cita de mantenimiento confirmada'));

    const reschedRes = await invokeRouter('GET', `/confirmar/${storedToken}?accion=reprogramar`);
    assert.equal(reschedRes.statusCode, 200);
    assert.equal(storedState, 'reprogramar_solicitado');
    assert.ok(reschedRes.body.includes('Solicitud de cambio de horario registrada'));
  } finally {
    pool.query = originalQuery;
    global.fetch = originalFetch;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});
