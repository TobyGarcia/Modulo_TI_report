const { jsPDF } = require('jspdf');
const fs = require('fs');
const path = require('path');
const categories = require('../../../shared/ticket-motives.json');

const BLUE = [23, 54, 93];
const PALE = [219, 229, 241];
const ITZ_YELLOW = [254, 201, 38]; // #FEC926, amarillo corporativo ITZ
const SATISFACTION = ['Muy insatisfecho', 'Insatisfecho', 'Neutral', 'Satisfecho', 'Muy satisfecho'];
const present = (value) => value == null ? '' : String(value).trim();
const normalize = (value) => present(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const date = (value) => {
  if (!value) return '';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(parsed);
};

// Both fields are recorded when the technician completes the ticket; the
// application does not store separate diagnosis and solution dates.
const completionDateParts = (value) => {
  const formatted = date(value);
  if (!formatted) return { day: '', month: '', year: '' };
  const [day, month, year] = formatted.split('/');
  return { day, month, year };
};

function motivePrintableFields(ticket = {}) {
  const [legacyGroup = '', ...legacyRest] = present(ticket.categoria_falla).split('·');
  const selectedGroup = present(ticket.motivo_grupo) || legacyGroup.trim();
  const selectedOption = present(ticket.motivo_opcion) || legacyRest.join('·').trim();
  const selectedDefinition = categories.flatMap(group => group.options.map(option => ({ ...option, group }))).find(option =>
    (normalize(option.label) === normalize(selectedOption) || normalize(option.id) === normalize(selectedOption)) &&
    (normalize(option.group.label) === normalize(selectedGroup) || normalize(option.group.id) === normalize(selectedGroup)));
  const observations = present(ticket.observaciones_solicitante);
  const displayGroup = selectedDefinition?.group.label || selectedGroup;
  const displayOption = selectedDefinition?.label || selectedOption;
  return {
    selectedGroup: displayGroup,
    selectedOption: displayOption,
    selectedDefinition,
    observationsTop: selectedDefinition?.group.position === 'top' ? observations : '',
    observationsBottom: selectedDefinition?.group.position === 'bottom' ? observations : '',
    other: selectedDefinition?.requiresDetail ? present(ticket.motivo_otro) : '',
  };
}

function readPngDimensions(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 24) return null;
  if (bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return null;
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (!width || !height) return null;
  return { width, height };
}

function fitPngInsideBox(bytes, boxWidth, boxHeight, padX = 2.2, padY = 1.4) {
  const maxW = Math.max(1, boxWidth - padX * 2);
  const maxH = Math.max(1, boxHeight - padY * 2);
  const dims = readPngDimensions(bytes);
  if (!dims) {
    return { xOffset: padX, yOffset: padY, width: maxW, height: maxH };
  }
  const scale = Math.min(maxW / dims.width, maxH / dims.height);
  const width = dims.width * scale;
  const height = dims.height * scale;
  return {
    xOffset: (boxWidth - width) / 2,
    yOffset: (boxHeight - height) / 2,
    width,
    height,
  };
}

function createTicketReportPdf(ticket, options = {}) {
  const { allowUnrated = false } = options;
  const parsedRating = Number(ticket?.calificacion_servicio);
  const hasValidRating = Number.isInteger(parsedRating) && parsedRating >= 1 && parsedRating <= 5;
  if (!allowUnrated && !hasValidRating) throw new Error('El reporte requiere una calificación de 1 a 5');
  const rating = hasValidRating ? parsedRating : 0;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter', compress: true });
  const margin = 12, width = doc.internal.pageSize.getWidth(), height = doc.internal.pageSize.getHeight();
  const body = width - 2 * margin;
  let y;

  function font(size = 7.2, style = 'normal') { doc.setFont('helvetica', style); doc.setFontSize(size); doc.setTextColor(0, 0, 0); }
  function header() {
    const top = 8, h = 18, x1 = margin + body * 0.24, x2 = margin + body * 0.74, x3 = margin + body * 0.87;
    doc.setDrawColor(0); doc.setLineWidth(0.15); doc.rect(margin, top, body, h);
    [x1, x2, x3].forEach((x) => doc.line(x, top, x, top + h));
    doc.line(x2, top + 6, margin + body, top + 6); doc.line(x2, top + 12, margin + body, top + 12);
    const company = present(ticket.empresa_documento || ticket.empresa).toUpperCase();
    const isItz = /ITZAMNA|ITZ/.test(company) && !/MCCLICK|MOS/.test(company);
    const barColor = isItz ? ITZ_YELLOW : BLUE;
    const asset = /MCCLICK|\bMOS\b/.test(company) ? 'MOS.png' : /ITZAMNA|\bITZ\b/.test(company) ? 'ITZ.png' : null;
    try {
      if (!asset) throw new Error('Sin logotipo identificado');
      const bytes = fs.readFileSync(path.join(__dirname, '../../../frontend/src/assets/logotiposQR', asset));
      const box = fitPngInsideBox(bytes, x1 - margin, h, 2.2, 1.4);
      doc.addImage(bytes.toString('base64'), 'PNG', margin + box.xOffset, top + box.yOffset, box.width, box.height);
    } catch { font(7, 'bold'); doc.text(doc.splitTextToSize(present(ticket.empresa), x1 - margin - 3).slice(0, 2), (margin + x1) / 2, top + 8, { align: 'center' }); }
    font(10, 'bold'); doc.text('CÓDIGO', (x1 + x2) / 2, top + 7.5, { align: 'center' });
    doc.text('R4PTI1', (x1 + x2) / 2, top + 13, { align: 'center' });
    font(7.3); ['Sistema:', 'Versión:', 'Página:'].forEach((label, i) => doc.text(label, x2 + 2, top + 4 + i * 6));
    doc.text('SGI', (x3 + margin + body) / 2, top + 4, { align: 'center' });
    doc.text('00', (x3 + margin + body) / 2, top + 10, { align: 'center' });
    doc.setFillColor(...barColor); doc.rect(margin, top + h, body, 7, 'FD');
    doc.setTextColor(isItz ? 0 : 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
    doc.text('SOLICITUD DE ORDEN DE TRABAJO DE TI', width / 2, top + h + 5, { align: 'center' });
    doc.setTextColor(0); y = top + h + 14;
  }
  function nextPage() { doc.addPage(); header(); }
  function ensure(space) { if (y + space > height - 11) nextPage(); }
  function section(title) {
    ensure(8); doc.setFillColor(...(present(ticket.empresa_documento).toUpperCase() === 'ITZAMNA' ? ITZ_YELLOW : PALE)); doc.rect(margin, y, body, 5, 'FD');
    font(9, 'bold'); doc.text(title, width / 2, y + 3.7, { align: 'center' }); y += 5;
  }
  function row(cells, minHeight = 8) {
    font();
    const layouts = cells.map((cell) => ({ ...cell, lines: doc.splitTextToSize(`${cell.label || ''}${present(cell.value)}`, body * cell.w - 3) }));
    const n = Math.max(1, ...layouts.map((item) => item.lines.length));
    const lineHeight = 3.15;
    // Divide oversized rows without dropping any text. Other cells remain blank on continuation pages.
    let start = 0;
    while (start < n) {
      ensure(Math.min(minHeight, 9));
      const available = Math.max(1, Math.floor((height - 11 - y - 2) / lineHeight));
      const count = Math.min(n - start, available);
      const h = Math.max(start === 0 && count === n ? minHeight : 5, count * lineHeight + 2);
      let x = margin;
      for (const item of layouts) {
        const w = body * item.w;
        doc.setDrawColor(0); doc.rect(x, y, w, h);
        font();
        const lines = item.lines.slice(start, start + count);
        if (lines.length) doc.text(lines, x + 1.5, y + 3.1, { lineHeightFactor: lineHeight / (7.2 * 0.352778) });
        x += w;
      }
      y += h; start += count;
      if (start < n) nextPage();
    }
  }
  const printableCategories = categories.map(group => ({ ...group, title: group.label, options: group.options.map(option => option.label) }));
  const { selectedGroup, selectedOption, observationsTop, observationsBottom, other } = motivePrintableFields(ticket);
  function categoryRow(groups) {
    const headingH = 6.2, cellWidth = body / 3;
    font(5.7);
    const columns = groups.map((group) => {
      const half = Math.ceil(group.options.length / 2);
      return [group.options.slice(0, half), group.options.slice(half)].map((options) => options.map((option) => ({
        option,
        lines: doc.splitTextToSize(`[ ] ${option}`, cellWidth / 2 - 2),
      })));
    });
    const optionH = Math.max(21, ...columns.flat().map((column) => column.reduce((sum, item) => sum + item.lines.length * 2.9, 1.5)));
    ensure(headingH + optionH);
    groups.forEach((group, col) => {
      const x = margin + col * cellWidth;
      doc.setFillColor(...(present(ticket.empresa_documento).toUpperCase() === 'ITZAMNA' ? ITZ_YELLOW : PALE)); doc.rect(x, y, cellWidth, headingH, 'FD');
      const groupSelected = normalize(group.title) === normalize(selectedGroup);
      font(7, 'bold'); doc.text(`${groupSelected ? '[X]' : '[ ]'} ${group.title}`, x + 1.2, y + 3.8, { maxWidth: cellWidth - 2 });
      doc.rect(x, y + headingH, cellWidth, optionH);
      font(5.7);
      columns[col].forEach((column, columnIndex) => {
        let optY = y + headingH + 3;
        column.forEach(({ option, lines }) => {
          const checked = groupSelected && normalize(option) === normalize(selectedOption);
          const textLines = [...lines];
          if (checked) textLines[0] = textLines[0].replace('[ ]', '[X]');
          doc.text(textLines, x + 1.3 + columnIndex * cellWidth / 2, optY, { lineHeightFactor: 2.9 / (5.7 * 0.352778) });
          optY += lines.length * 2.9;
        });
      });
    });
    y += headingH + optionH;
  }
  function faces() {
    ensure(27);
    doc.rect(margin, y, body, 27);
    font(6.5); doc.text('Por favor, dedique un tiempo en responder esta encuesta. La cara enojada a la izquierda indica “Muy insatisfecho” y la cara sonriente a la derecha indica “muy satisfecho”.', margin + 3, y + 3.5, { maxWidth: body - 6 });
    font(8, 'bolditalic'); doc.text('¿Qué tan satisfecho estás con nuestro servicio?', width / 2, y + 10, { align: 'center' });
    const cell = body / 5;
    for (let i = 0; i < 5; i++) {
      const x = margin + cell * (i + 0.5), cy = y + 16;
      const selected = rating === i + 1;
      doc.setDrawColor(selected ? 23 : 145, selected ? 54 : 145, selected ? 93 : 145);
      doc.setLineWidth(selected ? 0.55 : 0.3); doc.circle(x, cy, 3.1);
      doc.circle(x - 1, cy - 0.7, 0.16, 'F'); doc.circle(x + 1, cy - 0.7, 0.16, 'F');
      if (i === 2) doc.line(x - 1.2, cy + 1.2, x + 1.2, cy + 1.2);
      else if (i < 2) doc.lines([[1.2, -0.7], [1.2, 0.7]], x - 1.2, cy + 1.7);
      else doc.lines([[1.2, 0.7], [1.2, -0.7]], x - 1.2, cy + 0.8);
      font(5.3, selected ? 'bold' : 'normal'); doc.setTextColor(selected ? 23 : 100, selected ? 54 : 100, selected ? 93 : 100);
      doc.text(SATISFACTION[i], x, y + 23, { align: 'center', maxWidth: cell - 2 });
      if (selected) doc.text('SELECCIONADO', x, y + 25.5, { align: 'center' });
    }
    doc.setDrawColor(0); doc.setLineWidth(0.15); y += 27;
  }

  header();
  section('1.- INFORMACIÓN DEL USUARIO');
  row([{ w: 0.74, label: 'Nombre del solicitante: ', value: ticket.solicitante_nombre }, { w: 0.26, label: 'No. de Orden: ', value: ticket.numero_orden }], 8);
  row([{ w: 0.74, label: 'Área Solicitante: ', value: ticket.area_solicitante }, { w: 0.26, label: 'No. de Ticket: ', value: ticket.folio }], 8);
  row([{ w: 0.37, label: 'Email: ', value: ticket.solicitante_email }, { w: 0.37, label: 'Nombre del Proyecto: ', value: ticket.proyecto_nombre }, { w: 0.26, label: 'Fecha de Solicitud: ', value: date(ticket.created_at) }], 8);
  section('2.- INFORMACIÓN DEL SOPORTE');
  row([{ w: 0.225, label: 'Inventario del equipo: ', value: ticket.equipo_hostname || ticket.hostname }, { w: 0.25, label: 'Marca: ', value: ticket.equipo_marca || ticket.marca }, { w: 0.26, label: 'Modelo: ', value: ticket.equipo_modelo || ticket.modelo }, { w: 0.265, label: 'Serie: ', value: ticket.equipo_serial || ticket.serial }], 8);
  ensure(5); doc.rect(margin, y, body, 5); font(6.4, 'bolditalic'); doc.text('Motivo de la solicitud: opción seleccionada', width / 2, y + 3.3, { align: 'center' }); y += 5;
  categoryRow(printableCategories.slice(0, 3));
  row([{ w: 1, label: 'Observaciones: ', value: observationsTop }], 7);
  categoryRow(printableCategories.slice(3));
  row([{ w: 1, label: 'Observaciones: ', value: observationsBottom }], 6);
  row([{ w: 1, label: 'Otros / motivo registrado: ', value: other }], 6);
  row([{ w: 1, label: 'Descripción: ', value: ticket.descripcion_problema }], 7);
  section('3.- DIAGNÓSTICO Y SOLUCIONES');
  const completed = completionDateParts(ticket.fecha_resolucion);
  const dateCells = () => [{ w: 0.08, label: 'Día: ', value: completed.day }, { w: 0.08, label: 'Mes: ', value: completed.month }, { w: 0.10, label: 'Año: ', value: completed.year }];
  row([{ w: 0.74, label: 'Diagnóstico: ', value: ticket.diagnostico_tecnico }, ...dateCells()], 10);
  row([{ w: 0.74, label: 'Solución: ', value: ticket.solucion_tecnico }, ...dateCells()], 10);
  row([{ w: 1, label: 'Observaciones: ', value: ticket.observaciones_tecnico || '' }], 6);
  faces();
  row([{ w: 1, label: 'Observación o Sugerencia: ', value: ticket.comentarios_cierre }], 9);
  ensure(17);
  const signatures = ['Nombre y Firma\n(COORDINADOR DEL ÁREA QUE LO SOLICITA)', 'Nombre y firma\nTecnología de la Información', 'Nombre y Firma'];
  signatures.forEach((label, i) => { const w = body / 3, x = margin + i * w; doc.rect(x, y, w, 17); font(6.5); doc.text(label.split('\n'), x + w / 2, y + 11, { align: 'center' }); });
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); font(7.3); doc.text(`${i} de ${pages}`, margin + body * 0.935, 24, { align: 'center' });
  }
  return Buffer.from(doc.output('arraybuffer'));
}

module.exports = { createTicketReportPdf, completionDateParts, motivePrintableFields, readPngDimensions, fitPngInsideBox };
