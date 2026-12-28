import { jsPDF } from 'jspdf';
import { LOGO_ITZ_BASE64 } from './logoBase64';
import { openPdfInBrowser } from './pdfPreview';
import { computeProgramaSummary, formatPlanCellDisplay, TAREAS_R1PTI1 } from './programaAnualCalendar';
import { toApiUrl } from './apiBaseUrl';
import { getAuthToken } from './authStorage';

function archiveGeneratedPdf(doc, filename, archiveMeta) {
  if (!archiveMeta?.category) return;
  const token = getAuthToken();
  if (!token) return;
  try {
    const dataUri = doc.output('datauristring');
    const pdfBase64 = typeof dataUri === 'string' && dataUri.includes(',') ? dataUri.split(',')[1] : '';
    if (!pdfBase64) return;
    fetch(toApiUrl('/api/sharepoint/archive-pdf'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        category: archiveMeta.category,
        date: archiveMeta.date || new Date().toISOString(),
        filename,
        pdfBase64,
        metadata: archiveMeta.metadata || {}
      })
    }).catch(() => {});
  } catch {
    // El archivado en SharePoint nunca debe bloquear la apertura local del PDF.
  }
}

// Paleta unificada extraída del sistema de diseño FigCraft (SGI ITZ)
const C = {
  ink: [15, 23, 42],        // #0f172a
  inkSub: [51, 65, 85],     // #334155
  muted: [100, 116, 139],   // #64748b
  border: [148, 163, 184],  // #94a3b8
  borderDark: [15, 23, 42], // #0f172a
  gold: [245, 175, 0],      // #f5af00
  secBg: [233, 238, 243],   // #e9eef3
  headBg: [241, 245, 249],  // #f1f5f9
  softBg: [248, 250, 252],  // #f8fafc
  white: [255, 255, 255],
  okBg: [236, 253, 245],    // #ecfdf5
  okTxt: [4, 120, 87],      // #047857
  warnBg: [255, 251, 235],  // #fffbeb
  warnTxt: [180, 83, 9],    // #b45309
  badBg: [254, 242, 242],   // #fef2f2
  badTxt: [185, 28, 28],    // #b91c1c
};

const shown = value => (value == null || String(value).trim() === '' ? 'No registrado' : String(value));

function formatDate(value) {
  if (!value) return 'No registrada';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-');
    return `${day}/${month}/${year}`;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString('es-MX');
}

function getDateParts(value) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    const [y, m, d] = value.split('T')[0].split('-');
    const meses = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
    return { dia: d.padStart(2, '0'), mes: meses[Number(m) - 1] || m, anio: y };
  }
  const date = value ? new Date(value) : new Date();
  const valid = Number.isNaN(date.getTime()) ? new Date() : date;
  const meses = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
  return {
    dia: String(valid.getDate()).padStart(2, '0'),
    mes: meses[valid.getMonth()],
    anio: String(valid.getFullYear())
  };
}

function getStatusColors(status) {
  const s = String(status || '').trim().toLowerCase();
  if (['ok', 'bueno', 'optimo', 'óptimo', 'funcional', 'operativo'].includes(s)) {
    return { bg: C.okBg, txt: C.okTxt };
  }
  if (['regular', 'observacion', 'observación', 'alerta'].includes(s)) {
    return { bg: C.warnBg, txt: C.warnTxt };
  }
  if (['malo', 'dañado', 'danado', 'falla', 'critico', 'crítico'].includes(s)) {
    return { bg: C.badBg, txt: C.badTxt };
  }
  return { bg: C.headBg, txt: C.inkSub };
}

/**
 * Motor de maquetación SGI con estética FigCraft unificada y paginación dinámica.
 */
function createLayout(orientation, code, title) {
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const margin = 12;
  const contentWidth = width - margin * 2;
  const isLandscape = orientation === 'l';
  let y = 0;

  const col1W = isLandscape ? 50 : 45;
  const colMetaX = isLandscape ? width - margin - 62 : width - margin - 52;
  const colMetaValX = isLandscape ? width - margin - 30 : width - margin - 26;

  function header() {
    doc.setDrawColor(...C.borderDark);
    doc.setTextColor(...C.ink);
    doc.setLineWidth(0.35);
    doc.rect(margin, margin, contentWidth, 22);

    doc.line(margin + col1W, margin, margin + col1W, margin + 22);
    doc.line(colMetaX, margin, colMetaX, margin + 22);
    doc.line(colMetaValX, margin, colMetaValX, margin + 22);

    try {
      doc.addImage(LOGO_ITZ_BASE64, 'JPEG', margin + 2.5, margin + 2.5, col1W - 5, 17);
    } catch {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.text('ITZ', margin + 8, margin + 12);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.text('OIL & GAS', margin + 8, margin + 17);
    }

    const centerCol2 = (margin + col1W + colMetaX) / 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('CÓDIGO', centerCol2, margin + 9, { align: 'center' });
    doc.setFontSize(10);
    doc.text(code, centerCol2, margin + 16, { align: 'center' });

    doc.line(colMetaX, margin + 7.3, width - margin, margin + 7.3);
    doc.line(colMetaX, margin + 14.6, width - margin, margin + 14.6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...C.inkSub);
    doc.text('Sistema:', colMetaX + 2, margin + 5);
    doc.text('Versión:', colMetaX + 2, margin + 12.2);
    doc.text('Página:', colMetaX + 2, margin + 19.4);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...C.ink);
    doc.text('SGI', colMetaValX + 3, margin + 5);
    doc.text('02', colMetaValX + 3, margin + 12.2);

    // Franja amarilla oficial (#f5af00)
    doc.setFillColor(...C.gold);
    doc.rect(margin, margin + 22, contentWidth, 7, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...C.ink);
    doc.text(title, width / 2, margin + 26.8, { align: 'center', maxWidth: contentWidth - 4 });

    y = margin + 32;
  }

  function nextPage() {
    doc.addPage();
    header();
  }

  function ensure(space) {
    if (y + space > height - margin) {
      nextPage();
      return true;
    }
    return false;
  }

  function textLines(value, maxWidth, size = 8, style = 'normal') {
    doc.setFont('helvetica', style);
    doc.setFontSize(size);
    return doc.splitTextToSize(String(value ?? '').replace(/\r\n?/g, '\n'), maxWidth);
  }

  function section(titleText) {
    ensure(12);
    doc.setFillColor(...C.secBg);
    doc.setDrawColor(...C.borderDark);
    doc.setLineWidth(0.3);
    doc.rect(margin, y, contentWidth, 5.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...C.ink);
    doc.text(titleText.toUpperCase(), margin + contentWidth / 2, y + 3.8, { align: 'center' });
    y += 5.5;
  }

  function block(text, options = {}) {
    const { size = 8, lineHeight = 4, minHeight = 7, label = null } = options;
    const prefix = label ? `${label}: ` : '';
    const lines = textLines(`${prefix}${text || 'No registrado'}`, contentWidth - 5, size);
    let i = 0;
    while (i < lines.length) {
      ensure(Math.max(minHeight, lineHeight + 3));
      const count = Math.max(1, Math.min(lines.length - i, Math.floor((height - margin - y - 3) / lineHeight)));
      const boxHeight = Math.max(minHeight, count * lineHeight + 3);
      doc.setDrawColor(...C.borderDark);
      doc.setFillColor(...C.white);
      doc.rect(margin, y, contentWidth, boxHeight, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(size);
      doc.setTextColor(...C.ink);
      doc.text(lines.slice(i, i + count), margin + 2.5, y + 4.2, { lineHeightFactor: lineHeight / (size * 0.352778) });
      y += boxHeight;
      i += count;
      if (i < lines.length) nextPage();
    }
  }

  function finish(filename, archiveMeta) {
    const total = doc.getNumberOfPages();
    for (let page = 1; page <= total; page++) {
      doc.setPage(page);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...C.ink);
      doc.text(`${page} de ${total}`, colMetaValX + 3, margin + 19.4);
    }
    openPdfInBrowser(doc, filename);
    archiveGeneratedPdf(doc, filename, archiveMeta);
  }

  header();
  return {
    doc, margin, width, height, contentWidth,
    get y() { return y; },
    set y(v) { y = v; },
    nextPage, ensure, textLines, section, block, finish
  };
}

/**
 * Genera el PDF del Reporte de Mantenimiento de Equipo de Cómputo (Formato SGI R2PTI1)
 */
export function generarReportePDF(mantenimiento, equipo) {
  const l = createLayout('p', 'R2PTI1', 'REPORTE DE MANTENIMIENTO DE EQUIPO DE CÓMPUTO');
  const { doc, margin, contentWidth } = l;
  const checklist = mantenimiento.checklist_estado && typeof mantenimiento.checklist_estado === 'object' ? mantenimiento.checklist_estado : {};

  // --- FECHA (Día | Mes | Año) ---
  const { dia, mes, anio } = getDateParts(mantenimiento.fecha_realizado);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...C.ink);
  doc.text('Fecha:', margin + contentWidth - 71, l.y + 4.3);

  const fX = margin + contentWidth - 58;
  doc.setDrawColor(...C.borderDark);
  doc.rect(fX, l.y, 58, 6.8);
  doc.line(fX + 16, l.y, fX + 16, l.y + 6.8);
  doc.line(fX + 40, l.y, fX + 40, l.y + 6.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  doc.setTextColor(...C.muted);
  doc.text('Día', fX + 8, l.y + 2.3, { align: 'center' });
  doc.text('Mes', fX + 28, l.y + 2.3, { align: 'center' });
  doc.text('Año', fX + 49, l.y + 2.3, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...C.ink);
  doc.text(dia, fX + 8, l.y + 5.7, { align: 'center' });
  doc.text(mes, fX + 28, l.y + 5.7, { align: 'center' });
  doc.text(anio, fX + 49, l.y + 5.7, { align: 'center' });
  l.y += 9;

  // --- DATOS DEL EMPLEADO RESPONSABLE DEL EQUIPO ---
  l.section('Datos del empleado responsable del equipo');
  doc.setDrawColor(...C.borderDark);
  doc.rect(margin, l.y, contentWidth, 11);
  doc.setFillColor(...C.softBg);
  doc.rect(margin, l.y, 44, 11, 'FD');
  doc.line(margin, l.y + 5.5, margin + contentWidth, l.y + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...C.ink);
  doc.text('Nombre del empleado:', margin + 2, l.y + 3.8);
  doc.text('Área:', margin + 2, l.y + 9.3);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...C.inkSub);
  doc.text(shown(mantenimiento.empleado_responsable || equipo.personal_asignado), margin + 46, l.y + 3.8, { maxWidth: contentWidth - 48 });
  doc.text(shown(mantenimiento.area_responsable || equipo.area), margin + 46, l.y + 9.3, { maxWidth: contentWidth - 48 });
  l.y += 13;

  // --- DATOS DEL EQUIPO ---
  l.section('Datos del equipo');
  const half = contentWidth / 2;
  doc.rect(margin, l.y, contentWidth, 11);
  doc.line(margin, l.y + 5.5, margin + contentWidth, l.y + 5.5);
  doc.line(margin + half, l.y, margin + half, l.y + 11);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...C.ink);
  doc.text('Marca:', margin + 2, l.y + 3.8);
  doc.text('Serie:', margin + 2, l.y + 9.3);
  doc.text('Modelo:', margin + half + 2, l.y + 3.8);
  doc.text('Sistema Operativo:', margin + half + 2, l.y + 9.3);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...C.inkSub);
  doc.text(shown(equipo.marca), margin + 16, l.y + 3.8, { maxWidth: half - 18 });
  doc.text(shown(equipo.serial), margin + 16, l.y + 9.3, { maxWidth: half - 18 });
  doc.text(shown(equipo.modelo), margin + half + 17, l.y + 3.8, { maxWidth: half - 19 });
  doc.text(shown(equipo.so), margin + half + 32, l.y + 9.3, { maxWidth: half - 34 });
  l.y += 11;

  // --- TABLA DE COMPONENTES (5 COLUMNAS SIN ENCIMAMIENTO + BADGES DE ESTADO) ---
  // Anchos: Descripción(28) + Marca(24) + Modelo(56) + Estado(26) + Observaciones(52) = 186mm
  const colW = [28, 24, 56, 26, 52];
  const headers = ['Descripción', 'Marca', 'Modelo', 'Estado', 'Observaciones'];

  const drawCompHeader = () => {
    doc.setFillColor(...C.headBg);
    doc.setDrawColor(...C.borderDark);
    doc.rect(margin, l.y, contentWidth, 5.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...C.ink);
    let cx = margin;
    headers.forEach((h, idx) => {
      doc.text(h, cx + 2, l.y + 3.8);
      if (idx < headers.length - 1) {
        cx += colW[idx];
        doc.line(cx, l.y, cx, l.y + 5.5);
      }
    });
    l.y += 5.5;
  };
  drawCompHeader();

  const componentes = [
    { desc: 'Procesador', marca: shown(equipo.marca), modelo: shown(equipo.cpu), estado: shown(checklist.procesador || 'Sin evaluar'), obs: shown(mantenimiento.obs_procesador || 'Sin fallas') },
    { desc: 'Memoria RAM', marca: 'N/A', modelo: shown(equipo.ram_capacidad), estado: shown(checklist.ram || 'Sin evaluar'), obs: shown(mantenimiento.obs_ram || 'Operativo') },
    { desc: 'Storage', marca: 'N/A', modelo: shown(equipo.disco_capacidad), estado: shown(checklist.storage || 'Sin evaluar'), obs: shown(mantenimiento.obs_storage || 'Salud OK') },
    { desc: 'Cargador', marca: shown(equipo.marca), modelo: 'Original', estado: shown(checklist.cargador || 'Sin evaluar'), obs: shown(mantenimiento.obs_cargador || 'Funcional') }
  ];

  componentes.forEach(c => {
    const vals = [c.desc, c.marca, c.modelo, c.estado, c.obs];
    const wrapped = vals.map((v, idx) => l.textLines(v, colW[idx] - 3.5, 7.2));
    const maxLines = Math.max(...wrapped.map(w => w.length), 1);
    const rowH = Math.max(6, maxLines * 3.4 + 2.4);

    if (l.ensure(rowH)) drawCompHeader();

    doc.setDrawColor(...C.borderDark);
    doc.setFillColor(...C.white);
    doc.rect(margin, l.y, contentWidth, rowH, 'FD');

    let cx = margin;
    wrapped.forEach((lines, idx) => {
      if (idx === 3) {
        // Píldora/badge de estado estilo FigCraft
        const badge = getStatusColors(c.estado);
        doc.setFillColor(...badge.bg);
        doc.roundedRect(cx + 1.5, l.y + 1.1, colW[idx] - 3, rowH - 2.2, 1.2, 1.2, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(...badge.txt);
        doc.text(lines, cx + colW[idx] / 2, l.y + 3.9, { align: 'center' });
      } else {
        doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(...(idx === 0 ? C.ink : C.inkSub));
        doc.text(lines, cx + 1.8, l.y + 3.8);
      }

      if (idx < wrapped.length - 1) {
        cx += colW[idx];
        doc.setDrawColor(...C.borderDark);
        doc.line(cx, l.y, cx, l.y + rowH);
      }
    });

    l.y += rowH;
  });

  l.y += 2;

  // --- OBSERVACIONES DEL EQUIPO ---
  l.section('Observaciones del equipo');
  l.block(shown(mantenimiento.observaciones_equipo || 'Sin observaciones adicionales.'), { size: 7.8, lineHeight: 3.8, minHeight: 9 });
  l.y += 2;

  // --- REPORTE DE MANTENIMIENTO ---
  l.section('Reporte de mantenimiento');
  l.ensure(7);
  doc.setDrawColor(...C.borderDark);
  doc.rect(margin, l.y, contentWidth, 6);
  doc.setFillColor(...C.softBg);
  doc.rect(margin, l.y, 40, 6, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...C.ink);
  doc.text('Tipo de mantenimiento:', margin + 2, l.y + 4);
  doc.setFont('helvetica', 'bold');
  doc.text(shown(mantenimiento.tipo_mantenimiento || 'PREVENTIVO').toUpperCase(), margin + 42, l.y + 4);
  l.y += 6;

  l.block(shown(mantenimiento.trabajo_realizado || 'Mantenimiento físico y lógico ejecutado.'), { size: 7.5, lineHeight: 3.8, minHeight: 10, label: 'Trabajo realizado' });
  l.block(shown(mantenimiento.material_utilizado || 'Ninguno'), { size: 7.5, lineHeight: 3.8, minHeight: 8, label: 'Material utilizado' });
  l.y += 2;

  // --- DATOS DEL TÉCNICO DE MANTENIMIENTO ---
  l.section('Datos del técnico de mantenimiento');
  l.ensure(7);
  doc.setDrawColor(...C.borderDark);
  doc.rect(margin, l.y, contentWidth, 6.5);
  doc.line(margin + 58, l.y, margin + 58, l.y + 6.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...C.ink);
  doc.text('No. de empleado:', margin + 2, l.y + 4.3);
  doc.text('Nombre:', margin + 60, l.y + 4.3);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...C.inkSub);
  doc.text(shown(mantenimiento.tecnico_no_empleado || 'TI-01'), margin + 30, l.y + 4.3);
  doc.text(shown(mantenimiento.tecnico_nombre || 'Técnico de Soporte'), margin + 74, l.y + 4.3, { maxWidth: contentWidth - 76 });
  l.y += 8.5;

  // --- ESTADO FÍSICO DEL EQUIPO (si existe) ---
  const fisico = ['Teclado', 'Pantalla', 'Carcasa', 'Puertos', 'Batería'];
  if (fisico.some(key => checklist[key]) || checklist.observaciones_fisicas) {
    l.ensure(42);
    l.section('Estado físico del equipo');
    fisico.forEach(key => {
      l.ensure(6.5);
      const val = shown(checklist[key]);
      const badge = getStatusColors(val);
      doc.setDrawColor(...C.borderDark);
      doc.rect(margin, l.y, contentWidth, 6);
      doc.line(margin + 50, l.y, margin + 50, l.y + 6);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...C.ink);
      doc.text(key, margin + 2, l.y + 4);

      doc.setFillColor(...badge.bg);
      doc.roundedRect(margin + 52, l.y + 1, 32, 4, 1, 1, 'F');
      doc.setFontSize(7);
      doc.setTextColor(...badge.txt);
      doc.text(val, margin + 68, l.y + 3.9, { align: 'center' });
      l.y += 6;
    });
    if (checklist.observaciones_fisicas) {
      l.block(checklist.observaciones_fisicas, { size: 7.5, lineHeight: 3.8, minHeight: 8, label: 'Observaciones del estado físico' });
    }
  }

  // --- EVIDENCIA FOTOGRÁFICA (cuadrícula limpia de 2 columnas estilo FigCraft) ---
  let imagenes = mantenimiento.imagenes_evidencia || [];
  if (typeof imagenes === 'string') {
    try { imagenes = JSON.parse(imagenes); } catch { imagenes = []; }
  }
  if (Array.isArray(imagenes) && imagenes.length) {
    l.nextPage();
    l.section('Evidencia fotográfica de mantenimiento');
    l.y += 3;
    const cardW = (contentWidth - 6) / 2;
    const cardH = 60;

    for (let i = 0; i < imagenes.length; i += 2) {
      l.ensure(cardH + 4);
      for (let col = 0; col < 2 && i + col < imagenes.length; col++) {
        const xCard = margin + col * (cardW + 6);
        doc.setFillColor(...C.softBg);
        doc.setDrawColor(...C.border);
        doc.rect(xCard, l.y, cardW, cardH, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(...C.muted);
        doc.text(`Evidencia ${i + col + 1}`, xCard + 3, l.y + 4.5);

        try {
          const props = doc.getImageProperties(imagenes[i + col]);
          const maxW = cardW - 6;
          const maxH = cardH - 9;
          const scale = Math.min(maxW / props.width, maxH / props.height);
          const wImg = props.width * scale;
          const hImg = props.height * scale;
          doc.addImage(imagenes[i + col], props.fileType, xCard + (cardW - wImg) / 2, l.y + 6.5 + (maxH - hImg) / 2, wImg, hImg);
        } catch (error) {
          doc.setFont('helvetica', 'normal');
          doc.text('No fue posible mostrar esta imagen.', xCard + 4, l.y + 15);
          console.error(error);
        }
      }
      l.y += cardH + 4;
    }
  } else {
    l.y += 2;
  }

  // --- FIRMAS DE CONFORMIDAD (2 Bloques Oficiales R2PTI1) ---
  l.ensure(40);
  l.section('Firmas de conformidad');
  const firmaH = 30;
  const colAreaW = contentWidth * 0.62;
  const colTiW = contentWidth - colAreaW;
  const subColW = colAreaW / 2;

  doc.setDrawColor(...C.borderDark);
  doc.rect(margin, l.y, contentWidth, firmaH);
  doc.setFillColor(...C.headBg);
  doc.rect(margin, l.y, contentWidth, 5.5, 'FD');
  doc.line(margin + colAreaW, l.y, margin + colAreaW, l.y + firmaH);
  doc.line(margin + subColW, l.y + 5.5, margin + subColW, l.y + firmaH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...C.ink);
  doc.text('Por el área donde se encuentra el equipo', margin + colAreaW / 2, l.y + 3.8, { align: 'center' });
  doc.text('Por el área de TI', margin + colAreaW + colTiW / 2, l.y + 3.8, { align: 'center' });

  const firmaUsuario = mantenimiento.firma_responsable || mantenimiento.firma_usuario || mantenimiento.firma_cliente;
  if (firmaUsuario) {
    try {
      doc.addImage(firmaUsuario, 'PNG', margin + subColW + (subColW - 44) / 2, l.y + 6.5, 44, 13.5);
    } catch (error) {
      console.error('No se pudo incluir la firma del usuario:', error);
    }
  }
  if (mantenimiento.firma_tecnico) {
    try {
      doc.addImage(mantenimiento.firma_tecnico, 'PNG', margin + colAreaW + (colTiW - 48) / 2, l.y + 6.5, 48, 13.5);
    } catch (error) {
      console.error('No se pudo incluir la firma del técnico:', error);
    }
  }

  doc.setDrawColor(...C.border);
  doc.line(margin + 6, l.y + 21.5, margin + subColW - 6, l.y + 21.5);
  doc.line(margin + subColW + 6, l.y + 21.5, margin + colAreaW - 6, l.y + 21.5);
  doc.line(margin + colAreaW + 6, l.y + 21.5, margin + contentWidth - 6, l.y + 21.5);
  doc.setDrawColor(...C.borderDark);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...C.ink);
  doc.text('Responsable del área', margin + subColW / 2, l.y + 25.5, { align: 'center' });

  doc.text(shown(mantenimiento.empleado_responsable || equipo.personal_asignado), margin + subColW + subColW / 2, l.y + 25, { align: 'center', maxWidth: subColW - 4 });
  doc.setTextColor(...C.muted);
  doc.text('Firma del usuario / conformidad', margin + subColW + subColW / 2, l.y + 28.3, { align: 'center' });

  doc.setTextColor(...C.ink);
  doc.text(shown(mantenimiento.tecnico_nombre || 'Técnico de TI'), margin + colAreaW + colTiW / 2, l.y + 25, { align: 'center', maxWidth: colTiW - 4 });
  doc.setTextColor(...C.muted);
  doc.text('Firma del técnico de TI', margin + colAreaW + colTiW / 2, l.y + 28.3, { align: 'center' });
  l.y += firmaH + 3;

  const name = String(equipo.hostname || equipo.serial || 'equipo').replace(/[\\/:*?"<>|]/g, '_');
  l.finish(`Reporte_Mantenimiento_${name}.pdf`, {
    category: '02_Reportes_Mantenimiento',
    date: mantenimiento.fecha_realizado || new Date(),
    metadata: { hostname: equipo.hostname || null, serial: equipo.serial || null, formato: 'R2PTI1' }
  });
}

/**
 * Genera el PDF de la Bitácora de Mantenimiento Consolidada (Formato SGI A1PTI1)
 */
export function generarBitacoraPDF(mantenimientos, tituloFiltro = 'BITÁCORA DE MANTENIMIENTO') {
  const l = createLayout('l', 'A1PTI1', tituloFiltro.toUpperCase());
  const { doc, margin, contentWidth, height } = l;

  // --- TABLA DE METADATOS OFICIAL (Fecha | Turno | Realizó) ---
  const tecnicos = [...new Set(mantenimientos.map(m => m.tecnico_nombre).filter(Boolean))];
  const realizoTxt = tecnicos.length === 1 ? tecnicos[0] : tecnicos.length > 1 ? 'Personal de TI (Varios)' : 'Área de TI';

  doc.setDrawColor(...C.borderDark);
  doc.rect(margin, l.y, contentWidth, 12);
  doc.line(margin, l.y + 6, margin + contentWidth, l.y + 6);
  doc.line(margin + contentWidth * 0.55, l.y, margin + contentWidth * 0.55, l.y + 6);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...C.ink);
  doc.text('Fecha:', margin + 2, l.y + 4.2);
  doc.text('Turno:', margin + contentWidth * 0.55 + 2, l.y + 4.2);
  doc.text('Realizó:', margin + 2, l.y + 10.2);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...C.inkSub);
  doc.text(new Date().toLocaleDateString('es-MX'), margin + 15, l.y + 4.2);
  doc.text('Matutino / General', margin + contentWidth * 0.55 + 15, l.y + 4.2);
  doc.text(`${realizoTxt}  (Total de registros: ${mantenimientos.length})`, margin + 17, l.y + 10.2);
  l.y += 14;

  // --- TABLA PRINCIPAL (PREVENTIVO | CORRECTIVO) ---
  const half = contentWidth / 2;
  function columns() {
    l.ensure(12);
    doc.setFillColor(...C.secBg);
    doc.setDrawColor(...C.borderDark);
    doc.rect(margin, l.y, contentWidth, 6.5, 'FD');
    doc.line(margin + half, l.y, margin + half, l.y + 6.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...C.ink);
    doc.text('MANTENIMIENTO REALIZADO (PREVENTIVO)', margin + half / 2, l.y + 4.3, { align: 'center' });
    doc.text('MANTENIMIENTO REALIZADO (CORRECTIVO)', margin + half * 1.5, l.y + 4.3, { align: 'center' });
    l.y += 6.5;
  }

  const groups = ['preventivo', 'correctivo'].map(tipo =>
    mantenimientos.filter(m => String(m.tipo_mantenimiento || '').toLowerCase() === tipo)
  );
  columns();

  for (let i = 0; i < Math.max(groups[0].length, groups[1].length, 1); i++) {
    const content = groups.map(group => {
      const m = group[i];
      if (!m) return [];
      return l.textLines(
        `[${shown(m.hostname)}] ${shown(m.trabajo_realizado)}\nRealizó: ${shown(m.tecnico_nombre)} · Fecha: ${formatDate(m.fecha_realizado)}`,
        half - 5,
        7.5
      );
    });

    let offsets = [0, 0];
    do {
      if (l.y + 8 > height - margin) {
        l.nextPage();
        columns();
      }
      const available = Math.max(1, Math.floor((height - margin - l.y - 3) / 3.6));
      const count = Math.max(1, Math.min(available, Math.max(content[0].length - offsets[0], content[1].length - offsets[1])));
      const boxHeight = Math.max(8, count * 3.6 + 3);

      for (let col = 0; col < 2; col++) {
        doc.setDrawColor(...C.borderDark);
        doc.setFillColor(...C.white);
        doc.rect(margin + col * half, l.y, half, boxHeight, 'FD');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(...C.ink);
        const lines = content[col].slice(offsets[col], offsets[col] + count);
        if (lines.length) {
          doc.text(lines, margin + col * half + 2.5, l.y + 4, { lineHeightFactor: 3.6 / (7.5 * 0.352778) });
        }
        offsets[col] += lines.length;
      }
      l.y += boxHeight;
      if (offsets.some((n, col) => n < content[col].length)) {
        l.nextPage();
        columns();
      }
    } while (offsets.some((n, col) => n < content[col].length));
  }

  // --- PÁGINA 2+: MATERIAL UTILIZADO (Formato A1PTI1 Página 2) ---
  l.nextPage();
  l.section('Material utilizado');
  const materiales = mantenimientos.filter(m => m.material_utilizado && String(m.material_utilizado).trim() !== '');
  if (!materiales.length) {
    l.block('No se registraron consumos de material especial.', { size: 7.8, lineHeight: 3.8, minHeight: 12 });
  } else {
    materiales.forEach(m => {
      l.block(`${shown(m.hostname)} (${formatDate(m.fecha_realizado)}) — ${m.material_utilizado}`, {
        size: 7.5,
        lineHeight: 3.7,
        minHeight: 7.5
      });
    });
  }

  const otros = mantenimientos.filter(m => !['preventivo', 'correctivo'].includes(String(m.tipo_mantenimiento || '').toLowerCase()));
  if (otros.length) {
    l.y += 3;
    l.section('Otros registros');
    otros.forEach(m => l.block(`${shown(m.hostname)} | ${shown(m.tipo_mantenimiento)} | ${shown(m.trabajo_realizado)}`, { size: 7.5, lineHeight: 3.7 }));
  }

  l.finish(`Bitacora_Mantenimiento_${new Date().toLocaleDateString('es-MX').replace(/\//g, '-')}.pdf`, {
    category: '02_Reportes_Mantenimiento',
    date: new Date(),
    metadata: { formato: 'A1PTI1', total: mantenimientos.length }
  });
}

/**
 * Genera el PDF del Programa Anual de Mantenimiento TI (Formato SGI R1PTI1, Versión 02).
 * Dividido en 2 páginas: Semestre 1 (Ene–Jun) y Semestre 2 (Jul–Dic) para legibilidad.
 */
export function generarProgramaAnualPDF(programaData, anioParam) {
  const anio = Number(anioParam || programaData?.anio || new Date().getFullYear());
  const base = String(programaData?.base || 'PERU').trim().toUpperCase();
  const categorias = programaData?.categorias || [];
  const celdas = programaData?.celdas || [];
  const planPorCelda = programaData?.planPorCelda || {};
  const realPorCelda = programaData?.realPorCelda || {};
  const notas = programaData?.notas || '';

  const {
    grid,
    cellMap,
    weeklyStats,
    monthlyStats,
    annualPlan,
    annualReal,
    cumplimientoAnual
  } = computeProgramaSummary({ anio, categorias, celdas, planPorCelda, realPorCelda });

  const l = createLayout('l', 'R1PTI1', `PROGRAMA DE MANTENIMIENTO TI — BASE ${base} — AÑO ${anio}`);
  const { doc, margin, width, height, contentWidth } = l;

  const semesters = [
    { label: `SEMESTRE 1 (ENERO – JUNIO ${anio})`, months: grid.slice(0, 6) },
    { label: `SEMESTRE 2 (JULIO – DICIEMBRE ${anio})`, months: grid.slice(6, 12) }
  ];

  const fixedCols = [
    { label: 'Cód.', w: 14 },
    { label: 'Máquina / Equipos / Instalaciones', w: 54 },
    { label: 'Frec.', w: 18 },
    { label: 'P/R', w: 8 }
  ];
  const fixedW = fixedCols.reduce((sum, col) => sum + col.w, 0);
  const gridW = contentWidth - fixedW;

  semesters.forEach((semester, semIdx) => {
    if (semIdx > 0) l.nextPage();

    // Barra de semestre y resumen rápido
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...C.ink);
    doc.text(semester.label, margin, l.y + 3.5);
    doc.setTextColor(...C.inkSub);
    doc.text(
      `Cumplimiento Anual: ${cumplimientoAnual}% (Plan: ${annualPlan} | Real: ${annualReal})`,
      margin + contentWidth,
      l.y + 3.5,
      { align: 'right' }
    );
    l.y += 5.5;

    const weekCols = [];
    semester.months.forEach((m) => {
      m.semanas.forEach((w) => weekCols.push({ mes: m.mes, semana: w.semana }));
    });
    const weekW = gridW / Math.max(weekCols.length, 1);

    const drawTableHeader = () => {
      const h1 = 5.5;
      const h2 = 4.5;
      doc.setDrawColor(...C.borderDark);
      doc.setLineWidth(0.25);

      // Columnas fijas (altura combinada h1 + h2)
      let cx = margin;
      fixedCols.forEach((col) => {
        doc.setFillColor(...C.headBg);
        doc.rect(cx, l.y, col.w, h1 + h2, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(...C.ink);
        doc.text(col.label, cx + col.w / 2, l.y + (h1 + h2) / 2 + 1.1, { align: 'center', maxWidth: col.w - 2 });
        cx += col.w;
      });

      // Meses y semanas
      semester.months.forEach((m) => {
        const mW = m.semanas.length * weekW;
        doc.setFillColor(...C.secBg);
        doc.rect(cx, l.y, mW, h1, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(...C.ink);
        doc.text(m.nombre, cx + mW / 2, l.y + 3.8, { align: 'center' });

        m.semanas.forEach((w, idx) => {
          const wx = cx + idx * weekW;
          doc.setFillColor(...C.headBg);
          doc.rect(wx, l.y + h1, weekW, h2, 'FD');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.2);
          doc.setTextColor(...C.inkSub);
          doc.text(String(w.semana), wx + weekW / 2, l.y + h1 + 3.2, { align: 'center' });
        });
        cx += mW;
      });

      l.y += h1 + h2;
    };

    drawTableHeader();

    const rowH = 4.2;
    categorias.forEach((cat) => {
      if (l.y + rowH * 2 > height - margin - 26) {
        l.nextPage();
        drawTableHeader();
      }

      const code = cat.codigo_r1pti1 || `TI-${String(cat.id).padStart(2, '0')}`;
      const freq = cat.frecuencia || 'Semestral';

      // Celdas fijas combinadas (P + R)
      let cx = margin;
      doc.setDrawColor(...C.borderDark);
      doc.setFillColor(...C.white);
      doc.rect(cx, l.y, fixedCols[0].w, rowH * 2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(...C.ink);
      doc.text(code, cx + fixedCols[0].w / 2, l.y + rowH + 1, { align: 'center' });
      cx += fixedCols[0].w;

      doc.setFillColor(...C.white);
      doc.rect(cx, l.y, fixedCols[1].w, rowH * 2, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.text(String(cat.nombre || ''), cx + 1.5, l.y + rowH + 0.8, { maxWidth: fixedCols[1].w - 3 });
      cx += fixedCols[1].w;

      doc.setFillColor(...C.white);
      doc.rect(cx, l.y, fixedCols[2].w, rowH * 2, 'FD');
      doc.setFontSize(6.2);
      doc.setTextColor(...C.inkSub);
      doc.text(freq, cx + fixedCols[2].w / 2, l.y + rowH + 1, { align: 'center', maxWidth: fixedCols[2].w - 2 });
      cx += fixedCols[2].w;

      // Columna P/R
      doc.setFillColor(...C.warnBg);
      doc.rect(cx, l.y, fixedCols[3].w, rowH, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(...C.warnTxt);
      doc.text('P', cx + fixedCols[3].w / 2, l.y + 3, { align: 'center' });

      doc.setFillColor(...C.okBg);
      doc.rect(cx, l.y + rowH, fixedCols[3].w, rowH, 'FD');
      doc.setTextColor(...C.okTxt);
      doc.text('R', cx + fixedCols[3].w / 2, l.y + rowH + 3, { align: 'center' });
      cx += fixedCols[3].w;

      // Celdas semanales P y R
      weekCols.forEach((wc) => {
        const key = `${cat.id}-${wc.mes}-${wc.semana}`;
        const cell = cellMap.get(key);
        const planVal = formatPlanCellDisplay(cell, planPorCelda[key]);
        const manualReal = cell?.real_tarea_manual ? String(cell.real_tarea_manual) : '';
        const autoCount = Number(realPorCelda[key]?.count || 0);
        const realVal = manualReal || (autoCount > 0 ? String(autoCount) : '');

        // Fila P
        doc.setFillColor(...(planVal ? C.warnBg : C.white));
        doc.rect(cx, l.y, weekW, rowH, 'FD');
        if (planVal) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.5);
          doc.setTextColor(...C.ink);
          doc.text(planVal, cx + weekW / 2, l.y + 3, { align: 'center' });
        }

        // Fila R
        doc.setFillColor(...(realVal ? C.okBg : C.white));
        doc.rect(cx, l.y + rowH, weekW, rowH, 'FD');
        if (realVal) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.5);
          doc.setTextColor(...C.okTxt);
          doc.text(realVal, cx + weekW / 2, l.y + rowH + 3, { align: 'center' });
        }

        cx += weekW;
      });

      l.y += rowH * 2;
    });

    // Filas resumen inferiores: PLAN, REAL, TOTAL PLAN, TOTAL REAL, CUMPLIMIENTO
    const drawSummaryWeekRow = (label, keyName, fillColor) => {
      doc.setFillColor(...fillColor);
      doc.setDrawColor(...C.borderDark);
      doc.rect(margin, l.y, fixedW, rowH, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(...C.ink);
      doc.text(label, margin + fixedW - 2, l.y + 3, { align: 'right' });

      let cx = margin + fixedW;
      weekCols.forEach((wc) => {
        const st = weeklyStats[`${wc.mes}-${wc.semana}`] || { plan: 0, real: 0 };
        doc.setFillColor(...fillColor);
        doc.rect(cx, l.y, weekW, rowH, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.2);
        doc.text(String(st[keyName]), cx + weekW / 2, l.y + 3, { align: 'center' });
        cx += weekW;
      });
      l.y += rowH;
    };

    const drawSummaryMonthRow = (label, formatter, fillColor) => {
      doc.setFillColor(...fillColor);
      doc.setDrawColor(...C.borderDark);
      doc.rect(margin, l.y, fixedW, rowH, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(...C.ink);
      doc.text(label, margin + fixedW - 2, l.y + 3, { align: 'right' });

      let cx = margin + fixedW;
      semester.months.forEach((m) => {
        const mW = m.semanas.length * weekW;
        const ms = monthlyStats[m.mes] || { plan: 0, real: 0, cumplimiento: null };
        doc.setFillColor(...fillColor);
        doc.rect(cx, l.y, mW, rowH, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.text(formatter(ms), cx + mW / 2, l.y + 3, { align: 'center' });
        cx += mW;
      });
      l.y += rowH;
    };

    drawSummaryWeekRow('PLAN', 'plan', C.headBg);
    drawSummaryWeekRow('REAL', 'real', C.softBg);
    drawSummaryMonthRow('TOTAL PLAN', (ms) => String(ms.plan), C.warnBg);
    drawSummaryMonthRow('TOTAL REAL', (ms) => String(ms.real), C.okBg);
    drawSummaryMonthRow('CUMPLIMIENTO', (ms) => (ms.cumplimiento !== null ? `${ms.cumplimiento}%` : 'N/A'), C.secBg);
  });

  // Leyenda, simbología y notas al final de la página 2
  l.y += 4;
  if (l.y + 24 > height - margin) l.nextPage();

  const half = contentWidth / 2;
  doc.setDrawColor(...C.borderDark);
  doc.setFillColor(...C.softBg);
  doc.rect(margin, l.y, half - 2, 18, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...C.ink);
  doc.text('LEYENDA DE TAREAS (R1PTI1) Y SIMBOLOGÍA', margin + 2.5, l.y + 4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  TAREAS_R1PTI1.forEach((t, idx) => {
    doc.text(t.label, margin + 2.5, l.y + 7.8 + idx * 2.5);
  });
  doc.setFont('helvetica', 'bold');
  doc.text('P: Programado   |   R: Realizado', margin + 80, l.y + 15.3);

  doc.setFillColor(...C.white);
  doc.rect(margin + half + 2, l.y, half - 2, 18, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...C.ink);
  doc.text('NOTAS:', margin + half + 4.5, l.y + 4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  const noteLines = l.textLines(notas || 'Sin notas registradas.', half - 9, 6.5).slice(0, 4);
  doc.text(noteLines, margin + half + 4.5, l.y + 8);

  l.finish(`Programa_Anual_TI_R1PTI1_${base}_${anio}.pdf`, {
    category: '05_Programa_Anual_R1PTI1',
    date: new Date(),
    metadata: { formato: 'R1PTI1', base, anio }
  });
}
