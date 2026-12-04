// Generates the short PCM notification sound packaged in the Android app.
const fs = require('node:fs');
const path = require('node:path');
const sampleRate = 22050;
const samples = Math.floor(sampleRate * 0.18);
const buffer = Buffer.alloc(44 + samples * 2);
buffer.write('RIFF', 0); buffer.writeUInt32LE(buffer.length - 8, 4); buffer.write('WAVEfmt ', 8);
buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22);
buffer.writeUInt32LE(sampleRate, 24); buffer.writeUInt32LE(sampleRate * 2, 28);
buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(samples * 2, 40);
for (let i = 0; i < samples; i++) {
  const envelope = Math.min(1, i / 220, (samples - i) / 220);
  buffer.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 880 * i / sampleRate) * envelope * 10000), 44 + i * 2);
}
const target = path.join(__dirname, 'app', 'src', 'main', 'res', 'raw');
fs.mkdirSync(target, { recursive: true });
fs.writeFileSync(path.join(target, 'ticket_beep.wav'), buffer);
