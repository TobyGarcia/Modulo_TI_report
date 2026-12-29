const { test } = require('node:test');
const assert = require('node:assert/strict');
const { provisionPerson } = require('../src/services/entra-directory.service');

test('un cambio de correo conserva la persona, la cuenta y ambos correos', async () => {
  const previous = Object.fromEntries(['AZURE_TENANT_ID','AZURE_CLIENT_ID','AZURE_CLIENT_SECRET','AZURE_REDIRECT_URI'].map(k => [k,process.env[k]]));
  const tenant = '11111111-1111-4111-8111-111111111111';
  const oid = '22222222-2222-4222-8222-222222222222';
  Object.assign(process.env, {AZURE_TENANT_ID:tenant,AZURE_CLIENT_ID:'test-client',AZURE_CLIENT_SECRET:'test-secret',AZURE_REDIRECT_URI:'https://test.invalid/auth/callback'});
  const state = { employee:null, binding:null, secondary:false, account:null, emails:new Map(), creates:0 };
  const db = { async query(sql, params = []) {
    if (sql.includes('FROM entra_identidades i JOIN empleados')) return {rows:state.binding ? [{...state.employee,es_principal:!state.secondary}] : []};
    if (sql.includes('SELECT id FROM empleados WHERE estado')) return {rows:[]};
    if (sql.includes('INSERT INTO empleados(')) {state.employee={id:10,nombre:params[0],email:params[1],area:params[2],puesto:params[3],empresa:params[4],role:'cliente',estado:'activo'};state.creates++;return {rows:[state.employee]};}
    if (sql.includes('INSERT INTO entra_identidades')) {state.binding=params[1];return {rows:[]};}
    if (sql.includes('UPDATE empleados SET')) {state.employee.email=params[2];return {rows:[]};}
    if (sql.includes('SELECT empleado_id FROM empleados_correos')) return {rows:state.emails.has(params[0]) ? [{empleado_id:state.emails.get(params[0])}] : []};
    if (sql.includes('INSERT INTO empleados_correos')) {state.emails.set(params[1],params[0]);return {rows:[]};}
    if (sql.includes('SELECT * FROM usuarios')) return {rows:state.account ? [state.account] : []};
    if (sql.includes('SELECT id FROM usuarios WHERE username')) return {rowCount:0,rows:[]};
    if (sql.includes('INSERT INTO usuarios')) {state.account={id:20,username:params[1],session_version:1};return {rows:[state.account]};}
    return {rows:[]};
  }};
  try {
    const profile={tenant_id:tenant,object_id:oid,nombre:'Persona Uno',email:'anterior@example.com',area:'TI',puesto:'Analista',empresa:'ITZ'};
    const first=await provisionPerson(profile,db,{login:true});
    const second=await provisionPerson({...profile,email:'nuevo@example.com'},db,{login:true});
    assert.equal(first.user.empleado_id,second.user.empleado_id);
    assert.equal(first.user.id,second.user.id);
    assert.equal(state.creates,1);
    assert.deepEqual([...state.emails.keys()].sort(),['anterior@example.com','nuevo@example.com']);
    state.secondary = true;
    const linked = await provisionPerson({...profile,object_id:'33333333-3333-4333-8333-333333333333',email:'otra-cuenta@example.com'},db,{login:true});
    assert.equal(linked.user.empleado_id,first.user.empleado_id);
    assert.equal(linked.user.id,first.user.id);
    assert.equal(state.employee.email,'nuevo@example.com');
    assert.equal(state.creates,1);
  } finally {
    for (const [key,value] of Object.entries(previous)) value === undefined ? delete process.env[key] : process.env[key]=value;
  }
});

test('el primer acceso vincula una ficha única existente y conserva su cuenta e historial', async () => {
  const old = Object.fromEntries(['AZURE_TENANT_ID','AZURE_CLIENT_ID','AZURE_CLIENT_SECRET','AZURE_REDIRECT_URI'].map(k => [k,process.env[k]]));
  const tenant='11111111-1111-4111-8111-111111111111';
  const oid='44444444-4444-4444-8444-444444444444';
  Object.assign(process.env,{AZURE_TENANT_ID:tenant,AZURE_CLIENT_ID:'test-client',AZURE_CLIENT_SECRET:'test-secret',AZURE_REDIRECT_URI:'https://test.invalid/auth/callback'});
  const employee={id:15,nombre:'Persona Existente',email:'persona@example.com',area:'TI',puesto:'Técnico',empresa:'ITZ',role:'tecnico',estado:'activo'};
  const queries=[];
  const db={async query(sql,params=[]) {
    queries.push(sql);
    if (sql.includes('FROM entra_identidades i JOIN empleados')) return {rows:[]};
    if (sql.includes('SELECT e.* FROM empleados e WHERE')) return {rows:[employee]};
    if (sql.includes('SELECT id FROM usuarios WHERE username')) return {rows:[]};
    if (sql.includes('SELECT 1 FROM entra_identidades')) return {rows:[]};
    if (sql.includes('SELECT empleado_id FROM empleados_correos')) return {rows:[{empleado_id:15}]};
    if (sql.includes('SELECT * FROM usuarios')) return {rows:[{id:8,username:'tecnico',session_version:3}]};
    return {rows:[]};
  }};
  try {
    const result=await provisionPerson({tenant_id:tenant,object_id:oid,nombre:employee.nombre,email:employee.email,area:'TI',puesto:'Técnico',empresa:'ITZ'},db,{login:true});
    assert.equal(result.user.empleado_id,15);
    assert.equal(result.user.id,8);
    assert.equal(result.user.role,'tecnico');
    assert.equal(queries.filter(sql=>sql.includes('INSERT INTO empleados(')).length,0);
    assert.equal(queries.filter(sql=>sql.includes('INSERT INTO entra_identidades')).length,1);
    assert.equal(queries.filter(sql=>sql.includes('INSERT INTO entra_vinculos_auditoria')).length,1);
  } finally {
    for (const [key,value] of Object.entries(old)) value===undefined ? delete process.env[key] : process.env[key]=value;
  }
});

test('una coincidencia ambigua da acceso como cliente sin entregar el historial ajeno', async () => {
  const old=Object.fromEntries(['AZURE_TENANT_ID','AZURE_CLIENT_ID','AZURE_CLIENT_SECRET','AZURE_REDIRECT_URI'].map(k=>[k,process.env[k]]));
  const tenant='11111111-1111-4111-8111-111111111111';
  Object.assign(process.env,{AZURE_TENANT_ID:tenant,AZURE_CLIENT_ID:'test-client',AZURE_CLIENT_SECRET:'test-secret',AZURE_REDIRECT_URI:'https://test.invalid/auth/callback'});
  const inserts=[];
  const db={async query(sql,params=[]) {
    if (sql.includes('FROM entra_identidades i JOIN empleados')) return {rows:[]};
    if (sql.includes('SELECT e.* FROM empleados e WHERE')) return {rows:[{id:1,estado:'activo'},{id:2,estado:'activo'}]};
    if (sql.startsWith('INSERT')) inserts.push({sql,params});
    if (sql.includes('INSERT INTO empleados(')) return {rows:[{id:99,nombre:'Nueva persona',email:null,role:'cliente',estado:'activo',identidad_provisional:true}]};
    if (sql.includes('SELECT * FROM usuarios')) return {rows:[]};
    if (sql.includes('SELECT id FROM usuarios WHERE username')) return {rows:[],rowCount:0};
    if (sql.includes('INSERT INTO usuarios')) return {rows:[{id:77,username:params[1],session_version:1}]};
    return {rows:[]};
  }};
  try {
    const result=await provisionPerson({tenant_id:tenant,object_id:'55555555-5555-4555-8555-555555555555',nombre:'Nueva persona',email:'igual@example.com',area:'',puesto:'',empresa:''},db,{login:true});
    assert.equal(result.user.role,'cliente');
    assert.equal(result.user.empleado_id,99);
    assert.equal(result.user.email,'igual@example.com');
    assert.ok(inserts.some(item=>item.sql.includes('INSERT INTO empleados(') && item.params[1]===null && item.params[5]===true));
    assert.equal(inserts.filter(item=>item.sql.includes('INSERT INTO empleados_correos')).length,0);
  } finally {
    for (const [key,value] of Object.entries(old)) value===undefined ? delete process.env[key] : process.env[key]=value;
  }
});
