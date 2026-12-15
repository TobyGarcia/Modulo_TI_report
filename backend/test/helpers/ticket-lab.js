// Disposable integration lab. Never reads .env or inherits operational settings.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
const tenant = '11111111-1111-4111-8111-111111111111';
const oid = n => `22222222-2222-4222-8222-${String(n).padStart(12,'0')}`;
function guard(url) {
  const parsed = new URL(url);
  if (!['postgres:','postgresql:'].includes(parsed.protocol) || !['127.0.0.1','localhost'].includes(parsed.hostname) || parsed.pathname !== '/sistema_qr_test' || parsed.search || parsed.hash) throw new Error('Sólo se permite sistema_qr_test en loopback, sin parámetros adicionales.');
  return parsed;
}
async function availablePort() {
  const server = net.createServer(); await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const port=server.address().port; await new Promise(resolve=>server.close(resolve)); return port;
}
async function startLab(databaseUrl) {
  guard(databaseUrl);
  const schema = 'tickets_' + crypto.randomBytes(8).toString('hex');
  const pool = new Pool({ connectionString:databaseUrl, options:`-c search_path=${schema}`, max:15 });
  await pool.query(`CREATE SCHEMA "${schema}"`);
  const directory = [
    ['Ana Prueba','ana@pruebas.invalid','Administración'],['Bruno Prueba','bruno@pruebas.invalid','Operaciones'],
    ['Carla Prueba','carla@pruebas.invalid','Finanzas'],['Cuenta Desactivada','inactiva@pruebas.invalid','TI'],['Invitado Prueba','guest@pruebas.invalid','Externo']
  ].map(([displayName,mail,department],i)=>({ id:oid(i+1),displayName,mail,userPrincipalName:mail,department,jobTitle:'Puesto de prueba',companyName:'Empresa de prueba',officeLocation:'Laboratorio',accountEnabled:i!==3,userType:i===4?'Guest':'Member' }));
  const { privateKey,publicKey } = crypto.generateKeyPairSync('rsa',{modulusLength:2048});
  const jwk={ ...publicKey.export({format:'jwk'}),kid:'local-fixture-key',alg:'RS256',use:'sig' };
  const mock=express(), codes=new Map(), requests=[];
  mock.use(express.urlencoded({extended:false}));
  mock.use((req,res,next)=>{requests.push(`${req.method} ${req.path}`);next();});
  const mockServer=mock.listen(0,'127.0.0.1'); await new Promise(resolve=>mockServer.once('listening',resolve));
  const provider=`http://127.0.0.1:${mockServer.address().port}`;
  mock.get(`/${tenant}/v2.0/.well-known/openid-configuration`,(_req,res)=>res.json({issuer:`${provider}/${tenant}/v2.0`,jwks_uri:`${provider}/keys`}));
  mock.get('/keys',(_req,res)=>res.json({keys:[jwk]}));
  mock.get(`/${tenant}/oauth2/v2.0/authorize`,(req,res)=>{
    if (!req.query.person) {
      const links=directory.map(p=>{const url=new URL(req.originalUrl,provider);url.searchParams.set('person',p.id);return `<li><a href="${url.pathname+url.search.replaceAll('&','&amp;')}">${p.displayName} · ${p.mail}</a></li>`;}).join('');
      return res.send(`<!doctype html><html lang="es"><meta charset="utf-8"><title>Directorio simulado local</title><body><h1>Directorio simulado local</h1><p>Prueba aislada. Estas cuentas son ficticias; no es Microsoft.</p><ul>${links}</ul></body></html>`);
    }
    const person=directory.find(p=>p.id===req.query.person);
    if(!person)return res.sendStatus(400);
    const code=crypto.randomBytes(24).toString('hex'); codes.set(code,{...req.query,person});
    const callback=new URL(req.query.redirect_uri);callback.searchParams.set('code',code);callback.searchParams.set('state',req.query.state);res.redirect(callback.href);
  });
  mock.post(`/${tenant}/oauth2/v2.0/token`,(req,res)=>{
    if(req.body.client_id!=='ticket-local-lab' || req.body.client_secret!=='fixture-only-secret')return res.sendStatus(401);
    if(req.body.grant_type==='client_credentials')return res.json({access_token:'fixture-graph-token',expires_in:3600});
    const flow=codes.get(req.body.code);codes.delete(req.body.code);
    if(!flow || crypto.createHash('sha256').update(req.body.code_verifier||'').digest('base64url')!==flow.code_challenge)return res.status(400).json({error:'invalid_grant'});
    const mode=flow.invalid;
    const claims={tid:mode==='tenant'?'99999999-9999-4999-8999-999999999999':tenant,oid:flow.person.id,nonce:mode==='nonce'?'invalid':flow.nonce,
      aud:mode==='audience'?'other-app':'ticket-local-lab',iss:`${provider}/${tenant}/v2.0`,name:flow.person.displayName};
    let token=jwt.sign(claims,privateKey,{algorithm:'RS256',keyid:'local-fixture-key',expiresIn:mode==='expired'?-3600:300});
    if(mode==='signature')token=token.slice(0,-8)+'abcdefgh';
    res.json({id_token:token});
  });
  mock.use('/v1.0',(req,res,next)=>req.headers.authorization==='Bearer fixture-graph-token'?next():res.sendStatus(401));
  mock.get('/v1.0/users/:id',(req,res)=>{const p=directory.find(p=>p.id===req.params.id);return p?res.json(p):res.sendStatus(404);});
  mock.get('/v1.0/users',(req,res)=>{
    const term=(String(req.query.$filter||'').match(/startswith\(displayName,'((?:[^']|'')*)'\)/)?.[1]||'').replaceAll("''", "'").toLowerCase();
    res.json({value:directory.filter(p=>p.accountEnabled&&(p.displayName.toLowerCase().startsWith(term)||p.mail.startsWith(term))).slice(0,10)});
  });
  const port=await availablePort(),base=`http://127.0.0.1:${port}`,cwd=fs.mkdtempSync(path.join(os.tmpdir(),'ticket-lab-'));
  const env=Object.fromEntries(['PATH','Path','SystemRoot','SYSTEMROOT','WINDIR','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
  Object.assign(env,{NODE_ENV:'test',HOST:'127.0.0.1',PORT:String(port),DATABASE_URL:databaseUrl,DB_SSL:'false',PGOPTIONS:`-c search_path=${schema}`,DATABASE_INIT_MODE:'bootstrap',
    JWT_SECRET:crypto.randomBytes(48).toString('hex'),BOOTSTRAP_ADMIN_USERNAME:'admin_prueba',BOOTSTRAP_ADMIN_PASSWORD:'Local-Tickets-2026!',
    PUBLIC_QR_BASE_URL:base,AZURE_TENANT_ID:tenant,AZURE_CLIENT_ID:'ticket-local-lab',AZURE_CLIENT_SECRET:'fixture-only-secret',AZURE_REDIRECT_URI:`${base}/auth/callback`,ENTRA_TEST_PROVIDER_URL:provider});
  let child, logs='';
  async function start(mode='security-only') {
    env.DATABASE_INIT_MODE=mode; logs='';
    child=spawn(process.execPath,[path.resolve(__dirname,'../../src/server.js')],{env,cwd,windowsHide:true,stdio:['ignore','pipe','pipe']});
    child.on('error',e=>{logs+=e.message;});
    for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{logs=(logs+chunk).slice(-16000);});
    for(let attempt=0;attempt<200;attempt++){
      if(child.exitCode!==null)throw new Error(logs);
      try{if((await fetch(`${base}/health`,{signal:AbortSignal.timeout(400)})).ok)return;}catch{}
      await delay(100);
    }
    throw new Error('No arrancó el laboratorio: '+logs);
  }
  async function stop(){if(child&&child.exitCode===null){await new Promise(resolve=>{child.once('exit',resolve);child.kill();});}}
  try {
    await start('bootstrap');
    const hashed=await bcrypt.hash('Local-Tickets-2026!',10);
    const users={};
    for(const [key,role,name] of [['tecnico','tecnico','Técnico Prueba'],['otro_tecnico','tecnico','Otro Técnico'],['supervisor','supervisor','Supervisor Prueba']]){
      const e=(await pool.query('INSERT INTO empleados(nombre,role,estado) VALUES($1,$2,\'activo\') RETURNING id',[name,role])).rows[0];
      const u=(await pool.query('INSERT INTO usuarios(nombre,username,password_hash,role,empleado_id) VALUES($1,$2,$3,$4,$5) RETURNING id',[name,key,hashed,role,e.id])).rows[0]; users[key]={id:u.id,empleado_id:e.id,role,nombre:name};
    }
    await pool.query("INSERT INTO catalogos_areas(nombre) VALUES('Departamento de prueba') ON CONFLICT DO NOTHING");
    return {base,provider,pool,schema,env,directory,requests,users,cwd,start,stop,get logs(){return logs;},
      async cleanup(){await stop();await new Promise(resolve=>mockServer.close(resolve));await pool.query(`DROP SCHEMA "${schema}" CASCADE`);await pool.end();
        if(path.dirname(path.resolve(cwd))!==path.resolve(os.tmpdir())||!path.basename(cwd).startsWith('ticket-lab-'))throw new Error('Directorio temporal inesperado');
        fs.rmSync(cwd,{recursive:true,force:true});},
      async loginMicrosoft(n=1,invalid){
        const begin=await fetch(`${base}/api/auth/microsoft/login?returnTo=/aplicacion`,{redirect:'manual'}),cookie=begin.headers.get('set-cookie')?.split(';')[0];
        const url=new URL(begin.headers.get('location'));url.searchParams.set('person',oid(n));if(invalid)url.searchParams.set('invalid',invalid);
        const auth=await fetch(url,{redirect:'manual'}),callback=new URL(auth.headers.get('location'));
        const response=await fetch(`${base}/api/auth/microsoft/exchange`,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify({code:callback.searchParams.get('code'),state:callback.searchParams.get('state')})});
        return {response,body:await response.json(),cookie,code:callback.searchParams.get('code'),state:callback.searchParams.get('state')};
      }
    };
  } catch(error){await stop();await new Promise(resolve=>mockServer.close(resolve));await pool.query(`DROP SCHEMA "${schema}" CASCADE`);await pool.end();throw error;}
}
module.exports={startLab,guard,tenant,oid};
