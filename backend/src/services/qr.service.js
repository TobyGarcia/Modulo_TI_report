const QRCode = require('qrcode');
const os = require('os');

function getLocalIpAddress() {
  if (process.env.SERVER_HOST_IP) {
    return process.env.SERVER_HOST_IP;
  }

  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      // Ignorar interfaces de Docker (172.17.x.x, 172.18.x.x) e internas
      if (iface.family === 'IPv4' && !iface.internal) {
        if (!iface.address.startsWith('172.17.') && !iface.address.startsWith('172.18.')) {
          return iface.address;
        }
      }
    }
  }
  return null;
}

async function generateQRDataUrl(dataString) {
  try {
    return await QRCode.toDataURL(dataString, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 300,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    });
  } catch (err) {
    console.error('Error al generar código QR:', err);
    throw err;
  }
}

// La URL pública es configuración del servidor, nunca un encabezado o
// parámetro controlado por el cliente. En instalaciones existentes de Render
// se conserva como alternativa el primer origen HTTPS permitido por CORS.
function getQrBaseUrl(developmentHost) {
  const configured = process.env.PUBLIC_QR_BASE_URL?.trim();
  const isProduction = process.env.NODE_ENV === 'production';
  const corsFallback = isProduction && !configured
    ? (process.env.CORS_ORIGINS || '').split(',').map(value => value.trim())
      .find(value => value.startsWith('https://'))
    : null;
  const value = configured || corsFallback;
  if (value) {
    try {
      const url = new URL(value);
      if (!['http:', 'https:'].includes(url.protocol) || (isProduction && url.protocol !== 'https:') ||
          url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
      return url.origin;
    } catch {
      return null;
    }
  }
  if (isProduction) return null;
  const host = developmentHost || getLocalIpAddress();
  if (!host || typeof host !== 'string' || !/^[a-zA-Z0-9.-]+$/.test(host)) return null;
  return `http://${host}:5173`;
}

module.exports = {
  getLocalIpAddress,
  generateQRDataUrl,
  getQrBaseUrl,
};
