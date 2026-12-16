import { setTimeout as delay } from 'node:timers/promises';

// Destino fijo: este conjunto sólo debe ejecutarse contra el entorno de pruebas.
const base = 'https://sistema-qr-inventario.onrender.com';
const checks = [];

async function check(name, fn) {
  try {
    await fn();
    checks.push({ name, status: 'passed' });
  } catch (error) {
    checks.push({ name, status: 'failed', detail: error.message });
  }
}

async function request(path, options = {}) {
  const response = await fetch(`${base}${path}`, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  });
  return response;
}

await check('Disponibilidad de Render', async () => {
  let response;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      response = await request('/health');
      if (response.ok) break;
    } catch (error) {
      if (attempt === 2) throw error;
    }
    if (attempt < 2) await delay(5000);
  }
  if (!response?.ok) throw new Error(`HTTP ${response?.status ?? 'sin respuesta'}`);
  const body = await response.json();
  if (body.status !== 'OK') throw new Error('Estado de salud inesperado');
});

await check('Frontend disponible', async () => {
  const response = await request('/');
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const html = await response.text();
  if (!html.includes('<div id="root">') || !html.includes('/assets/')) {
    throw new Error('No se encontró el frontend compilado esperado');
  }
});

await check('API protegida sin credenciales', async () => {
  const response = await request('/api/auth/me');
  if (response.status !== 401) throw new Error(`Se esperaba HTTP 401; se recibió ${response.status}`);
});

await check('Validación de credenciales vacías o login local deshabilitado', async () => {
  const cfgRes = await request('/api/auth/microsoft/config');
  const cfg = cfgRes.ok ? await cfgRes.json().catch(() => ({})) : {};
  const response = await request('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  });
  const expected = cfg.localLoginEnabled === false ? 403 : 400;
  if (response.status !== expected) throw new Error(`Se esperaba HTTP ${expected}; se recibió ${response.status}`);
});

const report = { target: base, timestamp: new Date().toISOString(), checks };
console.log(JSON.stringify(report, null, 2));
if (checks.some((item) => item.status === 'failed')) process.exitCode = 1;
