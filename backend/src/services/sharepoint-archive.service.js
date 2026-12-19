const MONTHS_ES = [
  '01_Enero', '02_Febrero', '03_Marzo', '04_Abril', '05_Mayo', '06_Junio',
  '07_Julio', '08_Agosto', '09_Septiembre', '10_Octubre', '11_Noviembre', '12_Diciembre'
];

function toMexicoDateParts(inputDate = new Date()) {
  const d = inputDate instanceof Date ? inputDate : new Date(inputDate);
  const valid = Number.isNaN(d.getTime()) ? new Date() : d;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(valid);
  const get = (type) => Number(parts.find((p) => p.type === type)?.value || 0);
  return { year: get('year'), month: get('month'), day: get('day') };
}

function getIsoWeekInfo(year, month, day) {
  const utc = new Date(Date.UTC(year, month - 1, day));
  const isoDay = utc.getUTCDay() || 7;
  const monday = new Date(utc);
  monday.setUTCDate(utc.getUTCDate() - (isoDay - 1));
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  const thursday = new Date(utc);
  thursday.setUTCDate(utc.getUTCDate() + (4 - isoDay));
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((thursday - yearStart) / 86400000) + 1) / 7);
  const fmt = (d) => d.toISOString().slice(0, 10);
  return {
    weekFolder: `S${String(weekNo).padStart(2, '0')}_${fmt(monday)}_al_${fmt(sunday)}`
  };
}

function sanitizeSegment(value, fallback = 'General') {
  const clean = String(value || '').trim().replace(/[\\/:*?"<>|#%{}~&]/g, '_');
  return clean || fallback;
}

function buildSharePointArchivePath({ category = '01_Tickets_Mesa_Ayuda', date = new Date(), filename, rootFolder } = {}) {
  const root = String(rootFolder ?? process.env.SHAREPOINT_ROOT_FOLDER ?? '').replace(/^\/+|\/+$/g, '');
  const { year, month, day } = toMexicoDateParts(date);
  const monthFolder = MONTHS_ES[month - 1] || '01_Enero';
  const { weekFolder } = getIsoWeekInfo(year, month, day);
  const safeFile = sanitizeSegment(filename, `documento-${Date.now()}.pdf`);
  const segments = [root, sanitizeSegment(category), String(year), monthFolder, weekFolder, safeFile].filter(Boolean);
  return segments.join('/');
}

async function getGraphToken() {
  const tenantId = process.env.SHAREPOINT_TENANT_ID || process.env.AZURE_TENANT_ID || process.env.M365_TENANT_ID;
  const clientId = process.env.SHAREPOINT_CLIENT_ID || process.env.AZURE_CLIENT_ID || process.env.M365_CLIENT_ID;
  const clientSecret = process.env.SHAREPOINT_CLIENT_SECRET || process.env.AZURE_CLIENT_SECRET || process.env.M365_CLIENT_SECRET;
  if (!tenantId || !clientId || !clientSecret) {
    throw new Error('Faltan credenciales de Azure/M365 para archivar en SharePoint.');
  }
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    scope: 'https://graph.microsoft.com/.default',
    grant_type: 'client_credentials'
  });
  const res = await fetch(`https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`, { method: 'POST', body });
  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'No se pudo obtener token de Graph para SharePoint.');
  }
  return data.access_token;
}

async function archivePdfToSharePoint({ category, date, filename, pdfBuffer, metadata = {} }) {
  if (String(process.env.SHAREPOINT_ENABLED || '').toLowerCase() !== 'true') {
    return { skipped: true, reason: 'disabled' };
  }
  const archivePath = buildSharePointArchivePath({ category, date, filename });
  const webhookUrl = String(process.env.SHAREPOINT_WEBHOOK_URL || '').trim();
  if (webhookUrl) {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path: archivePath,
        filename: sanitizeSegment(filename),
        contentBase64: Buffer.from(pdfBuffer).toString('base64'),
        metadata
      })
    });
    if (!res.ok) throw new Error(`Webhook SharePoint respondió HTTP ${res.status}`);
    return { uploaded: true, via: 'webhook', path: archivePath };
  }

  const host = String(process.env.SHAREPOINT_SITE_HOST || '').trim();
  const sitePath = String(process.env.SHAREPOINT_SITE_PATH || '').trim();
  if (!host || !sitePath) {
    throw new Error('Configura SHAREPOINT_SITE_HOST y SHAREPOINT_SITE_PATH.');
  }
  const token = await getGraphToken();
  const headers = { Authorization: `Bearer ${token}` };

  const siteRes = await fetch(`https://graph.microsoft.com/v1.0/sites/${host}:${sitePath}`, { headers });
  const siteData = await siteRes.json().catch(() => ({}));
  if (!siteRes.ok || !siteData.id) {
    throw new Error(siteData.error?.message || `No se pudo resolver el sitio SharePoint (${siteRes.status}).`);
  }

  let driveId = null;
  const driveName = String(process.env.SHAREPOINT_DRIVE_NAME || '').trim().toLowerCase();
  if (driveName) {
    const drivesRes = await fetch(`https://graph.microsoft.com/v1.0/sites/${siteData.id}/drives`, { headers });
    const drivesData = await drivesRes.json().catch(() => ({}));
    const match = (drivesData.value || []).find((d) => String(d.name || '').trim().toLowerCase() === driveName);
    if (match) driveId = match.id;
  }
  if (!driveId) {
    const defRes = await fetch(`https://graph.microsoft.com/v1.0/sites/${siteData.id}/drive`, { headers });
    const defData = await defRes.json().catch(() => ({}));
    if (!defRes.ok || !defData.id) {
      throw new Error(defData.error?.message || `No se pudo obtener la biblioteca SharePoint (${defRes.status}).`);
    }
    driveId = defData.id;
  }

  const encodedPath = archivePath.split('/').map(encodeURIComponent).join('/');
  const uploadRes = await fetch(
    `https://graph.microsoft.com/v1.0/sites/${siteData.id}/drives/${driveId}/root:/${encodedPath}:/content?@microsoft.graph.conflictBehavior=rename`,
    {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/pdf' },
      body: pdfBuffer
    }
  );
  const uploadData = await uploadRes.json().catch(() => ({}));
  if (!uploadRes.ok) {
    throw new Error(uploadData.error?.message || `Error al subir PDF a SharePoint (${uploadRes.status}).`);
  }
  return { uploaded: true, via: 'graph', path: archivePath, itemId: uploadData.id, webUrl: uploadData.webUrl };
}

async function archivePdfSafely(params) {
  try {
    return await archivePdfToSharePoint(params);
  } catch (err) {
    console.warn('No se pudo archivar PDF en SharePoint:', err.message);
    return { skipped: false, error: err.message };
  }
}

module.exports = {
  buildSharePointArchivePath,
  archivePdfToSharePoint,
  archivePdfSafely
};
