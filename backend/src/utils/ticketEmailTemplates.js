const fs = require('node:fs');
const path = require('node:path');

const ASSETS_DIR = path.join(__dirname, '../assets/email');

const BRAND_COLORS = {
  obsidian: '#111112',
  gold: '#FEC926',
  goldInk: '#855C00',
  canvas: '#F7F7F5',
  card: '#FFFFFF',
  footerBg: '#FAFAF8',
  border: '#E4E4E0',
  borderRow: '#EFEFEC',
  inkPrimary: '#141416',
  inkSecondary: '#52524E',
  inkMuted: '#787872',
  inkFaint: '#A3A39C',
};

const FONT_STACK = "'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif";
const MONO_STACK = "Consolas, 'SFMono-Regular', Menlo, Monaco, 'Courier New', monospace";

const PRIORITY_META = {
  baja: { label: 'Baja', dot: '#787872', color: '#52524E' },
  media: { label: 'Media', dot: '#C48A00', color: '#141416' },
  alta: { label: 'Alta', dot: '#C2410C', color: '#9A3412' },
  urgente: { label: 'Urgente', dot: '#B91C1C', color: '#991B1B' },
};

const assetCache = new Map();

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function loadPngAsset(fileName, contentId, width, height, alt) {
  const key = `${fileName}:${contentId}`;
  if (assetCache.has(key)) return assetCache.get(key);
  try {
    const filePath = path.join(ASSETS_DIR, fileName);
    const contentBase64 = fs.readFileSync(filePath).toString('base64');
    const asset = {
      name: fileName,
      contentId,
      contentType: 'image/png',
      contentBase64,
      isInline: true,
      width,
      height,
      alt,
    };
    assetCache.set(key, asset);
    return asset;
  } catch {
    assetCache.set(key, null);
    return null;
  }
}

function formatMxDateTime(rawDate) {
  if (!rawDate) return '';
  const parsed = rawDate instanceof Date ? rawDate : new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return String(rawDate);
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(parsed);
}

function resolvePortalUrl() {
  const candidates = [
    process.env.PUBLIC_PORTAL_URL,
    process.env.PUBLIC_ADMIN_URL,
    process.env.FRONTEND_URL,
    process.env.PUBLIC_QR_BASE_URL,
    ...(String(process.env.CORS_ORIGINS || '').split(',')),
  ];
  for (const raw of candidates) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (['https:', 'http:'].includes(parsed.protocol) && !parsed.username && !parsed.password) {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed candidate origins
    }
  }
  return '';
}

function renderStatusStepper(activeStep) {
  const steps = [
    { num: 1, label: 'Recibido' },
    { num: 2, label: 'En proceso' },
    { num: 3, label: 'Finalizado' },
  ];

  const cells = steps.map((step, index) => {
    const isCompleted = step.num < activeStep;
    const isActive = step.num === activeStep;
    const barColor = isActive
      ? BRAND_COLORS.gold
      : isCompleted
        ? BRAND_COLORS.obsidian
        : BRAND_COLORS.border;
    const textColor = isActive
      ? BRAND_COLORS.inkPrimary
      : isCompleted
        ? BRAND_COLORS.inkSecondary
        : BRAND_COLORS.inkFaint;
    const fontWeight = isActive ? '700' : '500';
    const padRight = index < steps.length - 1 ? 'padding-right:10px;' : '';

    return `<td width="33%" valign="top" style="${padRight}">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td style="height:2px;line-height:2px;font-size:1px;background-color:${barColor};">&nbsp;</td>
        </tr>
        <tr>
          <td style="padding-top:7px;font-family:${FONT_STACK};font-size:11px;line-height:14px;font-weight:${fontWeight};color:${textColor};white-space:nowrap;">
            ${step.num}. ${step.label}
          </td>
        </tr>
      </table>
    </td>`;
  }).join('');

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 22px 0;">
    <tr>${cells}</tr>
  </table>`;
}

function renderDetailRows(rows) {
  const validRows = rows.filter((row) => row && row.value !== undefined && row.value !== null && String(row.value).trim() !== '');
  if (!validRows.length) return '';

  const htmlRows = validRows.map((row) => {
    const valueHtml = row.html
      ? row.html
      : `<span style="font-family:${row.mono ? MONO_STACK : FONT_STACK};font-size:13px;line-height:20px;font-weight:${row.bold ? '600' : '400'};color:${BRAND_COLORS.inkPrimary};">${escapeHtml(row.value)}</span>`;

    return `<tr>
      <td width="34%" valign="top" style="padding:10px 12px 10px 0;border-bottom:1px solid ${BRAND_COLORS.borderRow};font-family:${FONT_STACK};font-size:12px;line-height:20px;font-weight:500;color:${BRAND_COLORS.inkMuted};">
        ${escapeHtml(row.label)}
      </td>
      <td width="66%" valign="top" style="padding:10px 0;border-bottom:1px solid ${BRAND_COLORS.borderRow};font-family:${FONT_STACK};font-size:13px;line-height:20px;color:${BRAND_COLORS.inkPrimary};word-break:break-word;">
        ${valueHtml}
      </td>
    </tr>`;
  }).join('');

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;border-top:1px solid ${BRAND_COLORS.border};margin:0 0 20px 0;">
    ${htmlRows}
  </table>`;
}

function renderPlainSection(label, text) {
  const clean = String(text || '').trim();
  if (!clean) return '';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px 0;">
    <tr>
      <td style="padding:0;">
        <div style="font-family:${FONT_STACK};font-size:11px;line-height:15px;font-weight:600;letter-spacing:0.4px;text-transform:uppercase;color:${BRAND_COLORS.inkMuted};margin:0 0 6px 0;">
          ${escapeHtml(label)}
        </div>
        <div style="font-family:${FONT_STACK};font-size:14px;line-height:21px;color:${BRAND_COLORS.inkPrimary};white-space:pre-line;word-break:break-word;">
          ${escapeHtml(clean)}
        </div>
      </td>
    </tr>
  </table>`;
}

function renderPrimaryButton(label, href) {
  if (!href) return '';
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 4px 0;">
    <tr>
      <td align="center" bgcolor="${BRAND_COLORS.obsidian}" style="background-color:${BRAND_COLORS.obsidian};border-radius:4px;">
        <a href="${escapeHtml(href)}" target="_blank" style="display:inline-block;padding:11px 20px;font-family:${FONT_STACK};font-size:13px;line-height:16px;font-weight:600;color:${BRAND_COLORS.gold};text-decoration:none;">
          ${escapeHtml(label)}
        </a>
      </td>
    </tr>
  </table>`;
}

function renderEmailShell({
  preheader,
  eyebrow = 'Mesa de Ayuda TI',
  headerRightValue = '',
  statusLine,
  title,
  greetingName,
  leadMessage,
  bodyHtml = '',
  footerNote = 'Correo automático de seguimiento. Por favor no respondas a este mensaje.',
}) {
  const headerLogo = loadPngAsset('itz-logo-blanco.png', 'itz-logo-blanco', 116, 54, 'ITZ Oil & Gas');
  const footerMark = loadPngAsset('itz-isologo-amarillo.png', 'itz-isologo-amarillo', 22, 18, 'ITZ');

  const inlineAttachments = [];
  for (const asset of [headerLogo, footerMark]) {
    if (asset) {
      inlineAttachments.push({
        name: asset.name,
        contentId: asset.contentId,
        contentType: asset.contentType,
        contentBase64: asset.contentBase64,
        isInline: true,
      });
    }
  }

  const headerLogoHtml = headerLogo
    ? `<img src="cid:${headerLogo.contentId}" alt="ITZ Oil &amp; Gas" width="${headerLogo.width}" height="${headerLogo.height}" style="display:block;border:0;outline:none;text-decoration:none;width:${headerLogo.width}px;height:${headerLogo.height}px;" />`
    : `<span style="font-family:${FONT_STACK};font-size:18px;font-weight:700;letter-spacing:0.8px;color:#FFFFFF;">ITZ <span style="color:${BRAND_COLORS.gold};">|</span> OIL &amp; GAS</span>`;

  const footerMarkHtml = footerMark
    ? `<td width="34" valign="middle" style="padding-right:10px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td bgcolor="${BRAND_COLORS.obsidian}" style="background-color:${BRAND_COLORS.obsidian};border-radius:4px;padding:4px 5px;">
              <img src="cid:${footerMark.contentId}" alt="ITZ" width="${footerMark.width}" height="${footerMark.height}" style="display:block;border:0;outline:none;text-decoration:none;width:${footerMark.width}px;height:${footerMark.height}px;" />
            </td>
          </tr>
        </table>
      </td>`
    : '';

  const rightHeaderHtml = `<div style="font-family:${FONT_STACK};font-size:11px;line-height:15px;font-weight:600;color:${BRAND_COLORS.gold};white-space:nowrap;">
      ${escapeHtml(eyebrow)}
    </div>${headerRightValue ? `<div style="font-family:${MONO_STACK};font-size:12px;line-height:17px;font-weight:600;color:#E4E4E7;margin-top:3px;white-space:nowrap;">${escapeHtml(headerRightValue)}</div>` : ''}`;

  const statusLineHtml = statusLine
    ? `<div style="margin:0 0 8px 0;font-family:${FONT_STACK};font-size:12px;line-height:16px;font-weight:600;color:${statusLine.color};">
        <span style="color:${statusLine.dot};">&#9679;</span>&nbsp;${escapeHtml(statusLine.label)}
      </div>`
    : '';

  const htmlContent = `<!DOCTYPE html>
<html lang="es" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <meta name="color-scheme" content="light only" />
  <meta name="supported-color-schemes" content="light" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:${BRAND_COLORS.canvas};font-family:${FONT_STACK};color:${BRAND_COLORS.inkPrimary};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${BRAND_COLORS.canvas};">
    ${escapeHtml(preheader || `${title} — Mesa de Ayuda TI ITZ Oil & Gas`)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${BRAND_COLORS.canvas}" style="width:100%;background-color:${BRAND_COLORS.canvas};">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <!--[if mso]>
        <table role="presentation" width="580" cellpadding="0" cellspacing="0" border="0" align="center">
        <tr><td>
        <![endif]-->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px;width:100%;background-color:${BRAND_COLORS.card};border:1px solid ${BRAND_COLORS.border};border-radius:4px;overflow:hidden;">
          <!-- Barra superior institucional ITZ (idéntica a la barra de navegación del portal) -->
          <tr>
            <td bgcolor="${BRAND_COLORS.obsidian}" style="background-color:${BRAND_COLORS.obsidian};padding:18px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="middle" align="left" style="padding-right:12px;">
                    ${headerLogoHtml}
                  </td>
                  <td valign="middle" align="right" style="text-align:right;">
                    ${rightHeaderHtml}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td bgcolor="${BRAND_COLORS.gold}" style="background-color:${BRAND_COLORS.gold};height:2px;line-height:2px;font-size:1px;">&nbsp;</td>
          </tr>

          <!-- Contenido plano editorial -->
          <tr>
            <td bgcolor="${BRAND_COLORS.card}" style="background-color:${BRAND_COLORS.card};padding:28px 24px 26px 24px;">
              ${statusLineHtml}
              <h1 style="margin:0 0 12px 0;font-family:${FONT_STACK};font-size:21px;line-height:27px;font-weight:700;color:${BRAND_COLORS.inkPrimary};letter-spacing:-0.3px;">
                ${escapeHtml(title)}
              </h1>
              <p style="margin:0 0 6px 0;font-family:${FONT_STACK};font-size:14px;line-height:21px;color:${BRAND_COLORS.inkPrimary};">
                Hola <strong>${escapeHtml(greetingName || 'Usuario')}</strong>,
              </p>
              <p style="margin:0;font-family:${FONT_STACK};font-size:14px;line-height:21px;color:${BRAND_COLORS.inkSecondary};">
                ${escapeHtml(leadMessage)}
              </p>
              ${bodyHtml}
            </td>
          </tr>

          <!-- Pie discreto con marca ITZ -->
          <tr>
            <td bgcolor="${BRAND_COLORS.footerBg}" style="background-color:${BRAND_COLORS.footerBg};padding:16px 24px;border-top:1px solid ${BRAND_COLORS.border};">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  ${footerMarkHtml}
                  <td valign="middle" style="font-family:${FONT_STACK};">
                    <div style="font-size:12px;line-height:16px;font-weight:600;color:${BRAND_COLORS.inkPrimary};">
                      ITZ Oil &amp; Gas &middot; Mesa de Ayuda TI
                    </div>
                    <div style="font-size:11px;line-height:16px;color:${BRAND_COLORS.inkMuted};margin-top:2px;">
                      ${escapeHtml(footerNote)}
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
        <!--[if mso]>
        </td></tr>
        </table>
        <![endif]-->
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { htmlContent, inlineAttachments };
}

function buildPriorityTextHtml(rawPriority) {
  const key = String(rawPriority || '').trim().toLowerCase();
  const meta = PRIORITY_META[key];
  if (!meta) return escapeHtml(rawPriority || '');
  return `<span style="font-family:${FONT_STACK};font-size:13px;line-height:20px;font-weight:600;color:${meta.color};"><span style="color:${meta.dot};">&#9679;</span>&nbsp;${escapeHtml(meta.label)}</span>`;
}

function buildTicketNotificationEmail({
  ticket = {},
  event = 'ticket_recibido',
  recipientName = '',
  hasPdf = false,
  pdfFileName = '',
  extra = {},
} = {}) {
  const folio = String(ticket.folio || `#${ticket.id || ''}`).trim();
  const name = String(recipientName || ticket.solicitante_nombre || 'Usuario').trim();
  const motive = [ticket.motivo_grupo, ticket.motivo_opcion]
    .filter((v) => v && String(v).trim())
    .join(' · ')
    || ticket.categoria_falla
    || ticket.titulo
    || 'Soporte técnico';
  const tecnico = ticket.tecnico_nombre || extra.tecnico || '';
  const descripcion = ticket.descripcion_problema || '';
  const diagnostico = extra.diagnostico || ticket.diagnostico_tecnico || '';
  const solucion = extra.solucion || ticket.solucion_tecnico || '';
  const comentarios = ticket.comentarios_cierre || '';
  const calificacionNum = Number(ticket.calificacion_servicio);
  const calificacionTexto = Number.isInteger(calificacionNum) && calificacionNum >= 1 && calificacionNum <= 5
    ? `${calificacionNum} / 5`
    : '';

  const eventSpecs = {
    ticket_recibido: {
      step: 1,
      statusLine: { label: 'Recibido', dot: BRAND_COLORS.gold, color: BRAND_COLORS.goldInk },
      title: 'Solicitud recibida',
      subject: `[ITZ Mesa de Ayuda TI] Solicitud recibida — ${folio}`,
      lead: 'Recibimos tu solicitud y quedó registrada en Mesa de Ayuda TI para su atención.',
      dateLabel: 'Registro',
      dateValue: formatMxDateTime(ticket.created_at || ticket.fecha_abierto),
      ctaLabel: 'Ver seguimiento',
    },
    ticket_asignado: {
      step: 1,
      statusLine: { label: 'Recibido · Técnico asignado', dot: BRAND_COLORS.obsidian, color: BRAND_COLORS.inkPrimary },
      title: 'Ticket asignado',
      subject: `[ITZ Mesa de Ayuda TI] Ticket asignado — ${folio}`,
      lead: 'Tu solicitud ya cuenta con un técnico asignado del equipo de TI.',
      dateLabel: 'Asignación',
      dateValue: formatMxDateTime(ticket.fecha_asignado || ticket.fecha_programada_atencion || ticket.updated_at),
      ctaLabel: 'Ver detalle',
    },
    ticket_aceptado: {
      step: 1,
      statusLine: { label: 'Recibido · Técnico asignado', dot: BRAND_COLORS.obsidian, color: BRAND_COLORS.inkPrimary },
      title: 'Ticket aceptado y asignado',
      subject: `[ITZ Mesa de Ayuda TI] Ticket ${folio} aceptado y asignado`,
      lead: 'Tu solicitud fue aceptada y asignada para su atención técnica.',
      dateLabel: 'Fecha',
      dateValue: formatMxDateTime(ticket.fecha_programada_atencion || ticket.fecha_asignado || ticket.fecha_abierto),
      ctaLabel: 'Ver detalle',
    },
    ticket_en_proceso: {
      step: 2,
      statusLine: { label: 'En proceso', dot: '#1D4ED8', color: '#1E40AF' },
      title: 'Ticket en proceso',
      subject: `[ITZ Mesa de Ayuda TI] Ticket en proceso — ${folio}`,
      lead: 'El técnico asignado ya inició la atención de tu solicitud.',
      dateLabel: 'Inicio de atención',
      dateValue: formatMxDateTime(ticket.fecha_inicio_atencion || ticket.updated_at),
      ctaLabel: 'Ver avance',
    },
    ticket_finalizado: {
      step: 3,
      statusLine: { label: 'Finalizado', dot: '#0F766E', color: '#0F766E' },
      title: 'Ticket finalizado',
      subject: hasPdf
        ? `[ITZ Mesa de Ayuda TI] Ticket finalizado — ${folio} (R4PTI1)`
        : `[ITZ Mesa de Ayuda TI] Ticket finalizado — ${folio}`,
      lead: hasPdf
        ? 'Tu ticket fue finalizado. Adjuntamos el reporte oficial de atención (R4PTI1) en PDF.'
        : 'Tu ticket fue finalizado. Puedes consultar y descargar el reporte en Mesa de Ayuda TI.',
      dateLabel: 'Cierre',
      dateValue: formatMxDateTime(ticket.fecha_calificacion || ticket.fecha_resolucion || ticket.updated_at),
      ctaLabel: calificacionTexto ? 'Consultar reporte' : 'Ver reporte y calificar',
    },
  };

  const spec = eventSpecs[event] || eventSpecs.ticket_recibido;
  const rows = [
    { label: 'Motivo', value: motive, bold: true },
    ticket.prioridad
      ? { label: 'Prioridad', value: ticket.prioridad, html: buildPriorityTextHtml(ticket.prioridad) }
      : null,
    tecnico ? { label: 'Técnico', value: tecnico, bold: true } : null,
    spec.dateValue ? { label: spec.dateLabel, value: spec.dateValue } : null,
    event === 'ticket_finalizado' && calificacionTexto
      ? { label: 'Calificación', value: calificacionTexto, bold: true }
      : null,
    event === 'ticket_finalizado' && comentarios
      ? { label: 'Comentarios', value: comentarios }
      : null,
  ];

  const closureHtml = event === 'ticket_finalizado'
    ? [
        diagnostico ? renderPlainSection('Diagnóstico', diagnostico) : '',
        solucion ? renderPlainSection('Solución aplicada', solucion) : '',
        hasPdf
          ? `<p style="margin:0 0 4px 0;padding-top:12px;border-top:1px solid ${BRAND_COLORS.borderRow};font-family:${FONT_STACK};font-size:12px;line-height:18px;color:${BRAND_COLORS.inkSecondary};"><strong style="color:${BRAND_COLORS.inkPrimary};">Documento adjunto:</strong> ${escapeHtml(pdfFileName || `Reporte-${folio}.pdf`)} &middot; Formato SGI R4PTI1</p>`
          : '',
      ].join('')
    : (descripcion ? renderPlainSection('Descripción', descripcion) : '');

  const portalUrl = resolvePortalUrl();
  const bodyHtml = [
    renderStatusStepper(spec.step),
    renderDetailRows(rows),
    closureHtml,
    portalUrl ? renderPrimaryButton(spec.ctaLabel, portalUrl) : '',
  ].join('');

  const { htmlContent, inlineAttachments } = renderEmailShell({
    preheader: `${spec.title} · ${folio} · ${motive}`,
    eyebrow: 'Mesa de Ayuda TI',
    headerRightValue: folio,
    statusLine: spec.statusLine,
    title: spec.title,
    greetingName: name,
    leadMessage: spec.lead,
    bodyHtml,
  });

  const textLines = [
    `ITZ Oil & Gas — Mesa de Ayuda TI`,
    `${spec.title} (${folio})`,
    ``,
    `Hola ${name},`,
    spec.lead,
    ``,
    `- Motivo: ${motive}`,
    tecnico ? `- Técnico: ${tecnico}` : null,
    spec.dateValue ? `- ${spec.dateLabel}: ${spec.dateValue}` : null,
    event === 'ticket_finalizado' && diagnostico ? `- Diagnóstico: ${diagnostico}` : null,
    event === 'ticket_finalizado' && solucion ? `- Solución: ${solucion}` : null,
    event === 'ticket_finalizado' && calificacionTexto ? `- Calificación: ${calificacionTexto}` : null,
    event !== 'ticket_finalizado' && descripcion ? `- Descripción: ${descripcion}` : null,
    portalUrl ? `\nMesa de Ayuda TI: ${portalUrl}` : null,
  ].filter((line) => line !== null);

  return {
    subject: spec.subject,
    htmlContent,
    textContent: textLines.join('\n'),
    inlineAttachments,
  };
}

function buildTestNotificationEmail({ name = 'Usuario de prueba' } = {}) {
  const cleanName = String(name || 'Usuario de prueba').trim();
  const timestamp = formatMxDateTime(new Date());
  const bodyHtml = `<div style="margin-top:20px;">${renderDetailRows([
    { label: 'Servicio', value: 'Mesa de Ayuda TI · Sistema QR', bold: true },
    { label: 'Estado', value: 'Envío de correo operativo' },
    { label: 'Fecha', value: timestamp },
  ])}</div>`;

  const { htmlContent, inlineAttachments } = renderEmailShell({
    preheader: 'Verificación de correo corporativo — ITZ Mesa de Ayuda TI',
    eyebrow: 'Mesa de Ayuda TI',
    headerRightValue: 'M365 · OK',
    statusLine: { label: 'Verificación de canal', dot: '#0F766E', color: '#0F766E' },
    title: 'Prueba de correo exitosa',
    greetingName: cleanName,
    leadMessage: 'Este correo confirma que las notificaciones de Mesa de Ayuda TI de ITZ Oil & Gas están activas.',
    bodyHtml,
  });

  return {
    subject: '[ITZ Mesa de Ayuda TI] Correo de prueba — Verificación de servicio',
    htmlContent,
    textContent: `Hola ${cleanName}, este es un correo de prueba enviado desde ITZ Oil & Gas — Mesa de Ayuda TI (${timestamp}).`,
    inlineAttachments,
  };
}

function buildScheduledMaintenanceEmail({
  recipientName = 'Usuario',
  hostname = 'Equipo sin hostname',
  marcaModelo = 'No especificado',
  serial = 'N/A',
  fecha = 'Por definir',
  hora = 'Por definir',
  tecnico = 'Equipo de TI',
  notas = 'Mantenimiento preventivo programado.',
  confirmUrl = '',
  rescheduleUrl = '',
  isReschedule = false,
} = {}) {
  const title = isReschedule ? 'Mantenimiento preventivo reprogramado' : 'Mantenimiento preventivo agendado';
  const subject = isReschedule
    ? `[ITZ TI] Reprogramación de mantenimiento preventivo — ${hostname} (${fecha} ${hora})`
    : `[ITZ TI] Mantenimiento preventivo agendado — ${hostname} (${fecha} ${hora})`;

  const detailHtml = `<div style="margin-top:20px;">${renderDetailRows([
    { label: 'Equipo', value: hostname, bold: true, mono: true },
    { label: 'Marca / Modelo', value: marcaModelo },
    { label: 'No. de serie', value: serial, mono: true },
    { label: 'Fecha', value: fecha, bold: true },
    { label: 'Hora', value: hora, bold: true },
    { label: 'Técnico', value: tecnico },
  ])}</div>`;

  const actionsHtml = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 12px 0;">
    <tr>
      <td align="center" bgcolor="${BRAND_COLORS.obsidian}" style="background-color:${BRAND_COLORS.obsidian};border-radius:4px;">
        <a href="${escapeHtml(confirmUrl)}" target="_blank" style="display:inline-block;padding:11px 18px;font-family:${FONT_STACK};font-size:13px;line-height:16px;font-weight:600;color:${BRAND_COLORS.gold};text-decoration:none;">
          Confirmar cita
        </a>
      </td>
      <td width="10">&nbsp;</td>
      <td align="center" bgcolor="${BRAND_COLORS.card}" style="background-color:${BRAND_COLORS.card};border-radius:4px;border:1px solid ${BRAND_COLORS.border};">
        <a href="${escapeHtml(rescheduleUrl)}" target="_blank" style="display:inline-block;padding:10px 16px;font-family:${FONT_STACK};font-size:13px;line-height:16px;font-weight:600;color:${BRAND_COLORS.inkPrimary};text-decoration:none;">
          Solicitar cambio de horario
        </a>
      </td>
    </tr>
  </table>
  <p style="margin:12px 0 0 0;font-family:${FONT_STACK};font-size:11px;line-height:17px;color:${BRAND_COLORS.inkMuted};word-break:break-all;">
    Si los botones no se muestran correctamente, copia el enlace en tu navegador:<br />
    Confirmar: ${escapeHtml(confirmUrl)}<br />
    Cambiar horario: ${escapeHtml(rescheduleUrl)}
  </p>`;

  const bodyHtml = [
    detailHtml,
    notas ? renderPlainSection('Observaciones', notas) : '',
    actionsHtml,
  ].join('');

  const { htmlContent, inlineAttachments } = renderEmailShell({
    preheader: `${title} · ${hostname} · ${fecha} ${hora}`,
    eyebrow: 'Mantenimiento TI',
    headerRightValue: hostname,
    statusLine: {
      label: isReschedule ? 'Cita reprogramada' : 'Cita programada',
      dot: BRAND_COLORS.gold,
      color: BRAND_COLORS.goldInk,
    },
    title,
    greetingName: recipientName,
    leadMessage: `Se ha ${isReschedule ? 'reprogramado' : 'agendado'} un mantenimiento preventivo para tu equipo asignado. Confirma tu disponibilidad o solicita cambio de horario:`,
    bodyHtml,
  });

  const textContent = [
    `Hola ${recipientName},`,
    `Se ha ${isReschedule ? 'reprogramado' : 'agendado'} un mantenimiento preventivo para tu equipo:`,
    `- Equipo: ${hostname} (${marcaModelo}, Serie: ${serial})`,
    `- Fecha: ${fecha} a las ${hora}`,
    `- Técnico asignado: ${tecnico}`,
    `- Notas: ${notas}`,
    ``,
    `Confirmar cita: ${confirmUrl}`,
    `Solicitar cambio de horario: ${rescheduleUrl}`,
  ].join('\n');

  return { subject, htmlContent, textContent, inlineAttachments };
}

module.exports = {
  BRAND_COLORS,
  escapeHtml,
  formatMxDateTime,
  buildTicketNotificationEmail,
  buildTestNotificationEmail,
  buildScheduledMaintenanceEmail,
};
