const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { initializeDatabaseForStartup } = require('../src/services/startup-database.service');

const databaseUrl = process.env.QR_TEST_DATABASE_URL;
process.env.ENABLE_LEGACY_CLIENT_PIN = 'true'; // Revocation remains covered for installations in transition.
process.env.ENABLE_LEGACY_CLIENT_PASSWORD = 'true';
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
  const accessMigration = fs.readFileSync(path.join(__dirname, '../migrations/20261214_session_access_revocation.sql'), 'utf8');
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
        (5,'Cliente nuevo','cliente','Empresa QA','TI'),(7,'Empleado alternativo','tecnico','Empresa QA','TI'),
        (8,'Empleado inactivo','admin','Empresa QA','TI');
      UPDATE empleados SET estado='inactivo' WHERE id=8;
      INSERT INTO equipos(empleado_id,personal_asignado,area,empresa,estado_id) VALUES(2,'Administrador objetivo','TI','QA',2);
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
    await pool.query(accessMigration);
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

    const editAccount = body => request('PUT', '/usuarios/2', admin, { nombre: 'Administrador objetivo', username: 'qa_target', ...body });
    const editEmployee = body => request('PUT', '/empleados/2', admin, { nombre: 'Administrador objetivo',
      username: 'qa_target', role: 'admin', estado: 'activo', empresa: 'Empresa QA', area: 'TI', ...body });
    const identitySnapshot = async () => ({
      accounts: (await pool.query('SELECT * FROM usuarios ORDER BY id')).rows,
      employees: (await pool.query('SELECT * FROM empleados ORDER BY id')).rows,
      equipment: (await pool.query('SELECT * FROM equipos ORDER BY id')).rows
    });

    await t.test('el arranque de producción security-only conserva todos los datos y no ejecuta limpiezas', async () => {
      const previous = await login('qa_target', targetPassword), before = await identitySnapshot();
      await initializeDatabaseForStartup(pool, () => { throw new Error('El despliegue no debe ejecutar bootstrap'); }, 'security-only');
      assert.deepEqual(await identitySnapshot(), before);
      assert.equal((await request('GET', '/usuarios', previous)).status, 200);
    });

    await t.test('cambiar rol desde Personal y restaurarlo nunca reactiva el token anterior', async () => {
      const previous = await login('qa_target', targetPassword), other = await login('qa_other', 'Other-Test-Only-A!');
      const oldVersion = await version(2);
      assert.equal((await editEmployee({ role: 'tecnico' })).status, 200);
      assert.ok(await version(2) > oldVersion);
      await revoked(previous);
      const technician = await login('qa_target', targetPassword);
      assert.equal((await request('GET', '/auth/me', technician)).data.user.role, 'tecnico');
      assert.equal((await request('GET', '/usuarios', technician)).status, 403);
      assert.equal((await editEmployee({ role: 'admin' })).status, 200);
      await revoked(previous); await revoked(technician);
      assert.equal((await request('GET', '/usuarios', await login('qa_target', targetPassword))).status, 200);
      assert.equal((await request('GET', '/auth/me', other)).status, 200);
    });

    await t.test('Usuarios cambia el rol canónico y revoca tanto al bajarlo como al restaurarlo', async () => {
      const previous = await login('qa_target', targetPassword);
      assert.equal((await editAccount({ role: 'tecnico' })).status, 200);
      assert.equal((await pool.query('SELECT role FROM empleados WHERE id=2')).rows[0].role, 'tecnico');
      await revoked(previous);
      const technician = await login('qa_target', targetPassword);
      assert.equal((await request('GET', '/usuarios', technician)).status, 403);
      assert.equal((await editAccount({ role: 'admin' })).status, 200);
      await revoked(previous); await revoked(technician);
      assert.equal((await request('GET', '/usuarios', await login('qa_target', targetPassword))).status, 200);
    });

    await t.test('desactivar con DELETE de Personal y reactivar con PUT no recupera sesiones antiguas', async () => {
      const previous = await login('qa_target', targetPassword), before = await version(2);
      assert.equal((await request('DELETE', '/empleados/2', admin)).status, 200);
      assert.equal(await version(2), before + 1);
      await revoked(previous);
      assert.equal((await request('POST', '/auth/login', null, { username: 'qa_target', password: targetPassword })).status, 401);
      const inactiveVersion = await version(2);
      assert.equal((await editEmployee({ estado: 'activo' })).status, 200);
      assert.ok(await version(2) > inactiveVersion);
      await revoked(previous);
      assert.equal((await request('GET', '/usuarios', await login('qa_target', targetPassword))).status, 200);
    });

    await t.test('desactivar y reactivar un cliente revoca permanentemente tokens de PIN y contraseña', async () => {
      const previousPin = await pinLogin(clientPin), previousPassword = await login('qa_client', 'Client-Test-Only-B!');
      const body = { nombre: 'Cliente QA', username: 'qa_client', role: 'cliente', empresa: 'Empresa QA', area: 'TI' };
      assert.equal((await request('PUT', '/empleados/3', admin, { ...body, estado: 'inactivo' })).status, 200);
      await revoked(previousPin); await revoked(previousPassword);
      assert.equal((await request('POST', '/auth/cliente-pin', null, { pin: clientPin })).status, 401);
      assert.equal((await request('PUT', '/empleados/3', admin, { ...body, estado: 'activo' })).status, 200);
      await revoked(previousPin); await revoked(previousPassword);
      assert.equal((await request('GET', '/auth/me', await pinLogin(clientPin))).status, 200);
      assert.equal((await request('GET', '/auth/me', await login('qa_client', 'Client-Test-Only-B!'))).status, 200);
    });

    await t.test('vincular a otra persona hereda su rol y volver a la original no reactiva ningún token anterior', async () => {
      const previous = await login('qa_target', targetPassword), before = await version(2);
      const equipment = (await pool.query('SELECT * FROM equipos ORDER BY id')).rows;
      const relinked = await editAccount({ empleado_id: 7 });
      assert.equal(relinked.status, 200, JSON.stringify(relinked.data));
      assert.equal(relinked.data.empleado_id, 7); assert.equal(relinked.data.role, 'tecnico');
      assert.ok(await version(2) > before);
      await revoked(previous);
      const alternate = await login('qa_target', targetPassword);
      const profile = await request('GET', '/auth/me', alternate);
      assert.equal(profile.data.user.empleado_id, 7); assert.equal(profile.data.user.role, 'tecnico');
      assert.equal((await request('GET', '/usuarios', alternate)).status, 403);
      assert.equal((await editAccount({ empleado_id: 2 })).status, 200);
      await revoked(previous); await revoked(alternate);
      assert.equal((await request('GET', '/usuarios', await login('qa_target', targetPassword))).status, 200);
      assert.deepEqual((await pool.query('SELECT * FROM equipos ORDER BY id')).rows, equipment);
    });

    await t.test('quitar el vínculo y restaurarlo también invalida tokens sin claim de empleado', async () => {
      const previous = await login('qa_target', targetPassword);
      const { empleado_id, ...claims } = jwt.decode(previous);
      const withoutEmployee = jwt.sign(claims, process.env.JWT_SECRET, { algorithm: 'HS256' });
      assert.equal((await request('GET', '/auth/me', withoutEmployee)).status, 200);
      assert.equal((await editAccount({ empleado_id: null })).status, 200);
      await revoked(previous); await revoked(withoutEmployee);
      assert.equal((await request('POST', '/auth/login', null, { username: 'qa_target', password: targetPassword })).status, 401);
      assert.equal((await editAccount({ empleado_id: 2 })).status, 200);
      await revoked(previous); await revoked(withoutEmployee);
      assert.equal((await request('GET', '/usuarios', await login('qa_target', targetPassword))).status, 200);
    });

    await t.test('cambios directos de rol técnico y vínculo en SQL no resucitan JWT al restaurar los valores', async () => {
      const previous = await login('qa_target', targetPassword);
      for (const [change, restore] of [
        ["UPDATE usuarios SET role='tecnico' WHERE id=2", "UPDATE usuarios SET role='admin' WHERE id=2"],
        ['UPDATE usuarios SET empleado_id=7 WHERE id=2', 'UPDATE usuarios SET empleado_id=2 WHERE id=2']
      ]) {
        const oldVersion = await version(2);
        await pool.query(change); await revoked(previous);
        await pool.query(restore); await revoked(previous);
        assert.equal(await version(2), oldVersion + 2);
      }
      assert.equal((await request('GET', '/usuarios', await login('qa_target', targetPassword))).status, 200);
    });

    await t.test('la revocación de Personal cubre todas las cuentas del empleado y conserva las ajenas', async () => {
      await pool.query(`INSERT INTO usuarios(id,nombre,username,role,empleado_id,password_hash)
        VALUES(6,'Alias QA','qa_alias','admin',2,$1)`, [await bcrypt.hash('Alias-Test-Only!', 4)]);
      try {
        const first = await login('qa_target', targetPassword), alias = await login('qa_alias', 'Alias-Test-Only!');
        const other = await login('qa_other', 'Other-Test-Only-A!');
        const before = [await version(2), await version(6)];
        await pool.query("UPDATE empleados SET estado='inactivo' WHERE id=2");
        await revoked(first); await revoked(alias);
        await pool.query("UPDATE empleados SET estado='activo' WHERE id=2");
        await revoked(first); await revoked(alias);
        assert.deepEqual([await version(2), await version(6)], before.map(value => value + 2));
        assert.equal((await request('GET', '/auth/me', other)).status, 200);
        assert.equal((await request('GET', '/usuarios', await login('qa_alias', 'Alias-Test-Only!'))).status, 200);
      } finally {
        await pool.query("UPDATE empleados SET estado='activo' WHERE id=2");
        await pool.query('DELETE FROM usuarios WHERE id=6');
      }
    });

    await t.test('guardar los mismos permisos, estado y vínculo y repetir ambas migraciones conserva la sesión', async () => {
      const previous = await login('qa_target', targetPassword), before = await version(2);
      assert.equal((await editAccount({ role: 'admin', empleado_id: 2 })).status, 200);
      assert.equal((await editEmployee({ role: 'admin', estado: 'activo' })).status, 200);
      await pool.query('UPDATE usuarios SET role=role,empleado_id=empleado_id WHERE id=2');
      await pool.query('UPDATE empleados SET role=role,estado=estado WHERE id=2');
      const snapshot = await identitySnapshot();
      await pool.query(migration); await pool.query(accessMigration);
      await pool.query(accessMigration);
      assert.deepEqual(await identitySnapshot(), snapshot);
      assert.equal(await version(2), before);
      assert.equal((await request('GET', '/usuarios', previous)).status, 200);
    });

    await t.test('vínculos inexistentes, ocupados, inactivos y elevación de rol implícita se rechazan sin cambios', async () => {
      const previous = await login('qa_target', targetPassword), before = await identitySnapshot();
      for (const [body, status] of [
        [{ empleado_id: 99999 }, 400], [{ empleado_id: true }, 400], [{ empleado_id: 1 }, 409],
        [{ empleado_id: 8 }, 400], [{ empleado_id: 7, role: 'admin' }, 400]
      ]) assert.equal((await editAccount(body)).status, status);
      assert.deepEqual(await identitySnapshot(), before);
      assert.equal((await request('GET', '/usuarios', previous)).status, 200);
    });

    await t.test('cliente y técnico no pueden cambiar permisos o vínculos ni provocar revocaciones ajenas', async () => {
      const client = await pinLogin(clientPin), technician = await login('qa_other', 'Other-Test-Only-A!');
      const before = await identitySnapshot();
      for (const auth of [client, technician]) {
        assert.equal((await request('PUT', '/usuarios/2', auth, { nombre: 'No autorizado', username: 'qa_target', role: 'cliente', empleado_id: 7 })).status, 403);
        assert.equal((await request('PUT', '/empleados/2', auth, { estado: 'inactivo', role: 'cliente' })).status, 403);
      }
      assert.deepEqual(await identitySnapshot(), before);
    });

    await t.test('una cuenta alternativa no permite modificar el rol de la cuenta maestra protegida', async () => {
      await pool.query(`INSERT INTO usuarios(id,nombre,username,role,empleado_id,password_hash)
        VALUES(10,'Maestra ficticia','postgres','admin',2,$1)`, [await bcrypt.hash('Master-Test-Only!', 4)]);
      try {
        const previous = await login('qa_target', targetPassword), before = await identitySnapshot();
        assert.equal((await editAccount({ role: 'tecnico' })).status, 403);
        assert.deepEqual(await identitySnapshot(), before);
        assert.equal((await request('GET', '/usuarios', previous)).status, 200);
      } finally { await pool.query('DELETE FROM usuarios WHERE id=10'); }
    });

    await t.test('un fallo al guardar Usuarios revierte también el rol de Personal y las revocaciones', async () => {
      const previous = await login('qa_target', targetPassword), before = await identitySnapshot();
      await pool.query(`CREATE FUNCTION reject_identity_test() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN IF NEW.nombre='FAIL-ACCOUNT-UPDATE' THEN RAISE EXCEPTION 'forced identity test failure'; END IF; RETURN NEW; END; $$;
        CREATE TRIGGER reject_identity_test BEFORE UPDATE ON usuarios FOR EACH ROW EXECUTE FUNCTION reject_identity_test();`);
      try {
        assert.equal((await editAccount({ nombre: 'FAIL-ACCOUNT-UPDATE', role: 'tecnico' })).status, 500);
        assert.deepEqual(await identitySnapshot(), before);
        assert.equal((await request('GET', '/usuarios', previous)).status, 200);
      } finally { await pool.query('DROP TRIGGER reject_identity_test ON usuarios; DROP FUNCTION reject_identity_test()'); }
    });

    await t.test('rollback de cambios de identidad conserva versiones y sesiones originales', async () => {
      const previous = await login('qa_target', targetPassword), before = await identitySnapshot();
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("UPDATE empleados SET role='tecnico',estado='inactivo' WHERE id=2");
        await client.query('UPDATE usuarios SET empleado_id=7 WHERE id=2');
      } finally { await client.query('ROLLBACK'); client.release(); }
      assert.deepEqual(await identitySnapshot(), before);
      assert.equal((await request('GET', '/usuarios', previous)).status, 200);
    });

    await t.test('cambios concurrentes que vuelven al rol, estado o vínculo original mantienen revocados los JWT', async () => {
      const previous = await login('qa_target', targetPassword);
      for (const sql of [
        "UPDATE empleados SET estado=CASE WHEN estado='activo' THEN 'inactivo' ELSE 'activo' END WHERE id=2",
        "UPDATE empleados SET role=CASE WHEN role='admin' THEN 'tecnico' ELSE 'admin' END WHERE id=2",
        'UPDATE usuarios SET empleado_id=CASE WHEN empleado_id=2 THEN 7 ELSE 2 END WHERE id=2'
      ]) {
        const before = await version(2);
        await Promise.all([pool.query(sql), pool.query(sql)]);
        assert.equal(await version(2), before + 2);
        await revoked(previous);
      }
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
