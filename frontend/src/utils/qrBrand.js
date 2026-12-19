export const DEFAULT_QR_BRAND = 'ITZ';

export const QR_BRAND_KEYS = ['ITZ', 'AQR', 'BLM', 'ASP', 'MOS', 'AGR'];

export const QR_BRAND_STYLES = {
  ITZ: {
    primary: '#000000',
    accent: '#ffcb24',
    gradientStart: '#000000',
    gradientEnd: '#ffcb24',
    logoSize: { width: 39, height: 19 },
  },
  AQR: {
    primary: '#000000',
    accent: '#2e81ab',
    gradientStart: '#2e81ab',
    gradientEnd: '#51c8f3',
    logoSize: { width: 38, height: 18 },
  },
  BLM: {
    primary: '#000000',
    accent: '#f8931f',
    gradientStart: '#000000',
    gradientEnd: '#f8931f',
    logoSize: { width: 42, height: 15 },
  },
  ASP: {
    primary: '#561c30',
    accent: '#d0a13a',
    gradientStart: '#561c30',
    gradientEnd: '#d0a13a',
    logoSize: { width: 44, height: 12 },
  },
  MOS: {
    primary: '#142b4d',
    accent: '#4f4f4f',
    gradientStart: '#142b4d',
    gradientEnd: '#4f4f4f',
    logoSize: { width: 43, height: 15 },
  },
  AGR: {
    primary: '#2e5b1e',
    accent: '#4caf50',
    gradientStart: '#1a472a',
    gradientEnd: '#4caf50',
    logoSize: { width: 32, height: 32 },
  },
};

const BRAND_SET = new Set(QR_BRAND_KEYS);

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

export function matchQrBrandFromCompanyText(rawValue) {
  const normalized = normalizeText(rawValue);
  if (!normalized) return null;
  if (BRAND_SET.has(normalized)) return normalized;

  // Evaluar filiales antes que ITZ (por si el nombre incluye "by ITZAMNA")
  if (
    normalized.includes('MCCLICK') ||
    normalized.includes('MACCLICK') ||
    /\b(MOS|MCC|MCK)\b/.test(normalized)
  ) {
    return 'MOS';
  }
  if (normalized.includes('AGROKOOL') || /\b(AGR|AGK)\b/.test(normalized)) {
    return 'AGR';
  }
  if (
    normalized.includes('AQUARIO') ||
    normalized.includes('ACUARIO') ||
    /\bAQR\b/.test(normalized)
  ) {
    return 'AQR';
  }
  if (normalized.includes('ASPROMEX') || /\bASP\b/.test(normalized)) {
    return 'ASP';
  }
  if (normalized.includes('BALAM') || /\bBLM\b/.test(normalized)) {
    return 'BLM';
  }
  if (normalized.includes('ITZAMNA') || /\bITZ\b/.test(normalized)) {
    return 'ITZ';
  }

  return null;
}

export function matchQrBrandFromHostname(rawHostname) {
  const normalized = normalizeText(rawHostname);
  if (!normalized) return null;

  // Hostnames corporativos estilo AGRCAMKAGM, ASPCAMFAHG, ITZCAMVIGILANCIA o STARLINK-ITZ-01
  const prefixMatch = normalized.match(/^(AGR|AQR|ASP|BLM|ITZ|MOS)(?:[-_]|[A-Z]{3,})/);
  if (prefixMatch && BRAND_SET.has(prefixMatch[1])) {
    return prefixMatch[1];
  }

  const tokenMatch = normalized.match(/(?:^|[-_\s])(AGR|AQR|ASP|BLM|ITZ|MOS)(?:[-_\s]|$)/);
  if (tokenMatch && BRAND_SET.has(tokenMatch[1])) {
    return tokenMatch[1];
  }

  return null;
}

export function resolveQrBrandKey(equipoOrCompany, fallbackHostname = '') {
  if (equipoOrCompany && typeof equipoOrCompany === 'object') {
    const fromCompany = matchQrBrandFromCompanyText(equipoOrCompany.empresa);
    if (fromCompany) return fromCompany;

    const fromEmployeeCompany = matchQrBrandFromCompanyText(equipoOrCompany.empleado_empresa);
    if (fromEmployeeCompany) return fromEmployeeCompany;

    const fromHostname = matchQrBrandFromHostname(equipoOrCompany.hostname);
    if (fromHostname) return fromHostname;

    return DEFAULT_QR_BRAND;
  }

  return (
    matchQrBrandFromCompanyText(equipoOrCompany) ||
    matchQrBrandFromHostname(fallbackHostname) ||
    DEFAULT_QR_BRAND
  );
}

export function getQrGradientId(brandKey) {
  const safeKey = BRAND_SET.has(brandKey) ? brandKey : DEFAULT_QR_BRAND;
  return `qr-grad-${safeKey}`;
}

export function getQrForegroundFill(brandKey) {
  const safeKey = BRAND_SET.has(brandKey) ? brandKey : DEFAULT_QR_BRAND;
  const fallbackColor = QR_BRAND_STYLES[safeKey].primary;
  return `url(#${getQrGradientId(safeKey)}) ${fallbackColor}`;
}
