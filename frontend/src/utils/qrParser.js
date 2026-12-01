/**
 * Extrae el ID numérico de equipo a partir de distintos formatos de código QR o entrada manual:
 * - URL completa: https://dominio/scan/123, http://192.168.1.10:5173/scan/123/
 * - Ruta relativa: /scan/123, scan/123
 * - ID numérico directo: 123, #123
 *
 * @param {string} rawValue
 * @returns {string | null} ID numérico normalizado o null si no es válido.
 */
export function parseEquipmentQrPayload(rawValue) {
  if (typeof rawValue !== 'string') return null;
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  // 1. ID numérico directo (opcionalmente prefijado con #)
  const directMatch = trimmed.match(/^#?(\d+)$/);
  if (directMatch) {
    const num = Number.parseInt(directMatch[1], 10);
    return num > 0 ? String(num) : null;
  }

  // 2. Ruta relativa o URL completa con segmento /scan/:id
  let pathname = trimmed;
  try {
    if (/^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(trimmed)) {
      pathname = new URL(trimmed).pathname;
    } else {
      // Quitar query string o hash si es ruta relativa
      pathname = trimmed.split(/[?#]/)[0];
    }
  } catch {
    return null;
  }

  const scanMatch = pathname.match(/(?:^|\/)scan\/(\d+)\/?$/i);
  if (scanMatch) {
    const num = Number.parseInt(scanMatch[1], 10);
    return num > 0 ? String(num) : null;
  }

  return null;
}
