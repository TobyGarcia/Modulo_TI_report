const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function checkRepositoryData(root) {
  const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).split('\0').filter(Boolean);
  const findings = [];
  for (const file of tracked) {
    if (file.startsWith('output/') || /\.(dump|backup)$/i.test(file)) {
      findings.push({ file, reason: 'Archivo operativo o respaldo versionado' });
      continue;
    }
    if (/(^|\/)\.env(?:\.(?:local|ec2|(?:development|test|production)\.local))?$/.test(file)) {
      findings.push({ file, reason: 'Configuración privada versionada' });
      continue;
    }
    const absolute = path.join(root, file);
    if (!fs.existsSync(absolute)) continue;
    const buffer = fs.readFileSync(absolute);
    if (buffer.includes(0)) continue;
    const source = buffer.toString('utf8');
    if (/\b\d{6}(?:-\d{6}){7}\b/.test(source)) {
      findings.push({ file, reason: 'Posible clave de recuperación BitLocker' });
    }
    if (/-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/.test(source)) {
      findings.push({ file, reason: 'Posible clave privada' });
    }
  }
  // Sólo se informa el archivo y la clasificación, nunca el secreto encontrado.
  return findings;
}

if (require.main === module) {
  const findings = checkRepositoryData(path.resolve(__dirname, '..'));
  if (findings.length) {
    for (const finding of findings) console.error(`${finding.file}: ${finding.reason}`);
    process.exitCode = 1;
  } else console.log('Sin archivos operativos, respaldos o claves detectados en los archivos versionados.');
}

module.exports = { checkRepositoryData };
