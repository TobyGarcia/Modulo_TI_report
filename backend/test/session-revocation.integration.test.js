const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const databaseUrl = process.env.QR_TEST_DATABASE_URL;
test('revocación de sesiones: credenciales y API reales con PostgreSQL local', {
  skip: !databaseUrl && 'Requiere una base desechable local sistema_qr_test'
}, async t => {
  const parsed = new URL(databaseUrl);
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsed.hostname) || parsed.pathname !== '/sistema_qr_test') {
    throw new Error('Sólo se permite PostgreSQL local desechable sistema_qr_test');
  }
  const schema = 'revocation_' + crypto.randomBytes(10).toString('hex');
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 6 });
  const dbPath = require.resolve('../src/config/db');
  const previousDb = require.cache[dbPath], previousSecret = process.env.JWT_SECRET;
  const authPath = require.resolve('../src/routes/auth.routes');
  const migration = fs.readFileSync(path.join(__dirname, '../migrations/20261214_session_revocation.sql'), 'utf8');
  let server, base, admin, clientPin = '0123', targetPassword = 'Target-Test-Only-A!';
  const rootPassword = 'Root-Test-Only-A!', clientPassword = 'Client-Test-Only-A!';
  const request = async (method, route, token, body) => {
    const response = await fetch(base + route, { method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, data: await response.json() };
  };
  const login = async (username, password) => {
    const response = await request('POST', '/auth/login', null, { username, password });
    assert.equal(response.status, 200, JSON.stringify(response.data));
    return response.data.token;
  };
  const pinLogin = async pin => {
    const response = await request('POST', '/auth/cliente-pin', null, { pin });
    assert.equal(response.status, 200, JSON.stringify(response.data));
    return response.data.token;
  };
  const version = async id => (await pool.query('SELECT session_version FROM usuarios WHERE id=$1', [id])).rows[0].session_version;
  const revoked = async token => {
    const before = (await pool.query('SELECT * FROM usuarios WHERE id=4')).rows;
    for (const [method, route, body] of [
      ['GET', '/auth/me'], ['GET', '/usuarios'],
      ['PUT', '/usuarios/4', { nombre: 'Intento denegado', username: 'qa_other', role: 'tecnico' }]
    ]) assert.equal((await request(method, route, token, body)).status, 401, `${method} ${route}`);
    assert.deepEqual((await pool.query('SELECT * FROM usuarios WHERE id=4')).rows, before);
  };
  try {
    await pool.query(`CREATE SCHEMA "${schema}"`);
    await pool.query(`
      CREATE TABLE empleados (id serial PRIMARY KEY, nombre text, no_empleado text, empresa text, area text, puesto text,
        email text, role text, estado text DEFAULT 'activo', base_id int, created_at timestamp DEFAULT now(), updated_at timestamp DEFAULT now());
      CREATE TABLE usuarios (id serial PRIMARY KEY, nombre text, username text UNIQUE, email text, password_hash text NOT NULL,
        role text, empleado_id int REFERENCES empleados(id), pin_hash text, created_at timestamp DEFAULT now());
      CREATE TABLE catalogos_empresas (id int PRIMARY KEY, nombre text, acronimo text);
      INSERT INTO catalogos_empresas VALUES (1,'Empresa QA','QA');
      CREATE TABLE equipos (id serial PRIMARY KEY, empleado_id int, personal_asignado text, area text, empresa text, estado_id int);
      INSERT INTO empleados (id,nombre,role,empresa,area) VALUES
        (1,'Administrador QA','admin','Empresa QA','TI'),(2,'Administrador objetivo','admin','Empresa QA','TI'),
        (3,'Cliente QA','cliente','Empresa QA','TI'),(4,'Técnico sin cambios','tecnico','Empresa QA','TI'),
        (5,'Cliente nuevo','cliente','Empresa QA','TI');
    `);
    const initial = [
      [1, 'qa_admin', 'admin', rootPassword, null], [2, 'qa_target', 'admin', targetPassword, null],
      [3, 'qa_client', 'cliente', clientPassword, clientPin], [4, 'qa_other', 'tecnico', 'Other-Test-Only-A!', null]
    ];
    for (const [id, username, role, password, pin] of initial) {
      await pool.query(`INSERT INTO usuarios(id,nombre,username,role,empleado_id,password_hash,pin_hash)
        VALUES($1,$2,$2,$3,$1,$4,$5)`, [id, username, role, await bcrypt.hash(password, 4), pin ? await bcrypt.hash(pin, 4) : null]);
    }
    await pool.query("SELECT setval(pg_get_serial_sequence('usuarios','id'),4,true)");
    const originalUsers = (await pool.query('SELECT * FROM usuarios ORDER BY id')).rows;
    await pool.query(migration);
    assert.deepEqual((await pool.query('SELECT * FROM usuarios ORDER BY id')).rows.map(({ session_version, ...row }) => row), originalUsers);
    process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
    require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: pool };

    // A fresh auth router gives each scenario its own production rate limiter.
    // No limiter is disabled or bypassed, and all HTTP servers bind loopback only.
    t.beforeEach(async () => {
      delete require.cache[authPath];
      const app = express();
      app.use(express.json());
      for (const name of ['auth', 'usuarios', 'empleados']) app.use('/api/' + name, require('../src/routes/' + name + '.routes'));
      server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
      base = `http://127.0.0.1:${server.address().port}/api`;
      admin = await login('qa_admin', rootPassword);
    });
    t.afterEach(async () => {
      if (server) { await new Promise(resolve => server.close(resolve)); server = null; }
    });

    await t.test('migración repetible conserva usuarios y versiones; tokens anteriores al formato nuevo se rechazan', async () => {
      const before = (await pool.query('SELECT * FROM usuarios ORDER BY id')).rows;
      await pool.query(migration);
      await pool.query(migration);
      assert.deepEqual((await pool.query('SELECT * FROM usuarios ORDER BY id')).rows, before);
      const claims = { id: 1, empleado_id: 1, role: 'admin' };
      const sign = payload => jwt.sign(payload, process.env.JWT_SECRET,
        { algorithm: 'HS256', issuer: 'sistema-qr', audience: 'sistema-qr-web', expiresIn: '1h' });
      await revoked(sign(claims));
      for (const invalid of [null, 0, -1, '1', 1.5, 999]) await revoked(sign({ ...claims, session_version: invalid }));
      assert.equal((await request('GET', '/usuarios', admin)).status, 200);
    });

    await t.test('cambiar contraseña desde Usuarios revoca todas las sesiones de esa cuenta y conserva las demás', async () => {
      const first = await login('qa_target', targetPassword), second = await login('qa_target', targetPassword);
      const other = await login('qa_other', 'Other-Test-Only-A!');
      const oldVersion = await version(2), oldPassword = targetPassword;
      targetPassword = 'Target-Test-Only-B!';
      const response = await request('PUT', '/usuarios/2', admin,
        { nombre: 'Administrador objetivo', username: 'qa_target', role: 'admin', password: targetPassword });
      assert.equal(response.status, 200, JSON.stringify(response.data));
      assert.equal(await version(2), oldVersion + 1);
      await revoked(first); await revoked(second);
      assert.equal((await request('POST', '/auth/login', null, { username: 'qa_target', password: oldPassword })).status, 401);
      const current = await login('qa_target', targetPassword);
      assert.equal((await request('GET', '/usuarios', current)).status, 200);
      assert.equal((await request('GET', '/auth/me', other)).status, 200);
      assert.equal((await request('GET', '/auth/me', admin)).status, 200);
      assert.equal((await request('PUT', '/usuarios/4', current,
        { nombre: 'Técnico actualizado', username: 'qa_other', role: 'tecnico' })).status, 200);
      assert.equal((await request('GET', '/auth/me', other)).status, 200);
    });

    await t.test('cambiar contraseña desde Personal revoca el token anterior y admite el nuevo', async () => {
      const previous = await login('qa_target', targetPassword), oldVersion = await version(2);
      targetPassword = 'Target-Test-Only-C!';
      const response = await request('PUT', '/empleados/2', admin, { nombre: 'Administrador objetivo',
        username: 'qa_target', password: targetPassword, role: 'admin', estado: 'activo', empresa: 'Empresa QA', area: 'TI' });
      assert.equal(response.status, 200, JSON.stringify(response.data));
      assert.equal(await version(2), oldVersion + 1);
      await revoked(previous);
      assert.equal((await request('GET', '/usuarios', await login('qa_target', targetPassword))).status, 200);
    });

    for (const [route, field] of [['/usuarios/3/generar-pin', 'generated_pin'], ['/empleados/3/generar-pin', 'pin']]) {
      await t.test(`renovar PIN en ${route} revoca las sesiones iniciadas tanto por PIN como por contraseña`, async () => {
        const previousPin = await pinLogin(clientPin), previousPassword = await login('qa_client', clientPassword);
        const oldVersion = await version(3);
        const response = await request('POST', route, admin, {});
        assert.equal(response.status, 200, JSON.stringify(response.data));
        clientPin = response.data[field];
        assert.match(clientPin, /^\d{4}$/);
        assert.equal(await version(3), oldVersion + 1);
        await revoked(previousPin); await revoked(previousPassword);
        const currentPin = await pinLogin(clientPin), currentPassword = await login('qa_client', clientPassword);
        assert.equal((await request('GET', '/auth/me', currentPin)).status, 200);
        assert.equal((await request('GET', '/auth/me', currentPassword)).status, 200);
        assert.equal(jwt.decode(currentPin).session_version, oldVersion + 1);
      });
    }

    await t.test('cambiar la contraseña de un cliente también revoca los tokens emitidos mediante PIN', async () => {
      const previous = await pinLogin(clientPin), oldVersion = await version(3);
      const response = await request('PUT', '/usuarios/3', admin,
        { nombre: 'Cliente QA', username: 'qa_client', role: 'cliente', password: 'Client-Test-Only-B!' });
      assert.equal(response.status, 200, JSON.stringify(response.data));
      assert.equal(await version(3), oldVersion + 1);
      await revoked(previous);
      assert.equal((await request('GET', '/auth/me', await pinLogin(clientPin))).status, 200);
      assert.equal((await request('GET', '/auth/me', await login('qa_client', 'Client-Test-Only-B!'))).status, 200);
    });

    await t.test('editar datos o volver a guardar los mismos hashes no revoca una sesión válida', async () => {
      const previous = await login('qa_target', targetPassword), oldVersion = await version(2);
      const response = await request('PUT', '/usuarios/2', admin,
        { nombre: 'Nombre actualizado', username: 'qa_target', role: 'admin', email: 'qa@example.invalid' });
      assert.equal(response.status, 200);
      await pool.query('UPDATE usuarios SET password_hash=password_hash,pin_hash=pin_hash WHERE id=2');
      assert.equal(await version(2), oldVersion);
      assert.equal((await request('GET', '/usuarios', previous)).status, 200);
    });

    await t.test('el cambio y su revocación son atómicos: rollback conserva el token y restaurar un hash no lo resucita', async () => {
      const previous = await login('qa_target', targetPassword), oldVersion = await version(2);
      const originalHash = (await pool.query('SELECT password_hash FROM usuarios WHERE id=2')).rows[0].password_hash;
      const newHash = await bcrypt.hash('Temporary-Test-Only!', 4);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const updated = await client.query('UPDATE usuarios SET password_hash=$1 WHERE id=2 RETURNING session_version', [newHash]);
        assert.equal(updated.rows[0].session_version, oldVersion + 1);
        assert.equal((await request('GET', '/usuarios', previous)).status, 200);
        await client.query('ROLLBACK');
      } finally { await client.query('ROLLBACK'); client.release(); }
      assert.equal(await version(2), oldVersion);
      assert.equal((await request('GET', '/usuarios', previous)).status, 200);
      await pool.query('UPDATE usuarios SET password_hash=$1 WHERE id=2', [newHash]);
      await revoked(previous);
      await pool.query('UPDATE usuarios SET password_hash=$1 WHERE id=2', [originalHash]);
      assert.equal(await version(2), oldVersion + 2);
      await revoked(previous);
      await pool.query(migration);
      assert.equal(await version(2), oldVersion + 2);
      assert.equal((await request('GET', '/usuarios', await login('qa_target', targetPassword))).status, 200);
    });

    await t.test('dos cambios simultáneos incrementan dos veces la versión sin reactivar tokens anteriores', async () => {
      const previous = await login('qa_target', targetPassword), oldVersion = await version(2);
      const hashes = await Promise.all(['Concurrent-Test-A!', 'Concurrent-Test-B!'].map(value => bcrypt.hash(value, 4)));
      await Promise.all(hashes.map(hash => pool.query('UPDATE usuarios SET password_hash=$1 WHERE id=2', [hash])));
      assert.equal(await version(2), oldVersion + 2);
      await revoked(previous);
      await pool.query('UPDATE usuarios SET session_version=1 WHERE id=2');
      assert.equal(await version(2), oldVersion + 2);
      await revoked(previous);
    });

    await t.test('un cambio durante el login no entrega un token vigente a quien presentó la credencial anterior', async () => {
      const originalCompare = bcrypt.compare;
      let rotated = false;
      bcrypt.compare = async (value, hash) => {
        const valid = await originalCompare(value, hash);
        if (value === clientPin && valid && !rotated) {
          rotated = true;
          await pool.query('UPDATE usuarios SET pin_hash=$1 WHERE id=3', [await bcrypt.hash('9876', 4)]);
        }
        return valid;
      };
      let stale;
      try { stale = await pinLogin(clientPin); }
      finally { bcrypt.compare = originalCompare; }
      assert.ok(rotated);
      await revoked(stale);
      clientPin = '9876';
      assert.equal((await request('GET', '/auth/me', await pinLogin(clientPin))).status, 200);
    });

    await t.test('una cuenta nueva recibe una versión inicial y su primera renovación también revoca sesiones', async () => {
      // Only one active PIN in this scenario, avoiding accidental random collisions.
      await pool.query('UPDATE usuarios SET pin_hash=NULL WHERE id=3');
      const created = await request('POST', '/empleados/5/generar-pin', admin, {});
      assert.equal(created.status, 200, JSON.stringify(created.data));
      const newUser = (await pool.query('SELECT id,session_version FROM usuarios WHERE empleado_id=5')).rows[0];
      assert.equal(newUser.session_version, 1);
      const previous = await pinLogin(created.data.pin);
      const renewed = await request('POST', '/empleados/5/generar-pin', admin, {});
      assert.equal(renewed.status, 200);
      assert.equal(await version(newUser.id), 2);
      await revoked(previous);
      assert.equal((await request('GET', '/auth/me', await pinLogin(renewed.data.pin))).status, 200);
    });
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await pool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
    await pool.end();
    if (previousDb) require.cache[dbPath] = previousDb; else delete require.cache[dbPath];
    if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret;
  }
});
