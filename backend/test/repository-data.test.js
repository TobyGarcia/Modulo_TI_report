const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { checkRepositoryData } = require('../../scripts/check-repository-data.cjs');

test('el control de repositorio detecta datos versionados sin mostrar secretos ni revisar copias privadas ignoradas', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-repository-check-'));
  try {
    execFileSync('git', ['init', '--quiet', root]);
    const recovery = Array(8).fill('123456').join('-');
    const privateKey = ['-----BEGIN', 'PRIVATE KEY-----'].join(' ');
    for (const [file, value] of Object.entries({
      'inventario.csv': `equipo,clave\nFICTICIO,${recovery}`,
      'respaldo.dump': 'Datos ficticios',
      'llave.pem': privateKey,
      '.env': 'PRIVATE_SETTING=only-local-test',
      '.env.example': 'SETTING=configure-me',
      'output/informe.pdf': 'Documento operativo ficticio',
      'src/normal.js': 'module.exports = true;',
    })) {
      fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      fs.writeFileSync(path.join(root, file), value);
    }
    execFileSync('git', ['add', '.'], { cwd: root });
    fs.mkdirSync(path.join(root, 'scratch'));
    fs.writeFileSync(path.join(root, 'scratch', 'privado.txt'), recovery);
    const findings = checkRepositoryData(root);
    assert.deepEqual(findings.map(x => x.file).sort(), ['.env', 'inventario.csv', 'llave.pem', 'output/informe.pdf', 'respaldo.dump']);
    assert.ok(!JSON.stringify(findings).includes(recovery));
    assert.ok(!JSON.stringify(findings).includes(privateKey));
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
