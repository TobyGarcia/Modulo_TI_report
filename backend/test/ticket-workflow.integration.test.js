const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { startLab, oid, guard } = require('./helpers/ticket-lab');
const url = process.env.QR_TEST_DATABASE_URL;
test('flujo completo de tickets con PostgreSQL y proveedor OIDC/Graph local', {skip:!url, timeout:120000}, async t=>{
  const lab=await startLab(url), {pool,base}=lab;
  const request=async(route,token,method='GET',body,key)=>{
    const response=await fetch(base+route,{method,headers:{'content-type':'application/json',...(token?{Authorization:`Bearer ${token}`} : {}),...(key?{'Idempotency-Key':key}:{})},...(body?{body:JSON.stringify(body)}:{})});
    return {status:response.status,body:await response.json().catch(()=>null)};
  };
  const ok=async(route,token,method='GET',body,key,expected=200)=>{const r=await request(route,token,method,body,key);assert.equal(r.status,expected,JSON.stringify(r.body));return r.body;};
  const action=(id,name,token,body,expected=200)=>ok(`/api/mesa/tickets/${id}/${name}`,token,'POST',body,undefined,expected);
  let ana,bruno,carla,admin,tech,other,department,ticket,equipment,maintenance;
  const fixture={para:'self',titulo:'Incidente de prueba',descripcion:'Descripción completa de la incidencia de prueba',prioridad:'media'};
  const closing={diagnostico:'Diagnóstico completo de prueba',solucion:'Solución completa de prueba',observaciones:'Verificado por el técnico'};
  const create=async(token,body={},key=crypto.randomUUID())=>ok('/api/mesa/tickets',token,'POST',{...fixture,departamento_id:department,...body},key,201);
  try {
    await t.test('actualiza un esquema anterior sin cambiar empleados, cuentas, equipos, tickets, mensajes ni PDF',async()=>{
      assert.throws(()=>guard('postgresql://test:test@127.0.0.1/sistema_qr_test?host=remote.invalid'));
      const {Pool}=require('pg'),schema='ticket_upgrade_'+crypto.randomBytes(8).toString('hex');
      const legacy=new Pool({connectionString:url,options:`-c search_path=${schema}`});
      try {
        await legacy.query(`CREATE SCHEMA "${schema}";
          CREATE TABLE empleados(id serial PRIMARY KEY,nombre text,role text,estado text);
          CREATE TABLE usuarios(id serial PRIMARY KEY,empleado_id int REFERENCES empleados(id),username text,session_version int);
          CREATE TABLE equipos(id serial PRIMARY KEY,empleado_id int REFERENCES empleados(id),hostname text,serial text);
          CREATE TABLE tickets_mantenimiento(id serial PRIMARY KEY,folio text,estado text,equipo_id int REFERENCES equipos(id),
            empleado_id int REFERENCES empleados(id),tecnico_id int REFERENCES usuarios(id),diagnostico_tecnico text,solucion_tecnico text,fecha_resolucion timestamp);
          CREATE TABLE mensajes_tickets(id serial PRIMARY KEY,ticket_id int REFERENCES tickets_mantenimiento(id),contenido text);
          CREATE TABLE reportes_tickets(ticket_id int PRIMARY KEY REFERENCES tickets_mantenimiento(id),pdf bytea);
          INSERT INTO empleados(nombre,role,estado) VALUES('Persona histórica','cliente','activo'),('Técnico histórico','tecnico','activo');
          INSERT INTO usuarios(empleado_id,username,session_version) VALUES(2,'legacy_technician',9);
          INSERT INTO equipos(empleado_id,hostname,serial) VALUES(1,'LEGACY-HOST','LEGACY-SERIAL');
          INSERT INTO tickets_mantenimiento(folio,estado,equipo_id,empleado_id,tecnico_id,diagnostico_tecnico,solucion_tecnico,fecha_resolucion)
            VALUES('LEGACY-PREVIO','resuelto',1,1,1,'Diagnóstico previo','Solución previa','2026-10-01 18:00:00');
          INSERT INTO mensajes_tickets(ticket_id,contenido) VALUES(1,'Mensaje anterior');`);
        await legacy.query('INSERT INTO reportes_tickets(ticket_id,pdf) VALUES(1,$1)',[Buffer.from('%PDF-1.4\nDocumento original previo a la actualización\n%%EOF')]);
        const tables=['empleados','usuarios','equipos','tickets_mantenimiento','mensajes_tickets','reportes_tickets'],columns={},before={};
        for(const table of tables){columns[table]=(await legacy.query('SELECT column_name FROM information_schema.columns WHERE table_schema=$1 AND table_name=$2 ORDER BY ordinal_position',[schema,table])).rows.map(r=>'"'+r.column_name+'"').join(',');before[table]=(await legacy.query(`SELECT ${columns[table]} FROM ${table} ORDER BY 1`)).rows;}
        await require('../src/services/ticket-workflow-migration.service').applyTicketWorkflowMigration(legacy);
        for(const table of tables)assert.deepEqual((await legacy.query(`SELECT ${columns[table]} FROM ${table} ORDER BY 1`)).rows,before[table],table);
        assert.equal((await legacy.query('SELECT workflow_version FROM tickets_mantenimiento')).rows[0].workflow_version,1);
        assert.equal((await legacy.query('SELECT count(*)::int n FROM ticket_eventos')).rows[0].n,0);
        assert.equal((await legacy.query('SELECT count(*)::int n FROM entra_identidades')).rows[0].n,0);
      } finally {await legacy.query(`DROP SCHEMA "${schema}" CASCADE`);await legacy.end();}
    });
    await t.test('CORS permite el frontend propio y rechaza otros orígenes; PIN antiguo deshabilitado',async()=>{
      const same=await fetch(base+'/version.json',{headers:{Origin:base}});assert.equal(same.status,200);
      const foreign=await fetch(base+'/version.json',{headers:{Origin:'https://foreign.invalid'}});assert.equal(foreign.status,403);
      assert.equal((await request('/api/auth/cliente-pin',null,'POST',{pin:'1234'})).status,404);
    });
    await t.test('rechaza firmas, tenant, nonce, audiencia y vigencia inválidos; state de un solo uso',async()=>{
      for(const mode of ['signature','tenant','nonce','audience','expired']) {
        const invalid=await lab.loginMicrosoft(1,mode);assert.equal(invalid.response.status,401,mode+JSON.stringify(invalid.body));
      }
      const valid=await lab.loginMicrosoft(1);assert.equal(valid.response.status,200,JSON.stringify(valid.body));ana=valid.body;
      const replay=await fetch(`${base}/api/auth/microsoft/exchange`,{method:'POST',headers:{'content-type':'application/json',cookie:valid.cookie},body:JSON.stringify({code:valid.code,state:valid.state})});assert.equal(replay.status,400);
      assert.equal((await lab.loginMicrosoft(4)).response.status,403);
      assert.equal((await lab.loginMicrosoft(5)).response.status,200);
    });
    await t.test('aprovisiona miembros sin alta previa, sin permisos TI ni duplicar su identidad',async()=>{
      bruno=(await lab.loginMicrosoft(2)).body;carla=(await lab.loginMicrosoft(3)).body;
      const repeat=await lab.loginMicrosoft(1);assert.equal(repeat.body.user.id,ana.user.id);
      assert.equal(ana.user.role,'cliente');
      assert.equal((await pool.query('SELECT count(*)::int n FROM entra_identidades')).rows[0].n,4);
      const login=async(username)=>ok('/api/auth/login',null,'POST',{username,password:'Local-Tickets-2026!'});
      admin=await login('admin_prueba');tech=await login('tecnico');other=await login('otro_tecnico');
      department=(await ok('/api/mesa/departamentos',ana.token))[0].id;
      assert.equal((await request('/api/mesa/responsables',ana.token)).status,403);
      assert.equal((await request('/api/mesa/tickets')).status,401);
    });
    await t.test('OAuth vincula el state al navegador; no hay reintentos utilizables desde otro navegador',async()=>{
      const begin=await fetch(base+'/api/auth/microsoft/login',{redirect:'manual'}),cookie=begin.headers.get('set-cookie').split(';')[0];
      const auth=new URL(begin.headers.get('location'));auth.searchParams.set('person',oid(1));
      const codeResponse=await fetch(auth,{redirect:'manual'}),callback=new URL(codeResponse.headers.get('location'));
      const payload={code:callback.searchParams.get('code'),state:callback.searchParams.get('state')};
      const wrong=await request('/api/auth/microsoft/exchange',null,'POST',payload);assert.equal(wrong.status,400);
      const correct=await fetch(base+'/api/auth/microsoft/exchange',{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify(payload)});assert.equal(correct.status,200);
    });
    await t.test('búsqueda de directorio mínima y selección real por nombre/correo',async()=>{
      const people=await ok('/api/mesa/personas?q=Bruno',ana.token);assert.equal(people[0].object_id,oid(2));assert.equal(people[0].area,'Operaciones');
      assert.equal((await ok('/api/mesa/personas?q=bruno%40',ana.token))[0].object_id,oid(2));
      assert.deepEqual(await ok('/api/mesa/personas?q=%27%20or%20true',ana.token),[]);
      assert.equal((await request('/api/mesa/personas?q=x',ana.token)).status,400);
      assert.equal((await request('/api/mesa/tickets',ana.token,'POST',{...fixture,departamento_id:department,para:'other',beneficiario_oid:oid(4)},crypto.randomUUID())).status,403);
    });
    await t.test('motivo y observaciones opcionales toman el área directamente de Entra',async()=>{
      const response=await request('/api/mesa/tickets',ana.token,'POST',{para:'self',motivo_grupo:'soporte_tecnico',motivo_opcion:'internet',observaciones:'Falla fuera de la oficina',descripcion:'No puedo navegar desde la red externa',prioridad:'media'},crypto.randomUUID());
      assert.equal(response.status,201,JSON.stringify(response.body));
      assert.equal(response.body.ticket.motivo_grupo,'Soporte Técnico');
      assert.equal(response.body.ticket.motivo_opcion,'Internet');
      assert.equal(response.body.ticket.observaciones_solicitante,'Falla fuera de la oficina');
      assert.equal(response.body.ticket.area_afectada,'Administración');
    });
    await t.test('solicitud para otra persona, datos precargados y separación de actores',async()=>{
      ticket=(await create(ana.token,{para:'other',beneficiario_oid:oid(2),solicitante_nombre:'Nombre falsificado',creador_id:carla.user.id})).ticket;
      assert.equal(ticket.creador_id,ana.user.id);assert.equal(ticket.empleado_id,bruno.user.empleado_id);assert.equal(ticket.solicitante_nombre,'Bruno Prueba');
      assert.equal(ticket.equipo_id,null);assert.equal(ticket.area_solicitante,'Operaciones');
      assert.ok((await ok('/api/mesa/resumen',tech.token)).nuevos>=1);
      assert.equal((await request('/api/mesa/resumen',ana.token)).status,403);
      for(const session of [ana,bruno,admin,tech])assert.ok((await ok('/api/mesa/tickets',session.token)).some(t=>t.id===ticket.id));
      assert.ok(!(await ok('/api/mesa/tickets',carla.token)).some(t=>t.id===ticket.id));
      assert.equal((await request(`/api/mesa/tickets/${ticket.id}`,carla.token)).status,404);
      assert.equal((await ok(`/api/mesa/tickets/${ticket.id}`,bruno.token)).creador_id,ana.user.id);
      assert.equal((await request('/api/mesa/tickets',ana.token,'POST',{...fixture,departamento_id:department,equipo_id:1},crypto.randomUUID())).status,400);
    });
    await t.test('idempotencia concurrente, clave repetida y varias solicitudes con encuesta pendiente',async()=>{
      const key=crypto.randomUUID(),payload={...fixture,departamento_id:department};
      const simultaneous=await Promise.all([request('/api/mesa/tickets',ana.token,'POST',payload,key),request('/api/mesa/tickets',ana.token,'POST',payload,key)]);
      assert.deepEqual(simultaneous.map(x=>x.status).sort(),[200,201]);assert.equal(simultaneous[0].body.ticket.id,simultaneous[1].body.ticket.id);
      assert.equal((await request('/api/mesa/tickets',ana.token,'POST',{...payload,titulo:'Cambió el contenido'},key)).status,409);
      await create(ana.token,{titulo:'Otra incidencia diferente'});
      const duplicate=await create(ana.token);assert.ok(duplicate.posibles_duplicados>=1);
      const parallel=await Promise.all(Array.from({length:4},(_,i)=>create(ana.token,{titulo:`Incidente concurrente ${i}`})));
      assert.equal(new Set(parallel.map(x=>x.ticket.folio)).size,4);
    });
    await t.test('chat visible al creador y beneficiario, cerrado a terceros',async()=>{
      await action(ticket.id,'mensajes',ana.token,{contenido:'Solicitud para Bruno'},201);
      await action(ticket.id,'mensajes',bruno.token,{contenido:'Confirmo que necesito ayuda'},201);
      assert.equal((await ok(`/api/mesa/tickets/${ticket.id}`,ana.token)).mensajes.length,2);
      assert.equal((await request(`/api/mesa/tickets/${ticket.id}/mensajes`,carla.token,'POST',{contenido:'Acceso indebido'})).status,404);
    });
    await t.test('un fallo dentro de la transacción no deja ticket, persona, evento ni clave parciales',async()=>{
      const sixth={id:oid(6),displayName:'Persona Transacción',mail:'atomico@pruebas.invalid',userPrincipalName:'atomico@pruebas.invalid',accountEnabled:true,userType:'Member'};
      lab.directory.push(sixth);
      await pool.query(`CREATE FUNCTION fail_ticket_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Fallo sintético de evento'; END $$;
        CREATE TRIGGER fail_ticket_fixture BEFORE INSERT ON ticket_eventos FOR EACH ROW EXECUTE FUNCTION fail_ticket_fixture();`);
      const key=crypto.randomUUID(),body={...fixture,departamento_id:department,para:'other',beneficiario_oid:oid(6)};
      const before=(await pool.query('SELECT count(*)::int n FROM tickets_mantenimiento')).rows[0].n;
      assert.equal((await request('/api/mesa/tickets',ana.token,'POST',body,key)).status,500);
      assert.equal((await pool.query('SELECT count(*)::int n FROM tickets_mantenimiento')).rows[0].n,before);
      assert.equal((await pool.query('SELECT * FROM entra_identidades WHERE object_id=$1',[oid(6)])).rowCount,0);
      assert.equal((await pool.query('SELECT * FROM ticket_solicitudes WHERE clave=$1',[key])).rowCount,0);
      await pool.query('DROP TRIGGER fail_ticket_fixture ON ticket_eventos; DROP FUNCTION fail_ticket_fixture()');
      await ok('/api/mesa/tickets',ana.token,'POST',body,key,201);
    });
    await t.test('asignación atómica; sólo el responsable inicia y opera',async()=>{
      await action(ticket.id,'asignar',ana.token,{responsable_id:tech.user.id},403);
      await action(ticket.id,'asignar',admin.token,{responsable_id:tech.user.id});
      assert.ok((await ok('/api/mesa/resumen',tech.token)).mios>=1);
      assert.ok((await ok('/api/mesa/tickets?mios=true',tech.token)).some(t=>t.id===ticket.id));
      assert.ok(!(await ok('/api/mesa/tickets?mios=true',other.token)).some(t=>t.id===ticket.id));
      await action(ticket.id,'iniciar',other.token,{},403);
      await action(ticket.id,'iniciar',tech.token,{});
      await action(ticket.id,'asignar',admin.token,{responsable_id:other.user.id},400);
      await action(ticket.id,'asignar',admin.token,{responsable_id:other.user.id,motivo:'Reasignación temporal de prueba'});
      await action(ticket.id,'cerrar',tech.token,closing,403);
      await action(ticket.id,'asignar',admin.token,{responsable_id:tech.user.id,motivo:'Retorno al técnico original'});
      assert.equal((await pool.query('SELECT * FROM reasignaciones_tickets WHERE ticket_id=$1',[ticket.id])).rowCount,2);
      await action(ticket.id,'cerrar',other.token,closing,403);
      await action(ticket.id,'cerrar',tech.token,closing,400);
      const queue=(await create(ana.token,{titulo:'Prueba de toma simultánea'})).ticket;
      const race=await Promise.all([request(`/api/mesa/tickets/${queue.id}/asignar`,tech.token,'POST',{responsable_id:tech.user.id}),request(`/api/mesa/tickets/${queue.id}/asignar`,other.token,'POST',{responsable_id:other.user.id})]);
      assert.deepEqual(race.map(x=>x.status).sort(),[200,403]);
    });
    await t.test('QR de otro usuario requiere confirmación y motivo; no reasigna inventario',async()=>{
      equipment=(await pool.query("INSERT INTO equipos(hostname,serial,marca,modelo,empleado_id,estado_id) VALUES('QR-LAB-001','LAB-SERIAL-001','Marca prueba','Modelo prueba',$1,2) RETURNING *",[carla.user.empleado_id])).rows[0];
      await action(ticket.id,'equipo',other.token,{qr:`EQ:${equipment.id}`},403);
      const warning=await action(ticket.id,'equipo',tech.token,{qr:'QR-LAB-001'},409);assert.equal(warning.confirmationRequired,true);
      await action(ticket.id,'equipo',tech.token,{qr:`EQ:${equipment.id}`,confirmar:true},400);
      await action(ticket.id,'equipo',tech.token,{qr:`EQ:${equipment.id}`,confirmar:true,justificacion:'Equipo compartido para la incidencia'});
      await action(ticket.id,'equipo',tech.token,{qr:`http://qr.invalid/scan/QR-LAB-001`,confirmar:true,justificacion:'Etiqueta por hostname conservada'});
      await action(ticket.id,'equipo',tech.token,{qr:`http://qr.invalid/scan/${equipment.id}`,confirmar:true,justificacion:'Etiqueta con identificador estable'});
      const qr=await ok(`/api/equipos/${equipment.id}/qr`,tech.token);assert.equal(qr.targetUrl,`${base}/scan/${equipment.id}`);assert.match(qr.qrDataUrl,/^data:image\/png;base64,/);
      const {PNG}=require('pngjs'),jsQR=require('../../frontend/node_modules/jsqr');
      const png=PNG.sync.read(Buffer.from(qr.qrDataUrl.split(',')[1],'base64'));
      const decoded=jsQR(new Uint8ClampedArray(png.data),png.width,png.height);assert.equal(decoded.data,qr.targetUrl);
      await action(ticket.id,'equipo',tech.token,{qr:decoded.data,confirmar:true,justificacion:'QR generado y decodificado con la misma librería de cámara'});
      await pool.query('UPDATE equipos SET estado_id=3 WHERE id=$1',[equipment.id]);
      await action(ticket.id,'equipo',tech.token,{qr:decoded.data,confirmar:true,justificacion:'Activo en mantenimiento durante la atención'});
      await pool.query('UPDATE equipos SET estado_id=4 WHERE id=$1',[equipment.id]);
      await action(ticket.id,'equipo',tech.token,{qr:decoded.data,confirmar:true,justificacion:'El activo de baja no debe aceptarse'},409);
      await pool.query('UPDATE equipos SET estado_id=2 WHERE id=$1',[equipment.id]);
      assert.equal((await pool.query('SELECT empleado_id FROM equipos WHERE id=$1',[equipment.id])).rows[0].empleado_id,carla.user.empleado_id);
      await action(ticket.id,'equipo',tech.token,{qr:'javascript:alert(1)'},400);
      const old=await request(`/api/tickets/${ticket.id}/finalizar`,tech.token,'POST',closing);assert.equal(old.status,409);
      const legacyLink=await request(`/api/tickets/${ticket.id}/vincular-equipo`,tech.token,'PUT',{equipo_id:equipment.id});assert.equal(legacyLink.status,409);
    });
    await t.test('mantenimiento conserva evidencias, firmas y materiales, sin cerrar parcialmente',async()=>{
      const QRCode=require('qrcode'),image=await QRCode.toDataURL(`EQ:${equipment.id}`);
      const record=await ok('/api/mantenimientos/reporte',tech.token,'POST',{equipo_id:equipment.id,ticket_id:ticket.id,tipo_mantenimiento:'correctivo',
        trabajo_realizado:'Trabajo documentado para la prueba',material_utilizado:'Material de prueba sin consumo',imagenes_evidencia:[image],firma_responsable:image,firma_tecnico:image,auto_programar_siguiente:false},undefined,201);
      maintenance=record.reporte;
      assert.equal((await pool.query('SELECT mantenimiento_id,estado FROM tickets_mantenimiento WHERE id=$1',[ticket.id])).rows[0].mantenimiento_id,maintenance.id);
      await action(ticket.id,'cerrar',tech.token,{...closing,mantenimiento_id:99999999},400);
      assert.equal((await pool.query('SELECT estado FROM tickets_mantenimiento WHERE id=$1',[ticket.id])).rows[0].estado,'en_proceso');
      assert.equal((await pool.query('SELECT * FROM reportes_tickets WHERE ticket_id=$1',[ticket.id])).rowCount,0);
    });
    await t.test('cierre y PDF inmediato sin calificar; captura inmutable y descarga protegida',async()=>{
      const concurrent=await Promise.all([action(ticket.id,'cerrar',tech.token,closing),action(ticket.id,'cerrar',tech.token,closing)]);
      assert.equal(concurrent[0].documento_estado,'listo');
      assert.equal((await pool.query("SELECT * FROM ticket_eventos WHERE ticket_id=$1 AND tipo='cerrado'",[ticket.id])).rowCount,1);
      assert.equal((await pool.query('SELECT * FROM reportes_tickets WHERE ticket_id=$1',[ticket.id])).rowCount,1);
      const after=await ok(`/api/mesa/tickets/${ticket.id}`,ana.token);assert.equal(after.estado,'cerrado');assert.equal(after.calificacion_servicio,null);assert.equal(after.cierre_snapshot.equipo.serial,'LAB-SERIAL-001');
      assert.equal(after.cierre_snapshot.mantenimiento.id,maintenance.id);assert.equal(after.cierre_snapshot.mantenimiento.imagenes_evidencia.length,1);assert.ok(after.cierre_snapshot.mantenimiento.firma_tecnico);
      assert.equal(after.cierre_snapshot.mantenimiento.material_utilizado,'Material de prueba sin consumo');assert.ok(!('confirmacion_token' in after.cierre_snapshot.mantenimiento));
      await action(ticket.id,'cerrar',tech.token,{...closing,solucion:'Intento de modificar el cierre'},409);
      const getPdf=async token=>fetch(`${base}/api/mesa/tickets/${ticket.id}/pdf`,{headers:{Authorization:`Bearer ${token}`}});
      const r=await getPdf(ana.token);assert.equal(r.status,200);assert.match(r.headers.get('content-disposition'),/^attachment;/);
      const bytes=Buffer.from(await r.arrayBuffer());assert.equal(bytes.subarray(0,5).toString(),'%PDF-');assert.ok(bytes.length>3000);
      assert.equal((await getPdf(bruno.token)).status,200);assert.equal((await getPdf(carla.token)).status,404);assert.equal((await getPdf(other.token)).status,404);
      assert.ok(!(await ok('/api/mesa/tickets',other.token)).some(t=>t.id===ticket.id));
      await pool.query("UPDATE equipos SET hostname='NOMBRE-CAMBIADO',serial='SERIE-CAMBIADA' WHERE id=$1",[equipment.id]);
      await pool.query("UPDATE empleados SET nombre='Bruno renombrado' WHERE id=$1",[bruno.user.empleado_id]);
      assert.deepEqual(Buffer.from(await (await getPdf(ana.token)).arrayBuffer()),bytes);
      await assert.rejects(pool.query("UPDATE tickets_mantenimiento SET estado='en_proceso' WHERE id=$1",[ticket.id]),/inmutable/);
      await assert.rejects(pool.query("UPDATE reportes_tickets SET pdf=$2 WHERE ticket_id=$1",[ticket.id,Buffer.from('cambio')]),/inmutables/);
      assert.ok(Math.abs(new Date(after.created_at).getTime()-new Date(after.eventos[0].created_at).getTime())<10000,'ticket e historial deben compartir la misma hora');
      await action(ticket.id,'calificar',bruno.token,{calificacion:5});assert.deepEqual(Buffer.from(await (await getPdf(ana.token)).arrayBuffer()),bytes);
      await create(ana.token,{titulo:'Nueva solicitud después de cerrar'});
    });
    await t.test('No aplica equipo exige motivo; resolución directa deja operador e historial',async()=>{
      const direct=(await create(ana.token,{titulo:'Acceso al correo'})).ticket;
      await action(direct.id,'asignar',admin.token,{responsable_id:admin.user.id});await action(direct.id,'iniciar',admin.token,{});
      await action(direct.id,'equipo',admin.token,{no_aplica:true,motivo:''},400);
      await action(direct.id,'equipo',admin.token,{no_aplica:true,motivo:'Solicitud de acceso sin equipo físico'});
      await action(direct.id,'cerrar',admin.token,{...closing,calificacion:4});
      const detail=await ok(`/api/mesa/tickets/${direct.id}`,ana.token);assert.equal(detail.cierre_snapshot.cerrado_por.id,admin.user.id);assert.equal(detail.cierre_snapshot.equipo,null);
      assert.equal(detail.calificacion_servicio,4);assert.equal(detail.cierre_snapshot.calificacion_servicio,4);assert.ok(detail.eventos.some(e=>e.tipo==='encuesta_respondida_en_cierre'&&e.datos.calificacion===4));
      await action(direct.id,'calificar',ana.token,{calificacion:5},409);
      assert.ok(detail.eventos.some(e=>e.tipo==='cerrado'));
    });
    await t.test('fallo del generador no revierte el cierre; reintento usa el snapshot original',async()=>{
      const retry=(await create(ana.token,{titulo:'Fallo transitorio del documento'})).ticket;
      await action(retry.id,'asignar',admin.token,{responsable_id:tech.user.id});await action(retry.id,'iniciar',tech.token,{});
      await action(retry.id,'equipo',tech.token,{no_aplica:true,motivo:'Revisión de acceso sin activo'});
      const flow=require('../src/services/ticket-workflow.service');
      const failed=await flow.closeTicket(tech.user,retry.id,closing,pool,()=>{throw new Error('Fallo sintético del renderer');});assert.equal(failed.documento_estado,'error');
      assert.equal((await pool.query('SELECT estado FROM tickets_mantenimiento WHERE id=$1',[retry.id])).rows[0].estado,'cerrado');
      assert.equal((await fetch(`${base}/api/mesa/tickets/${retry.id}/pdf`,{headers:{Authorization:`Bearer ${ana.token}`}})).status,200);
    });
    await t.test('fallo al almacenar el PDF conserva el cierre y permite reintentar la descarga',async()=>{
      const retry=(await create(ana.token,{titulo:'Prueba de fallo de almacenamiento PDF'})).ticket;
      await action(retry.id,'asignar',admin.token,{responsable_id:tech.user.id});await action(retry.id,'iniciar',tech.token,{});
      await action(retry.id,'equipo',tech.token,{no_aplica:true,motivo:'Solicitud de acceso sin activo'});
      await pool.query(`CREATE FUNCTION fail_report_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Fallo sintético de almacenamiento'; END $$;
        CREATE TRIGGER fail_report_fixture BEFORE INSERT ON reportes_tickets FOR EACH ROW EXECUTE FUNCTION fail_report_fixture();`);
      const result=await action(retry.id,'cerrar',tech.token,closing);assert.equal(result.documento_estado,'error');
      const closed=await ok(`/api/mesa/tickets/${retry.id}`,ana.token);assert.equal(closed.estado,'cerrado');assert.equal(closed.tiene_pdf,false);assert.ok(closed.cierre_snapshot);
      await pool.query('DROP TRIGGER fail_report_fixture ON reportes_tickets; DROP FUNCTION fail_report_fixture()');
      const pdf=await fetch(`${base}/api/mesa/tickets/${retry.id}/pdf`,{headers:{Authorization:`Bearer ${ana.token}`}});assert.equal(pdf.status,200);
      assert.equal((await pool.query('SELECT * FROM reportes_tickets WHERE ticket_id=$1',[retry.id])).rowCount,1);
    });
    await t.test('migración repetible conserva filas, mensajes y PDF histórico byte por byte',async()=>{
      const legacy=(await pool.query("INSERT INTO tickets_mantenimiento(folio,solicitante_nombre,descripcion_problema,estado) VALUES('LEGACY-TEST','Registro anterior','Descripción anterior','cerrado') RETURNING id")).rows[0];
      const bytes=Buffer.from('%PDF-1.4\nDocumento histórico de prueba\n%%EOF');await pool.query('INSERT INTO reportes_tickets(ticket_id,pdf) VALUES($1,$2)',[legacy.id,bytes]);
      const snapshot=async()=>{const state={};for(const table of ['tickets_mantenimiento','reportes_tickets','mensajes_tickets','ticket_eventos'])state[table]=(await pool.query(`SELECT * FROM ${table} ORDER BY ${table==='reportes_tickets'?'ticket_id':'id'}`)).rows;return state;};
      const before=await snapshot();await pool.query(fs.readFileSync(path.resolve(__dirname,'../migrations/20261215_ticket_workflow.sql'),'utf8'));assert.deepEqual(await snapshot(),before);
      await lab.stop();await lab.start();assert.deepEqual(await snapshot(),before);
    });
    await t.test('paginación y búsqueda alcanzan el historial anterior sin revelar tickets de terceros',async()=>{
      const historic=(await pool.query(`INSERT INTO tickets_mantenimiento(folio,solicitante_nombre,descripcion_problema,estado,empleado_id)
        VALUES('HISTORICO-BUSQUEDA','Ana Prueba','Registro anterior conservado','cerrado',$1) RETURNING id`,[ana.user.empleado_id])).rows[0];
      await pool.query(`INSERT INTO tickets_mantenimiento(folio,solicitante_nombre,descripcion_problema,estado,empleado_id)
        SELECT 'PAGINA-TEST-'||n,'Ana Prueba','Historial de prueba','cerrado',$1 FROM generate_series(1,105) n`,[ana.user.empleado_id]);
      const first=await ok('/api/mesa/tickets?estado=cerrados',ana.token);assert.equal(first.length,100);
      const next=await ok(`/api/mesa/tickets?estado=cerrados&before=${first.at(-1).id}`,ana.token);assert.ok(next.some(t=>t.id===historic.id));
      const found=await ok('/api/mesa/tickets?estado=cerrados&q=HISTORICO-BUSQUEDA',ana.token);assert.equal(found[0].id,historic.id);
      assert.equal((await ok('/api/mesa/tickets?q=HISTORICO-BUSQUEDA',carla.token)).length,0);
      assert.equal((await request('/api/mesa/tickets?before=invalid',ana.token)).status,400);
    });
    await t.test('desactivar y reactivar en Entra no recupera una sesión ya revocada',async()=>{
      lab.directory.find(p=>p.id===oid(3)).accountEnabled=false;
      assert.equal((await request('/api/mesa/tickets',carla.token)).status,401);
      lab.directory.find(p=>p.id===oid(3)).accountEnabled=true;
      assert.equal((await request('/api/mesa/tickets',carla.token)).status,401);
      const fresh=await lab.loginMicrosoft(3);assert.equal(fresh.response.status,200);carla=fresh.body;
      assert.equal((await request('/api/mesa/tickets',carla.token)).status,200);
    });
    await t.test('rol, desactivación, reactivación y cambio de empleado no resucitan tokens',async()=>{
      const stale=carla.token;
      await pool.query("UPDATE empleados SET estado='inactivo' WHERE id=$1",[carla.user.empleado_id]);assert.equal((await request('/api/mesa/tickets',stale)).status,401);
      await pool.query("UPDATE empleados SET estado='activo' WHERE id=$1",[carla.user.empleado_id]);assert.equal((await request('/api/mesa/tickets',stale)).status,401);
      await pool.query("UPDATE empleados SET role='supervisor' WHERE id=$1",[carla.user.empleado_id]);await pool.query("UPDATE empleados SET role='cliente' WHERE id=$1",[carla.user.empleado_id]);assert.equal((await request('/api/mesa/tickets',stale)).status,401);
      const old=tech.token;await pool.query("UPDATE usuarios SET password_hash='cambio-sintetico' WHERE id=$1",[tech.user.id]);assert.equal((await request('/api/mesa/tickets',old)).status,401);
      await pool.query('UPDATE usuarios SET empleado_id=$2 WHERE id=$1',[other.user.id,carla.user.empleado_id]);await pool.query('UPDATE usuarios SET empleado_id=$2 WHERE id=$1',[other.user.id,other.user.empleado_id]);assert.equal((await request('/api/mesa/tickets',other.token)).status,401);
    });
  } finally {await lab.cleanup();}
});
