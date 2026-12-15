const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const jwt=require('jsonwebtoken');
const {sanitizeReturnTo,isAzureAuthConfigured,beginMicrosoftLogin,verifyMicrosoftToken,exchangeCodeForMicrosoftIdentity}=require('../src/services/azure-auth.service');
const {config}=require('../src/services/entra-directory.service');
const tenant='11111111-1111-4111-8111-111111111111', client='client-test';
process.env.AZURE_TENANT_ID=tenant;process.env.AZURE_CLIENT_ID=client;process.env.AZURE_CLIENT_SECRET='test-only';process.env.AZURE_REDIRECT_URI='https://test.invalid/auth/callback';
test('callback sólo vuelve a una ruta local segura',()=>{
  for(const value of ['https://external.invalid','//external.invalid','/\\external.invalid','/auth/callback?code=x',null])assert.equal(sanitizeReturnTo(value),'/aplicacion');
  assert.equal(sanitizeReturnTo('/tecnico'),'/tecnico');
});
test('tenant concreto obligatorio y proveedor simulado imposible en producción',()=>{
  assert.equal(isAzureAuthConfigured(),true);
  process.env.AZURE_TENANT_ID='common';assert.equal(isAzureAuthConfigured(),false);process.env.AZURE_TENANT_ID=tenant;
  process.env.ENTRA_TEST_PROVIDER_URL='http://127.0.0.1:9000';process.env.NODE_ENV='production';
  assert.throws(config);delete process.env.ENTRA_TEST_PROVIDER_URL;process.env.NODE_ENV='test';
});
test('inicio OIDC usa nonce, PKCE y state opaco con vínculo privado al navegador',async()=>{
  let parameters;
  const db={query:async(sql,p)=>{if(sql.startsWith('INSERT'))parameters=p;return {rows:[]};}};
  const start=await beginMicrosoftLogin('/aplicacion',db),url=new URL(start.url);
  assert.equal(url.searchParams.get('code_challenge_method'),'S256');assert.ok(url.searchParams.get('nonce'));
  assert.equal(parameters[0],crypto.createHash('sha256').update(url.searchParams.get('state')).digest('base64url'));
  assert.notEqual(parameters[1],start.browser);assert.ok(!start.url.includes(process.env.AZURE_CLIENT_SECRET));
  assert.equal(url.searchParams.get('code_challenge'),crypto.createHash('sha256').update(parameters[3]).digest('base64url'));
});
test('verifica firma RS256, emisor, audiencia, tenant, exp, iat y nonce',async()=>{
  const {privateKey,publicKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
  const issuer=`https://login.microsoftonline.com/${tenant}/v2.0`,jwks=`https://login.microsoftonline.com/${tenant}/keys`;
  const fetchImpl=async url=>({ok:true,json:async()=>String(url).includes('openid-configuration')?{issuer,jwks_uri:jwks}:{keys:[{...publicKey.export({format:'jwk'}),kid:'signed-unit',use:'sig'}]}});
  const claims={tid:tenant,oid:'22222222-2222-4222-8222-222222222222',nonce:'expected',iss:issuer,aud:client};
  const sign=(changes={},options={})=>jwt.sign({...claims,...changes},privateKey,{algorithm:'RS256',keyid:'signed-unit',expiresIn:300,...options});
  assert.equal((await verifyMicrosoftToken(sign(),'expected',fetchImpl)).tenant_id,tenant);
  for(const changes of [{tid:'99999999-9999-4999-8999-999999999999'},{aud:'another'},{iss:'https://evil.invalid'},{nonce:'wrong'},{oid:'not-a-guid'}])await assert.rejects(verifyMicrosoftToken(sign(changes),'expected',fetchImpl));
  await assert.rejects(verifyMicrosoftToken(sign({}, {expiresIn:-3600}),'expected',fetchImpl));
  await assert.rejects(verifyMicrosoftToken(jwt.sign(claims,'known',{algorithm:'HS256'}),'expected',fetchImpl));
  const forged=sign().split('.');forged[1]=Buffer.from(JSON.stringify({...claims,name:'Forged'})).toString('base64url');
  await assert.rejects(verifyMicrosoftToken(forged.join('.'),'expected',fetchImpl));
});
test('state ausente, usado o de otro navegador no consulta Microsoft',async()=>{
  const fetchImpl=()=>{throw new Error('No debe contactar el proveedor');};
  await assert.rejects(exchangeCodeForMicrosoftIdentity({code:'c',state:'s',browser:'wrong',fetchImpl,db:{query:async()=>({rows:[]})}}),e=>e.status===400);
  await assert.rejects(exchangeCodeForMicrosoftIdentity({code:'c',state:'s',fetchImpl}),e=>e.status===400);
});
