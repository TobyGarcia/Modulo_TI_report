import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const manifestScript = html.match(/<script>\s*(\/\/ El técnico instala[\s\S]*?)<\/script>/)?.[1];
const supervisor = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url)));
const technician = JSON.parse(readFileSync(new URL('../public/manifest-tecnico.webmanifest', import.meta.url)));

function manifestFor(pathname) {
  const link = { href: '/manifest.webmanifest' };
  assert.ok(manifestScript, 'Debe existir el selector de manifiesto');
  vm.runInNewContext(manifestScript, {
    window: { location: { pathname } },
    document: { getElementById: () => link },
  });
  return link.href;
}

test('el acceso técnico selecciona una PWA que inicia en /tecnico', () => {
  assert.equal(manifestFor('/tecnico'), '/manifest-tecnico.webmanifest');
  assert.equal(manifestFor('/TECNICO/'), '/manifest-tecnico.webmanifest');
  assert.equal(technician.start_url, '/tecnico');
  assert.notEqual(technician.id, supervisor.id);
});

test('supervisión, cliente y rutas similares conservan su PWA', () => {
  for (const path of ['/supervisor', '/aplicacion', '/scan/1', '/tecnico-otro']) {
    assert.equal(manifestFor(path), '/manifest.webmanifest');
  }
  assert.equal(supervisor.start_url, '/supervisor');
});
