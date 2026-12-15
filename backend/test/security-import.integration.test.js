const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { ensureDomainTables } = require('../src/services/equipment-domain.service');

const databaseUrl = process.env.QR_TEST_DATABASE_URL;
process.env.ENABLE_LEGACY_CLIENT_PIN = 'true'; // Explicit compatibility coverage; off in normal operation.
test('seguridad e importación atómica con PostgreSQL local real', { skip: !databaseUrl && 'Configura QR_TEST_DATABASE_URL con una base desechable local sistema_qr_test' }, async t => {
  const parsed = new URL(databaseUrl);
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsed.hostname) || parsed.pathname !== '/sistema_qr_test') {
    throw new Error('Sólo se permite una base local desechable llamada sistema_qr_test');
  }
  const schema = 'security_' + crypto.randomBytes(10).toString('hex');
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 10 });
  const dbPath = require.resolve('../src/config/db');
  const oldDb = require.cache[dbPath], oldSecret = process.env.JWT_SECRET;
  let server;
  try {
    await pool.query(`CREATE SCHEMA "${schema}"`);
    await pool.query(`
      CREATE TABLE empleados (id int PRIMARY KEY, nombre text, role text, estado text DEFAULT 'activo', area text, puesto text, email text, empresa text, base_id int DEFAULT 1);
      CREATE TABLE usuarios (id int PRIMARY KEY, username text, empleado_id int REFERENCES empleados(id), nombre text, password_hash text, pin_hash text, role text);
      INSERT INTO empleados (id,nombre,role,area) VALUES (1,'Cliente','cliente','TI'),(2,'Técnico','tecnico','TI'),(3,'Supervisor','supervisor','TI'),(4,'Admin','admin','TI'),(5,'Otro cliente','cliente','OTRA'),(6,'Otro técnico','tecnico','OTRA');
      UPDATE empleados SET base_id=2 WHERE id IN (5,6);
      INSERT INTO usuarios(id,username,empleado_id) SELECT id,'test-'||id,id FROM empleados;
      CREATE TABLE estados_equipo (id int PRIMARY KEY, nombre text);
      INSERT INTO estados_equipo VALUES (1,'Resguardo'),(2,'Asignado'),(4,'Baja'),(6,'Por validar');
      CREATE TABLE tipos_equipo (id int PRIMARY KEY, nombre text);
      INSERT INTO tipos_equipo VALUES (1,'Computadora');
      CREATE TABLE equipos (id serial PRIMARY KEY, serial varchar(100) UNIQUE, uuid_hardware varchar(64), hostname varchar(100),
        estado_id int REFERENCES estados_equipo(id), tipo_equipo_id int REFERENCES tipos_equipo(id), empleado_id int REFERENCES empleados(id),
        item int, personal_asignado text, ciudad text, marca varchar(100), modelo varchar(100), so varchar(100), cpu varchar(150),
        ram_capacidad varchar(50), disco_capacidad varchar(50), gpu_tipo text, gpu_modelo varchar(100), estado_fisico text,
        mac_wifi varchar(50), uso_recomendado text, observaciones text, area text, empresa text,
        bitlocker_habilitado boolean, bitlocker_identificador text, bitlocker_clave text, updated_at timestamp DEFAULT now());
      CREATE UNIQUE INDEX equipos_uuid_hardware_unique ON equipos(LOWER(uuid_hardware)) WHERE uuid_hardware IS NOT NULL AND TRIM(uuid_hardware) <> '';
      CREATE TABLE equipos_auditorias (id serial PRIMARY KEY, equipo_id int REFERENCES equipos(id), source_hash varchar(64) UNIQUE NOT NULL,
        uuid_hardware varchar(64), numero_serie varchar(100), hostname varchar(150), fecha_recoleccion timestamp, metodo_coincidencia text,
        origen_archivo text, general_json jsonb, inventario_json jsonb);
      CREATE TABLE salidas_equipos (id serial PRIMARY KEY, equipo_id int REFERENCES equipos(id), empleado_id int REFERENCES empleados(id), estado text, solicitante_nombre text, firma_jefe text);
      CREATE TABLE asignaciones (id serial PRIMARY KEY, equipo_id int, empleado_id int, tipo_movimiento text, motivo text, usuario_id int, observaciones text, firma_ti text);
      CREATE TABLE historial_asignaciones (LIKE asignaciones INCLUDING ALL);
      CREATE TABLE mantenimientos (id int PRIMARY KEY, fecha_realizado timestamp, trabajo_realizado text, material_utilizado text);
      CREATE TABLE tickets_mantenimiento (id serial PRIMARY KEY, folio text UNIQUE, empleado_id int REFERENCES empleados(id),
        tecnico_id int REFERENCES usuarios(id), base_id int, equipo_id int REFERENCES equipos(id), mantenimiento_id int,
        solicitante_nombre text, tipo_servicio text, categoria_falla text, descripcion_problema text, area_afectada text,
        prioridad text, estado text, tecnico_nombre text, fecha_programada_atencion timestamp, fecha_abierto timestamp,
        fecha_inicio_atencion timestamp, fecha_resolucion timestamp, motivo_rechazo text, diagnostico_tecnico text,
        solucion_tecnico text, calificacion_servicio int, calificacion_pendiente boolean DEFAULT true, comentarios_cierre text,
        fecha_calificacion timestamp, cliente_token_hash text, created_at timestamp DEFAULT now(), updated_at timestamp DEFAULT now());
      CREATE TABLE mensajes_tickets (id serial PRIMARY KEY, ticket_id int REFERENCES tickets_mantenimiento(id), autor_id int,
        autor_nombre text, autor_rol text, contenido text, created_at timestamp DEFAULT now());
      CREATE TABLE ticket_email_logs (id serial PRIMARY KEY, ticket_id int REFERENCES tickets_mantenimiento(id), evento varchar(50),
        destinatario varchar(255), asunto varchar(255), proveedor varchar(50), estado varchar(30), provider_message_id varchar(255),
        adjunto_nombre varchar(255), error_detalle text, created_at timestamp DEFAULT now());
      INSERT INTO equipos (serial,uuid_hardware,hostname,estado_id,tipo_equipo_id,empleado_id,personal_asignado,area,empresa,bitlocker_clave)
      VALUES ('OWN-1','11111111-1111-4111-8111-111111111111','ASIGNADO-1',2,1,1,'Cliente','TI','TEST','SECRET-OWN'),
             ('OTHER-1','22222222-2222-4222-8222-222222222222','ASIGNADO-2',2,1,5,'Otro cliente','OTRA','TEST','SECRET-OTHER');
      INSERT INTO historial_asignaciones(equipo_id,empleado_id,tipo_movimiento,motivo) VALUES (1,1,'asignacion','Historial anterior');
      INSERT INTO salidas_equipos(equipo_id,empleado_id,estado,solicitante_nombre,firma_jefe) VALUES (1,1,'pendiente','Cliente','SECRET-SIGNATURE');
      INSERT INTO tickets_mantenimiento(id,folio,empleado_id,tecnico_id,base_id,equipo_id,estado) VALUES
        (1,'SEC-OWN',1,2,1,1,'en_proceso'),(2,'SEC-OTHER',5,6,2,2,'cerrado'),
        (3,'SEC-OTHER-BASE',5,NULL,2,2,'nuevo'),(4,'SEC-SAME-BASE',1,NULL,1,1,'nuevo');
      INSERT INTO mensajes_tickets(ticket_id,autor_id,contenido) VALUES (1,1,'Conversación propia'),(2,5,'Conversación ajena');
      INSERT INTO ticket_email_logs(ticket_id,eventO,destinatario,asunto,proveedor,estado)
        VALUES (1,'test','own@example.invalid','Propio','local','test'),(2,'test','other@example.invalid','Ajeno','local','test');
    `);
    await pool.query(fs.readFileSync(path.join(__dirname, '../migrations/20261214_session_revocation.sql'), 'utf8'));
    await pool.query(fs.readFileSync(path.join(__dirname, '../migrations/20261214_session_access_revocation.sql'), 'utf8'));
    await pool.query('UPDATE tickets_mantenimiento SET cliente_token_hash=$1 WHERE id=2',
      [crypto.createHash('sha256').update('local-private-code-for-ticket-two').digest('hex')]);
    await ensureDomainTables(pool);
    process.env.JWT_SECRET = 'dedicated-local-security-integration-key';
    require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: pool };
    const app = express();
    app.use(express.json());
    for (const route of ['auth', 'bajas', 'salidas', 'equipos', 'auditorias', 'asignaciones', 'tickets']) app.use('/api/' + route, require('../src/routes/' + route + '.routes'));
    server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const roles = { 1: 'cliente', 2: 'tecnico', 3: 'supervisor', 4: 'admin', 5: 'cliente', 6: 'tecnico' };
    let versions = {};
    t.beforeEach(async () => {
      versions = Object.fromEntries((await pool.query('SELECT id, session_version FROM usuarios')).rows.map(row => [row.id,row.session_version]));
    });
    const token = (id, overrides = {}) => jwt.sign({ id, empleado_id: id, role: roles[id], session_version: versions[id] || 1, ...overrides }, process.env.JWT_SECRET,
      { algorithm: 'HS256', issuer: 'sistema-qr', audience: 'sistema-qr-web', expiresIn: '1h' });
    const request = async (method, route, auth, body) => {
      const response = await fetch(base + route, { method, headers: { ...(auth ? { authorization: `Bearer ${auth}` } : {}), 'content-type': 'application/json' },
        ...(body && !['GET', 'HEAD'].includes(method) ? { body: JSON.stringify(body) } : {}) });
      return { status: response.status, data: await response.json() };
    };
    const upload = async (mode, documents, auth = token(4)) => {
      const form = new FormData(); form.set('mode', mode);
      documents.forEach((doc, i) => form.append('files', new Blob([typeof doc === 'string' ? doc : JSON.stringify(doc)], { type: 'application/json' }), `capture-${i}.json`));
      const response = await fetch(base + '/auditorias/importar', { method: 'POST', headers: { authorization: `Bearer ${auth}` }, body: form });
      return { status: response.status, data: await response.json() };
    };
    const audit = (serial, hostname = serial, uuid = crypto.randomUUID(), date = '2026-12-01T12:00:00Z') => ({
      General: { Equipo: hostname, NumeroSerie: serial, UUIDHardware: uuid, FechaRecoleccion: date, Fabricante: 'TEST', Modelo: 'TEST' },
      Procesadores: [{ Nombre: 'CPU TEST' }], Programas: [{ Nombre: 'Software de prueba', Version: '1' }]
    });
    const snapshot = async () => {
      const result = {};
      for (const table of ['equipos', 'equipos_auditorias', 'historial_asignaciones', 'asignaciones', 'salidas_equipos', 'equipos_computo', 'equipos_miscelaneos', 'tickets_mantenimiento', 'mensajes_tickets', 'ticket_email_logs']) {
        result[table] = (await pool.query(`SELECT * FROM ${table} ORDER BY ${table.startsWith('equipos_') && ['equipos_computo','equipos_miscelaneos'].includes(table) ? 'equipo_id' : 'id'}`)).rows;
      }
      return result;
    };

    await t.test('rechaza todas las operaciones de bajas/salidas para cliente y técnico sin alterar registros', async () => {
      const before = await snapshot();
      for (const id of [1, 2]) for (const [method, route] of [
        ['GET','/bajas'],['GET','/bajas/equipo/1'],['POST','/bajas/equipos/1/baja'],['POST','/bajas/equipos/1/restaurar'],
        ['GET','/salidas'],['GET','/salidas/1'],['POST','/salidas'],['PUT','/salidas/1'],['DELETE','/salidas/1']
      ]) assert.equal((await request(method, route, token(id), { motivo: 'TEST', firma_autoriza: 'TEST' })).status, 403, `${id} ${method} ${route}`);
      assert.equal((await request('GET', '/salidas')).status, 401);
      assert.equal((await request('GET', '/asignaciones/historial', token(1))).status, 403);
      for (const id of [1,2]) assert.equal((await upload('commit',[audit('DENIED-' + id)],token(id))).status,403);
      assert.equal((await request('GET','/auditorias/equipo/1',token(1))).status,403);
      assert.equal((await request('GET','/auditorias/equipo/1',token(2))).status,200);
      assert.deepEqual(await snapshot(), before);
    });
    await t.test('admin y supervisor mantienen consulta autorizada; cliente sólo ve activos propios sin claves', async () => {
      for (const id of [3,4]) {
        assert.equal((await request('GET','/salidas',token(id))).status,200);
        assert.equal((await request('GET','/bajas',token(id))).status,200);
      }
      const response = await request('GET','/equipos/mis-asignados',token(1));
      assert.equal(response.status,200); assert.equal(response.data.length,1);
      assert.equal(response.data[0].id,1);
      assert.ok(!JSON.stringify(response.data).includes('SECRET'));
      assert.ok(!Object.hasOwn(response.data[0],'bitlocker_clave'));
    });
    await t.test('cuentas desactivadas, eliminadas, rol modificado y vínculo alterado invalidan el JWT existente', async () => {
      const auth = token(4);
      await pool.query("UPDATE empleados SET estado='inactivo' WHERE id=4");
      assert.equal((await request('GET','/auth/me',auth)).status,401);
      assert.equal((await request('GET','/salidas',auth)).status,401);
      await pool.query("UPDATE empleados SET estado='activo',role='cliente' WHERE id=4");
      assert.equal((await request('DELETE','/salidas/1',auth)).status,401);
      await pool.query("UPDATE empleados SET role='admin' WHERE id=4");
      await pool.query('UPDATE usuarios SET empleado_id=5 WHERE id=4');
      assert.equal((await request('GET','/salidas',auth)).status,401);
      await pool.query('UPDATE usuarios SET empleado_id=4 WHERE id=4');
      await pool.query("INSERT INTO empleados(id,nombre,role) VALUES(99,'Cuenta temporal','admin'); INSERT INTO usuarios(id,username,empleado_id) VALUES(99,'deleted-test',99)");
      const deleted = token(99,{role:'admin'});
      assert.equal((await request('GET','/salidas',deleted)).status,200);
      await pool.query('DELETE FROM usuarios WHERE id=99');
      assert.equal((await request('GET','/salidas',deleted)).status,401);
      await pool.query('DELETE FROM empleados WHERE id=99');
      assert.equal((await request('GET','/salidas',token(1,{role:'admin'}))).status,401);
      assert.equal((await request('GET','/salidas','invalid-token')).status,403);
      assert.equal((await request('GET','/salidas',auth)).status,401);
      const currentVersion=(await pool.query('SELECT session_version FROM usuarios WHERE id=4')).rows[0].session_version;
      assert.equal((await request('GET','/salidas',token(4,{session_version:currentVersion}))).status,200);
    });
    await t.test('un fallo al consultar la cuenta cierra el acceso con 503', async () => {
      const original=pool.query;
      pool.query=async()=>{ throw Object.assign(new Error('simulated connection failure'),{code:'ECONNREFUSED'}); };
      try { assert.equal((await request('DELETE','/salidas/1',token(4))).status,503); }
      finally { pool.query=original; }
      assert.equal((await pool.query('SELECT count(*)::int n FROM salidas_equipos')).rows[0].n,1);
    });
    await t.test('firma, emisor, audiencia, caducidad y algoritmo inválidos no conceden acceso', async () => {
      const claims = { id: 4, empleado_id: 4, role: 'admin' };
      const options = { algorithm: 'HS256', issuer: 'sistema-qr', audience: 'sistema-qr-web', expiresIn: '5m' };
      const invalid = [
        jwt.sign(claims, 'wrong-local-key', options),
        jwt.sign(claims, process.env.JWT_SECRET, { ...options, issuer: 'otro-sistema' }),
        jwt.sign(claims, process.env.JWT_SECRET, { ...options, audience: 'otro-cliente' }),
        jwt.sign(claims, process.env.JWT_SECRET, { ...options, expiresIn: -1 }),
        jwt.sign(claims, process.env.JWT_SECRET, { ...options, algorithm: 'HS384' })
      ];
      const before = await snapshot();
      for (const auth of invalid) assert.equal((await request('DELETE','/salidas/1',auth)).status,403);
      assert.equal((await request('DELETE','/salidas/1',token(0,{role:'admin'}))).status,401);
      assert.deepEqual(await snapshot(),before);
    });
    await t.test('inicio de sesión real permite la contraseña correcta sin exponer hashes', async () => {
      const password = 'Local-Test-Only-Password!';
      await pool.query('UPDATE usuarios SET password_hash=$1 WHERE id=4',[await bcrypt.hash(password,4)]);
      const response = await request('POST','/auth/login',null,{username:'test-4',password});
      assert.equal(response.status,200);
      assert.equal(response.data.user.role,'admin');
      assert.ok(!Object.hasOwn(response.data.user,'password_hash'));
      assert.equal((await request('GET','/salidas',response.data.token)).status,200);
      assert.equal((await request('POST','/auth/login',null,{username:'test-4',password:'incorrecta'})).status,401);
      assert.equal((await request('POST','/auth/login',null,{username:{id:4},password:[]})).status,400);
    });
    await t.test('un PIN compartido por dos clientes nunca abre la cuenta de la primera coincidencia', async () => {
      await pool.query('UPDATE usuarios SET pin_hash=$1 WHERE id=1',[await bcrypt.hash('0123',4)]);
      const unique = await request('POST','/auth/cliente-pin',null,{pin:'0123'});
      assert.equal(unique.status,200);
      assert.equal(unique.data.user.empleado_id,1);
      assert.ok(!Object.hasOwn(unique.data.user,'pin_hash'));
      assert.equal((await request('GET','/equipos/mis-asignados',unique.data.token)).data[0].id,1);
      try {
        await pool.query('UPDATE usuarios SET pin_hash=$1 WHERE id=5',[await bcrypt.hash('0123',4)]);
        const ambiguous = await request('POST','/auth/cliente-pin',null,{pin:'0123'});
        assert.equal(ambiguous.status,401);
        assert.ok(!ambiguous.data.token);
        await pool.query("UPDATE empleados SET estado='inactivo' WHERE id=5");
        assert.equal((await request('POST','/auth/cliente-pin',null,{pin:'0123'})).data.user.empleado_id,1);
        assert.equal((await request('POST','/auth/cliente-pin',null,{pin:'9999'})).status,401);
      } finally {
        await pool.query("UPDATE empleados SET estado='activo' WHERE id=5");
        await pool.query('UPDATE usuarios SET pin_hash=NULL WHERE id IN (1,5)');
      }
    });
    await t.test('un técnico no consulta los correos de un ticket ajeno; responsables y supervisión sí', async () => {
      const before=await snapshot();
      assert.equal((await request('GET','/tickets/2/emails',token(2))).status,403);
      const own=await request('GET','/tickets/1/emails',token(2));
      assert.equal(own.status,200); assert.equal(own.data[0].destinatario,'own@example.invalid');
      for (const id of [3,4,6]) assert.equal((await request('GET','/tickets/2/emails',token(id))).status,200);
      assert.deepEqual(await snapshot(),before);
    });
    await t.test('clientes y técnicos no acceden, escriben ni califican tickets de terceros cambiando el ID', async () => {
      const before=await snapshot();
      for (const id of [1,2]) {
        assert.equal((await request('GET','/tickets/2/mensajes',token(id))).status,403);
        assert.equal((await request('POST','/tickets/2/mensajes',token(id),{contenido:'Intento denegado'})).status,403);
      }
      assert.equal((await request('POST','/tickets/cliente/2/calificar',token(1),{calificacion:5})).status,404);
      for (const [method, route] of [['PUT','/tickets/2/iniciar'],['PUT','/tickets/2/vincular-equipo'],['POST','/tickets/2/resolver'],['POST','/tickets/2/finalizar']]) {
        assert.equal((await request(method,route,token(2),{})).status,403);
      }
      const own=await request('GET','/tickets/cliente/mis-tickets?empleado_id=5',token(1));
      assert.equal(own.status,200); assert.deepEqual(own.data.map(row=>row.id).sort(),[1,4]);
      assert.equal((await request('GET','/tickets/1',token(2))).status,200);
      assert.equal((await request('GET','/tickets/sec-own',token(2))).status,200);
      assert.equal((await request('GET','/tickets/1abc',token(2))).status,404);
      assert.equal((await request('GET','/tickets/2',token(2))).status,403);
      assert.equal((await request('GET','/tickets/SEC-OTHER',token(2))).status,403);
      assert.equal((await request('GET','/tickets/3',token(2))).status,403);
      assert.equal((await request('GET','/tickets/4',token(2))).status,200);
      assert.equal((await request('GET','/tickets/1/mensajes',token(1))).status,200);
      assert.equal((await request('GET','/tickets/cliente?folio=SEC-OTHER')).status,400);
      assert.equal((await request('GET','/tickets/cliente?folio=SEC-OTHER&access_token=incorrecto')).status,404);
      const privateAccess=await request('GET','/tickets/cliente?folio=SEC-OTHER&access_token=local-private-code-for-ticket-two');
      assert.equal(privateAccess.status,200); assert.equal(privateAccess.data.id,2);
      assert.ok(!Object.hasOwn(privateAccess.data,'cliente_token_hash'));
      assert.deepEqual(await snapshot(),before);
    });
    await t.test('dos capturas nuevas crean un equipo; preview no escribe y reintento no modifica el historial', async () => {
      const first = audit('TWO-CAPTURES'); const second = structuredClone(first); second.General.FechaRecoleccion='2026-12-02T12:00:00Z';
      const before = await snapshot();
      const preview = await upload('preview',[first,second]);
      assert.equal(preview.status,200); assert.equal(preview.data.nuevos,1);
      assert.deepEqual(await snapshot(),before);
      const result = await upload('commit',[first,second]);
      assert.equal(result.status,200,JSON.stringify(result));
      assert.deepEqual(result.data.resultados.map(row=>row.resultado),['nuevo','enriquecido']);
      assert.equal(new Set(result.data.resultados.map(row=>row.equipoId)).size,1);
      const after = await snapshot();
      assert.equal(after.equipos.length,before.equipos.length+1); assert.equal(after.equipos_auditorias.length,before.equipos_auditorias.length+2);
      assert.equal(after.equipos_computo.length,before.equipos_computo.length+1);
      const computo=await request('GET','/equipos/computo',token(2));
      assert.equal(computo.status,200);
      assert.ok(computo.data.some(row=>row.equipo_id===result.data.resultados[0].equipoId));
      const retry = await upload('commit',[first,second]);
      assert.deepEqual(retry.data.resultados.map(row=>row.resultado),['duplicado','duplicado']);
      assert.deepEqual(await snapshot(),after);
    });
    await t.test('formato, orden de claves, mayúsculas e instante equivalente no duplican capturas', async () => {
      const first = audit('CANONICAL');
      const equivalent = { Programas: first.Programas, Procesadores: first.Procesadores,
        General: Object.fromEntries(Object.entries(first.General).reverse()) };
      equivalent.General.NumeroSerie='canonical'; equivalent.General.Equipo='canonical';
      equivalent.General.UUIDHardware=first.General.UUIDHardware.toUpperCase(); equivalent.General.FechaRecoleccion='2026-12-01T06:00:00-06:00';
      const before = await snapshot();
      const result = await upload('commit',[JSON.stringify(first),JSON.stringify(equivalent,null,2)]);
      assert.equal(result.status,200,JSON.stringify(result));
      assert.deepEqual(result.data.resultados.map(row=>row.resultado),['nuevo','duplicado']);
      assert.equal((await snapshot()).equipos_auditorias.length,before.equipos_auditorias.length+1);
    });
    await t.test('UUID de fábrica y serie placeholder no mezclan equipos y se completan con identidad fiable', async () => {
      const zero='00000000-0000-0000-0000-000000000000';
      const before=await snapshot();
      const docs=[audit('PLACEHOLDER-A','PLACEHOLDER-A',zero),audit('PLACEHOLDER-B','PLACEHOLDER-B',zero)];
      const result=await upload('commit',docs); assert.equal(result.status,200,JSON.stringify(result));
      assert.equal((await snapshot()).equipos.length,before.equipos.length+2);
      const {rows}=await pool.query("INSERT INTO equipos(serial,uuid_hardware,hostname,estado_id,tipo_equipo_id) VALUES('UNKNOWN',$1,'LEGACY-PLACEHOLDER',1,1) RETURNING id",[zero]);
      const doc=audit('REAL-SERIAL','LEGACY-PLACEHOLDER');
      assert.equal((await upload('commit',[doc])).status,200);
      const equipment=(await pool.query('SELECT * FROM equipos WHERE id=$1',[rows[0].id])).rows[0];
      assert.equal(equipment.serial,'REAL-SERIAL'); assert.equal(equipment.uuid_hardware,doc.General.UUIDHardware);
      assert.equal((await upload('commit',[doc])).data.resultados[0].resultado,'duplicado');
    });
    await t.test('reconoce hashes históricos sin reescribir capturas ni cambiar asignación/estado', async () => {
      const doc = audit('OWN-1','ASIGNADO-1','11111111-1111-4111-8111-111111111111');
      const hash = crypto.createHash('sha256').update(JSON.stringify(doc,null,2)).digest('hex');
      await pool.query(`INSERT INTO equipos_auditorias(equipo_id,source_hash,fecha_recoleccion,inventario_json,general_json)
        VALUES (1,$1,$2,$3,$4)`,[hash,doc.General.FechaRecoleccion,doc,doc.General]);
      const before = await snapshot();
      const result = await upload('commit',[doc]);
      assert.equal(result.status,200); assert.equal(result.data.resultados[0].resultado,'duplicado');
      assert.deepEqual(await snapshot(),before);
      doc.General.FechaRecoleccion='2026-12-03T12:00:00Z';
      const enriched=await upload('commit',[doc]); assert.equal(enriched.status,200);
      const after=await snapshot();
      assert.equal(after.equipos[0].empleado_id,1); assert.equal(after.equipos[0].estado_id,2);
      assert.equal(after.equipos[0].personal_asignado,'Cliente');
      assert.deepEqual(after.historial_asignaciones,before.historial_asignaciones);
      assert.equal(after.equipos_auditorias.length,before.equipos_auditorias.length+1);
    });
    await t.test('serie, UUID y hostname contradictorios bloquean todo el lote', async () => {
      for (const doc of [audit('DIFFERENT','ASIGNADO-1'),audit('OWN-1','OTHER-HOST'),audit('DIFFERENT-2','NEW-HOST','11111111-1111-4111-8111-111111111111'),
        audit('OWN-1','NEW-HOST','22222222-2222-4222-8222-222222222222')]) {
        const before=await snapshot();
        const valid=audit('VALID-BUT-REJECTED-'+crypto.randomUUID());
        const preview=await upload('preview',[valid,doc]); assert.equal(preview.data.ambiguos,1);
        const result=await upload('commit',[valid,doc]); assert.equal(result.status,409,JSON.stringify(result));
        assert.deepEqual(await snapshot(),before);
      }
    });
    await t.test('JSON inválido o con NUL y UUID inválido fallan sin insertar el primer archivo', async () => {
      for (const invalid of ['{bad-json',audit('BAD-UUID','BAD-UUID','not-a-uuid'),{...audit('NUL'), Programas:[{Nombre:'bad\u0000data'}]}]) {
        const before=await snapshot();
        const result=await upload('commit',[audit('VALID-'+crypto.randomUUID()),invalid]);
        assert.equal(result.status,400,JSON.stringify(result)); assert.deepEqual(await snapshot(),before);
      }
    });
    await t.test('un fallo real de PostgreSQL al segundo archivo revierte equipo nuevo, captura y enriquecimiento previo', async () => {
      await pool.query(`CREATE FUNCTION reject_test_capture() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN IF NEW.hostname='ROLLBACK-SECOND' THEN RAISE EXCEPTION 'forced local test failure'; END IF; RETURN NEW; END $$;
        CREATE TRIGGER reject_test_capture BEFORE INSERT ON equipos_auditorias FOR EACH ROW EXECUTE FUNCTION reject_test_capture();`);
      try {
        const before=await snapshot();
        const first=audit('OWN-1','ASIGNADO-1','11111111-1111-4111-8111-111111111111','2026-12-04T12:00:00Z');
        first.General.Windows='WINDOWS-ROLLBACK';
        const result=await upload('commit',[first,audit('ROLLBACK-SECOND')]);
        assert.equal(result.status,500,JSON.stringify(result)); assert.deepEqual(await snapshot(),before);
      } finally { await pool.query('DROP TRIGGER reject_test_capture ON equipos_auditorias; DROP FUNCTION reject_test_capture()'); }
    });
    await t.test('importaciones simultáneas y solapadas mantienen un equipo y una copia de cada captura', async () => {
      const first=audit('CONCURRENT'), second=structuredClone(first), third=structuredClone(first);
      second.General.FechaRecoleccion='2026-12-02T12:00:00Z'; third.General.FechaRecoleccion='2026-12-03T12:00:00Z';
      const before=await snapshot();
      const responses=await Promise.all([upload('commit',[first,second]),upload('commit',[second,third])]);
      assert.deepEqual(responses.map(row=>row.status),[200,200],JSON.stringify(responses));
      const after=await snapshot();
      assert.equal(after.equipos.length,before.equipos.length+1); assert.equal(after.equipos_auditorias.length,before.equipos_auditorias.length+3);
      assert.equal(responses.flatMap(row=>row.data.resultados).filter(row=>row.resultado==='nuevo').length,1);
      assert.equal(responses.flatMap(row=>row.data.resultados).filter(row=>row.resultado==='duplicado').length,1);
      assert.equal(new Set(responses.flatMap(row=>row.data.resultados.map(item=>item.equipoId))).size,1);
    });
    await t.test('supervisor puede importar y el técnico consultar capturas sin recibir claves', async () => {
      const result=await upload('commit',[audit('SUPERVISOR-ALLOWED')],token(3));
      assert.equal(result.status,200,JSON.stringify(result));
      const id=result.data.resultados[0].equipoId;
      const response=await request('GET',`/auditorias/equipo/${id}`,token(2));
      assert.equal(response.status,200); assert.equal(response.data.auditorias.length,1);
      assert.ok(!JSON.stringify(response.data).includes('SECRET'));
    });
    await t.test('baja y restauración autorizadas conservan los movimientos históricos', async () => {
      const {rows}=await pool.query("INSERT INTO equipos(serial,hostname,estado_id,tipo_equipo_id,empleado_id) VALUES('AUTHORIZED-BAJA','AUTHORIZED-BAJA',2,1,1) RETURNING id");
      const id=rows[0].id;
      const baja=await request('POST',`/bajas/equipos/${id}/baja`,token(4),{motivo:'Prueba local',firma_autoriza:'DUMMY-SIGNATURE'});
      assert.equal(baja.status,200,JSON.stringify(baja)); assert.equal(baja.data.equipo.estado_id,4);
      const restore=await request('POST',`/bajas/equipos/${id}/restaurar`,token(3),{motivo:'Restauración local'});
      assert.equal(restore.status,200,JSON.stringify(restore)); assert.equal(restore.data.equipo.estado_id,1);
      assert.deepEqual((await pool.query('SELECT tipo_movimiento FROM historial_asignaciones WHERE equipo_id=$1 ORDER BY id',[id])).rows.map(row=>row.tipo_movimiento),['baja','restauracion']);
      const removed=await request('DELETE','/salidas/1',token(4)); assert.equal(removed.status,200);
    });
    if (process.env.QR_TEST_AUDIT_DIR) await t.test('corpus local opcional: rechazo atómico de fuente inválida y reimportación de una copia normalizada sólo en memoria', async () => {
      const directory=path.resolve(process.env.QR_TEST_AUDIT_DIR);
      const files=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?files(path.join(dir,entry.name)):entry.name==='Inventario.json'?[path.join(dir,entry.name)]:[]);
      const documents=files(directory).map(file=>fs.readFileSync(file,'utf8'));
      assert.ok(documents.length>0 && documents.length<=30);
      let nulCount=0;
      const normalized=documents.map(doc=>JSON.parse(doc.replace(/^\uFEFF/,''),(_key,value)=>{
        if (typeof value!=='string') return value;
        nulCount+=(value.match(/\u0000/g)||[]).length;
        return value.replace(/\u0000/g,'');
      }));
      const before=await snapshot();
      if (nulCount) {
        const invalid=await upload('commit',documents); assert.equal(invalid.status,400,JSON.stringify(invalid));
        assert.match(invalid.data.error,/nulos/); assert.deepEqual(await snapshot(),before);
      }
      const preview=await upload('preview',normalized); assert.equal(preview.status,200,JSON.stringify(preview));
      assert.equal(preview.data.ambiguos,0);
      const result=await upload('commit',normalized); assert.equal(result.status,200,JSON.stringify(result));
      const after=await snapshot();
      assert.equal(after.equipos.length-before.equipos.length,preview.data.nuevos);
      assert.equal(after.equipos_auditorias.length-before.equipos_auditorias.length,documents.length-preview.data.duplicados);
      const retry=await upload('commit',normalized); assert.equal(retry.status,200);
      assert.ok(retry.data.resultados.every(row=>row.resultado==='duplicado')); assert.deepEqual(await snapshot(),after);
      t.diagnostic(JSON.stringify({files:documents.length,newEquipment:preview.data.nuevos,captures:after.equipos_auditorias.length-before.equipos_auditorias.length,nulCharactersRejected:nulCount,sourceFilesChanged:false}));
    });
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await pool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
    await pool.end();
    if (oldDb) require.cache[dbPath]=oldDb; else delete require.cache[dbPath];
    if (oldSecret===undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET=oldSecret;
  }
});
