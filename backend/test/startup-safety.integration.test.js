const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { Pool } = require('pg');
const { initializeDatabaseForStartup } = require('../src/services/startup-database.service');

const databaseUrl = process.env.QR_TEST_DATABASE_URL;
test('arranque seguro contra PostgreSQL local desechable', { skip: !databaseUrl && 'Configura QR_TEST_DATABASE_URL con sistema_qr_test local', timeout: 120000 }, async t => {
  const parsed = new URL(databaseUrl);
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsed.hostname) || parsed.pathname !== '/sistema_qr_test') {
    throw new Error('Sólo se permite una base local desechable llamada sistema_qr_test');
  }
  const schema = 'startup_' + crypto.randomBytes(10).toString('hex');
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 10 });
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-startup-'));
  const secret = crypto.randomBytes(48).toString('hex');
  const children = new Set();
  const quote = value => '"' + value.replaceAll('"', '""') + '"';
  const snapshot = async () => {
    const state = {};
    for (const { tablename } of (await pool.query('SELECT tablename FROM pg_tables WHERE schemaname=$1 ORDER BY tablename', [schema])).rows) {
      state[tablename] = (await pool.query(`SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]'::jsonb) AS rows FROM ${quote(schema)}.${quote(tablename)} t`)).rows[0].rows;
    }
    return state;
  };
  const stop = async child => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    await new Promise(resolve => {
      const timeout = setTimeout(() => { child.kill('SIGKILL'); }, 3000);
      timeout.unref();
      child.once('exit', () => { clearTimeout(timeout); resolve(); });
      child.kill();
    });
    children.delete(child);
  };
  const start = async mode => {
    const reservation = net.createServer();
    await new Promise(resolve => reservation.listen(0, '127.0.0.1', resolve));
    const port = reservation.address().port;
    await new Promise(resolve => reservation.close(resolve));
    // No se heredan DATABASE_URL, webhooks, credenciales o configuración del servidor.
    const env = Object.fromEntries(['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA'].filter(key => process.env[key]).map(key => [key, process.env[key]]));
    Object.assign(env, {
      NODE_ENV: 'test', HOST: '127.0.0.1', PORT: String(port),
      DB_HOST: parsed.hostname.replace(/^\[|\]$/g, ''), DB_PORT: parsed.port || '5432',
      DB_USER: decodeURIComponent(parsed.username), DB_PASSWORD: decodeURIComponent(parsed.password),
      DB_NAME: 'sistema_qr_test', DB_SSL: 'false', PGOPTIONS: `-c search_path=${schema}`,
      JWT_SECRET: secret, BOOTSTRAP_ADMIN_USERNAME: 'qa_startup', BOOTSTRAP_ADMIN_PASSWORD: 'Local-Startup-Test-Only!',
    });
    if (mode !== undefined) env.DATABASE_INIT_MODE = mode;
    const child = spawn(process.execPath, [path.resolve(__dirname, '../src/server.js')], { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    children.add(child);
    let logs = '', spawnError;
    child.on('error', error => { spawnError = error; });
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { logs = (logs + chunk).slice(-8000); });
    const base = `http://127.0.0.1:${port}`;
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      if (spawnError) throw spawnError;
      if (child.exitCode !== null) return { child, ready: false, logs, base };
      try {
        const response = await fetch(base + '/health', { signal: AbortSignal.timeout(500) });
        if (response.ok) return { child, ready: true, logs, base };
      } catch { /* El proceso sólo escucha después de terminar la inicialización. */ }
      await delay(100);
    }
    await stop(child);
    throw new Error('El backend no estuvo listo dentro del plazo: ' + logs);
  };
  try {
    await pool.query(`CREATE SCHEMA ${quote(schema)}`);
    await t.test('una instalación vacía permite bootstrap, login y reinicio sin alterar homónimos, roles ni equipos', async () => {
      const initial = await start('bootstrap');
      assert.equal(initial.ready, true, initial.logs);
      const login = await fetch(initial.base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'qa_startup', password: 'Local-Startup-Test-Only!' }) });
      assert.equal(login.status, 200);
      const { token } = await login.json();
      assert.ok(token);
      const category = await fetch(initial.base + '/api/catalogos/tipos-equipo', {
        method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ nombre: 'Categoría QA posterior a las semillas', atributos: [] }),
      });
      assert.equal(category.status, 201, JSON.stringify(await category.clone().json()));
      assert.ok((await category.json()).id > 9);
      const nextState = await pool.query("INSERT INTO estados_equipo(nombre) VALUES ('Estado QA posterior a semillas') RETURNING id");
      assert.ok(nextState.rows[0].id > 4);
      await stop(initial.child);

      await pool.query(`INSERT INTO empleados(nombre,no_empleado,role,estado) VALUES ('Persona homónima','QA-A','supervisor','activo'),('Persona homónima','QA-B','cliente','activo')`);
      const employees = (await pool.query("SELECT id FROM empleados WHERE no_empleado IN ('QA-A','QA-B') ORDER BY no_empleado")).rows;
      await pool.query(`INSERT INTO equipos(hostname,serial,empleado_id,estado_id) VALUES ('QA-A','QA-SERIAL-A',$1,2),('QA-B','QA-SERIAL-B',$2,2)`, employees.map(x => x.id));
      const before = await snapshot();
      const normal = await start();
      assert.equal(normal.ready, true, normal.logs);
      assert.deepEqual(await snapshot(), before);
      assert.equal((await fetch(normal.base + '/api/auth/me', { headers: { Authorization: `Bearer ${token}` } })).status, 200);
      await stop(normal.child);

      const forbidden = await start('bootstrap');
      assert.equal(forbidden.ready, false, 'Bootstrap no debe escuchar sobre un esquema existente');
      assert.equal(forbidden.child.exitCode, 1);
      assert.match(forbidden.logs, /esquema vacío/);
      assert.deepEqual(await snapshot(), before);
    });

    await t.test('dos inicializaciones concurrentes no ejecutan el bootstrap a la vez', async () => {
      const emptySchema = schema + '_empty';
      await pool.query(`CREATE SCHEMA ${quote(emptySchema)}`);
      const emptyPool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${emptySchema}`, max: 10 });
      let release, entered, calls = 0;
      const gate = new Promise(resolve => { release = resolve; });
      const started = new Promise(resolve => { entered = resolve; });
      const first = initializeDatabaseForStartup(emptyPool, async () => { calls++; entered(); await gate; }, 'bootstrap');
      try {
        await started;
        await assert.rejects(initializeDatabaseForStartup(emptyPool, () => { calls++; }, 'bootstrap'), /Otra instancia/);
        assert.equal(calls, 1);
      } finally {
        release(); await first; await emptyPool.end();
        await pool.query(`DROP SCHEMA ${quote(emptySchema)} CASCADE`);
      }
    });

    await t.test('un bootstrap fallido libera el bloqueo y no ejecuta otra estrategia de inicialización', async () => {
      const emptySchema = schema + '_failure';
      await pool.query(`CREATE SCHEMA ${quote(emptySchema)}`);
      const emptyPool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${emptySchema}`, max: 10 });
      const failure = new Error('Fallo simulado antes de escribir');
      let calls = 0;
      try {
        await assert.rejects(initializeDatabaseForStartup(emptyPool, async () => { calls++; throw failure; }, 'bootstrap'), error => error === failure);
        await initializeDatabaseForStartup(emptyPool, async () => { calls++; }, 'bootstrap');
        assert.equal(calls, 2);
      } finally { await emptyPool.end(); await pool.query(`DROP SCHEMA ${quote(emptySchema)} CASCADE`); }
    });
  } finally {
    for (const child of children) await stop(child);
    try { await pool.query(`DROP SCHEMA ${quote(schema)} CASCADE`); } finally { await pool.end(); }
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
