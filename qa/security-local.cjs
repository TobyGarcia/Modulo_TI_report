// Creates its own disposable PostgreSQL container. Never accepts a database URL.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'scratch', 'security-qa');
const container = 'inventory-security-qa-' + crypto.randomBytes(8).toString('hex');
const password = crypto.randomBytes(20).toString('hex');
// Do not inherit database URLs, mail/SSH configuration, NODE_OPTIONS or loaders
// from the interactive shell. Tests may only connect to the container below.
const localEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|TEMP|TMP|HOME|USERPROFILE|APPDATA|LOCALAPPDATA|COMSPEC)$/i.test(key)));
localEnv.NODE_ENV = 'test';
localEnv.JWT_SECRET = crypto.randomBytes(48).toString('hex');
const report = { startedAt: new Date().toISOString(), node: process.version, database: 'Disposable PostgreSQL 16 on loopback', checks: [] };
fs.mkdirSync(output, { recursive: true });
let created = false;
function docker(args, required = true) {
  const result = spawnSync('docker', args, { encoding: 'utf8', windowsHide: true, timeout: 180000 });
  if (required && result.status !== 0) throw new Error(result.stderr || result.error?.message || 'Docker command failed');
  return result;
}
function run(name, args, cwd, env) {
  process.stdout.write(`Ejecutando ${name}...\n`);
  const result = spawnSync(process.execPath, args, { cwd, env, encoding: 'utf8', maxBuffer: 15 * 1024 * 1024, windowsHide: true, timeout: 180000 });
  fs.writeFileSync(path.join(output, name + '.log'), (result.stdout || '') + '\n' + (result.stderr || ''));
  const stats = Object.fromEntries(['tests', 'pass', 'fail', 'skipped'].map(key => [key, Number(result.stdout?.match(new RegExp('^# ' + key + ' (\\d+)$', 'm'))?.[1] || 0)]));
  report.checks.push({ name, exitCode: result.status, ...stats });
  const permissions = result.stdout?.match(/# (\d+) peticiones denegadas correctamente; 0 consultas de negocio y 0 transacciones/);
  if (permissions) report.authorizationMatrix = { deniedRequests: Number(permissions[1]), businessQueries: 0, transactions: 0 };
  const corpus = result.stdout?.match(/# (\{"files":.*\})/);
  if (corpus) report.corpus = JSON.parse(corpus[1]);
  if (result.status !== 0) throw new Error(`${name} falló. Revisa scratch/security-qa/${name}.log`);
}
(async () => {
  try {
    if (!fs.existsSync(path.join(root, 'backend/node_modules/pg/package.json')) || !fs.existsSync(path.join(root, 'frontend/node_modules/vite/bin/vite.js'))) {
      throw new Error('Instala dependencias con npm ci --prefix backend --ignore-scripts y npm ci --prefix frontend --ignore-scripts');
    }
    docker(['run', '--rm', '-d', '--name', container, '-p', '127.0.0.1::5432', '-e', 'POSTGRES_USER=qr_test',
      '-e', 'POSTGRES_PASSWORD=' + password, '-e', 'POSTGRES_DB=sistema_qr_test', 'postgres:16-alpine']);
    created = true;
    const port = docker(['port', container, '5432/tcp']).stdout.trim().match(/^127\.0\.0\.1:(\d+)$/)?.[1];
    if (!port) throw new Error('El contenedor debe exponer PostgreSQL únicamente en loopback');
    let ready = false;
    for (let attempt = 0; attempt < 60; attempt++) {
      if (docker(['exec', container, 'pg_isready', '-U', 'qr_test', '-d', 'sistema_qr_test'], false).status === 0) { ready = true; break; }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    if (!ready) throw new Error('PostgreSQL de pruebas no está listo');
    const databaseUrl = `postgresql://qr_test:${password}@127.0.0.1:${port}/sistema_qr_test`;
    const env = { ...localEnv, QR_TEST_DATABASE_URL: databaseUrl, DATABASE_URL: databaseUrl, DB_SSL: 'false' };
    if (process.env.QR_TEST_AUDIT_DIR) env.QR_TEST_AUDIT_DIR = process.env.QR_TEST_AUDIT_DIR;
    const files = (dir, suffix) => fs.readdirSync(path.join(root, dir)).filter(file => file.endsWith(suffix)).map(file => path.join(root, dir, file));
    run('backend', ['--test', '--test-reporter=tap', ...files('backend/test', '.test.js')], root, env);
    run('frontend', ['--test', '--test-reporter=tap', ...files('frontend/test', '.test.mjs')], root, localEnv);
    run('build', [path.join(root, 'frontend/node_modules/vite/bin/vite.js'), 'build'], path.join(root, 'frontend'), { ...localEnv, NODE_ENV: 'production', VITE_API_URL: '/api' });
  } catch (error) {
    report.error = error.message;
    process.exitCode = 1;
  } finally {
    if (created) {
      const stopped = docker(['stop', container], false);
      report.testContainerRemoved = stopped.status === 0;
      if (!report.testContainerRemoved) { report.cleanupError = stopped.stderr; process.exitCode = 1; }
    }
    report.finishedAt = new Date().toISOString();
    fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
  }
})();
