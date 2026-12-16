import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const oauthHelperSource = readFileSync(new URL('../src/utils/microsoftOAuth.js', import.meta.url), 'utf8');
const teamsManifest = JSON.parse(readFileSync(new URL('../../teams-app/manifest.json', import.meta.url), 'utf8'));
const prodEnv = readFileSync(new URL('../.env.production', import.meta.url), 'utf8');

test('microsoftOAuth usa Teams SDK authenticate o popup cuando está embebido y valida orígenes', () => {
  assert.match(oauthHelperSource, /@microsoft\/teams-js/);
  assert.match(oauthHelperSource, /authentication\.authenticate/);
  assert.match(oauthHelperSource, /window\.self !== window\.top/);
  assert.match(oauthHelperSource, /window\.open\(/);
  assert.match(oauthHelperSource, /event\.origin !== window\.location\.origin/);
  assert.match(oauthHelperSource, /BroadcastChannel/);
});

test('Teams manifest y APK de producción apuntan a https://it.itzamna.mx', () => {
  assert.deepEqual(teamsManifest.validDomains, ['it.itzamna.mx']);
  assert.equal(teamsManifest.staticTabs[0].contentUrl, 'https://it.itzamna.mx/supervisor');
  assert.equal(teamsManifest.staticTabs[1].contentUrl, 'https://it.itzamna.mx/aplicacion');
  assert.match(prodEnv, /^VITE_API_URL=https:\/\/it\.itzamna\.mx\/api$/m);
});
