const { jsPDF } = require('jspdf');
const fs = require('fs');
const path = require('path');

const SATISFACTION = ['Muy insatisfecho', 'Insatisfecho', 'Neutral', 'Satisfecho', 'Muy satisfecho'];
const show = (value) => value == null || String(value).trim() === '' ? 'No registrado' : String(value).trim();
const date = (value) => {
  if (!value) return 'No registrada';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 'No registrada' : new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City', dateStyle: 'short', timeStyle: 'short',
  }).format(parsed);
};

/** Generate the rated ticket's R4PTI1 report on the server; returns PDF bytes. */
function createTicketReportPdf(ticket) {
  const rating = Number(ticket?.calificacion_servicio);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new Error('El reporte requiere una calificación de 1 a 5');
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter', compress: true });
  const margin = 12;
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const body = width - 2 * margin;
  let y;

  function header() {
    doc.setDrawColor(15, 23, 42);
    doc.setTextColor(15, 23, 42);
    doc.setLineWidth(0.3);
    doc.rect(margin, margin, body, 22);
    const x1 = margin + 45, x2 = width - margin - 52, x3 = width - margin - 26;
    for (const x of [x1, x2, x3]) doc.line(x, margin, x, margin + 22);
    doc.line(x2, margin + 7.3, width - margin, margin + 7.3);
    doc.line(x2, margin + 14.6, width - margin, margin + 14.6);
    const company = String(ticket.empresa || '').toUpperCase();
    const isMos = /MCCLICK|\bMOS\b/.test(company);
    const isItz = /\bITZ\b/.test(company);
    try {
      if (!isMos && !isItz) throw new Error('No hay logotipo identificado para esta empresa');
      const logo = fs.readFileSync(path.join(__dirname, isMos ? '../assets/ticket-report-logo-mos.jpg' : '../assets/ticket-report-logo.jpg'));
      const logoWidth = isMos ? 23 : 40;
      doc.addImage(logo.toString('base64'), 'JPEG', margin + (45 - logoWidth) / 2, margin + 2.5, logoWidth, 17);
    } catch {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8);
      doc.text(doc.splitTextToSize(show(ticket.empresa), 40).slice(0, 3), margin + 22.5, margin + 8, { align: 'center' });
    }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
    doc.text('CÓDIGO', (x1 + x2) / 2, margin + 9, { align: 'center' });
    doc.text('R4PTI1', (x1 + x2) / 2, margin + 16, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5);
    doc.text('Sistema:', x2 + 2, margin + 5); doc.text('SGI', x3 + 3, margin + 5);
    doc.text('Versión:', x2 + 2, margin + 12.2); doc.text('00', x3 + 3, margin + 12.2);
    doc.text('Página:', x2 + 2, margin + 19.4);
    doc.setFillColor(245, 175, 0); doc.rect(margin, margin + 22, body, 7, 'FD');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
    doc.text('SOLICITUD DE ORDEN DE TRABAJO DE TI', width / 2, margin + 26.8, { align: 'center' });
    y = margin + 32;
  }
  function nextPage() { doc.addPage(); header(); }
  function ensure(space) { if (y + space > height - margin) nextPage(); }
  function section(title) {
    ensure(13); doc.setFillColor(233, 238, 243); doc.rect(margin, y, body, 6, 'FD');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8);
    doc.text(title, width / 2, y + 4, { align: 'center' }); y += 6;
  }
  function block(label, value) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
    const lines = doc.splitTextToSize(`${label}: ${show(value)}`.replace(/\r\n?/g, '\n'), body - 5);
    let offset = 0;
    while (offset < lines.length) {
      ensure(8);
      const count = Math.max(1, Math.min(lines.length - offset, Math.floor((height - margin - y - 3) / 4)));
      const h = Math.max(7, count * 4 + 3);
      doc.setDrawColor(15, 23, 42); doc.setFillColor(255, 255, 255); doc.rect(margin, y, body, h, 'FD');
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(15, 23, 42);
      doc.text(lines.slice(offset, offset + count), margin + 2.5, y + 4.5, { lineHeightFactor: 4 / (8 * 0.352778) });
      offset += count; y += h;
      if (offset < lines.length) nextPage();
    }
  }
  function faces() {
    ensure(31);
    doc.rect(margin, y, body, 29);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8);
    doc.text('¿Qué tan satisfecho estás con nuestro servicio?', width / 2, y + 5, { align: 'center' });
    const cell = body / 5;
    for (let i = 0; i < 5; i++) {
      const x = margin + cell * (i + 0.5), cy = y + 13;
      const selected = rating === i + 1;
      doc.setDrawColor(...(selected ? [180, 120, 0] : [130, 140, 150]));
      doc.setLineWidth(selected ? 0.7 : 0.35);
      doc.circle(x, cy, 4.5); doc.circle(x - 1.5, cy - 1, 0.25, 'F'); doc.circle(x + 1.5, cy - 1, 0.25, 'F');
      if (i === 2) doc.line(x - 1.8, cy + 1.7, x + 1.8, cy + 1.7);
      else if (i < 2) doc.lines([[1.8, -1], [1.8, 1]], x - 1.8, cy + 2.4);
      else doc.lines([[1.8, 1], [1.8, -1]], x - 1.8, cy + 1.4);
      doc.setTextColor(...(selected ? [140, 90, 0] : [90, 100, 110]));
      doc.setFont('helvetica', selected ? 'bold' : 'normal'); doc.setFontSize(6.2);
      doc.text(SATISFACTION[i], x, y + 24, { align: 'center', maxWidth: cell - 2 });
      if (selected) doc.text('SELECCIONADO', x, y + 27.2, { align: 'center' });
    }
    doc.setTextColor(15, 23, 42); doc.setLineWidth(0.3); y += 29;
  }

  header();
  section('1. INFORMACIÓN DEL USUARIO');
  block('Nombre del solicitante', ticket.solicitante_nombre);
  block('Área / puesto', [ticket.area_solicitante, ticket.solicitante_puesto].filter(Boolean).join(' / '));
  block('Correo electrónico', ticket.solicitante_email);
  block('Proyecto / base / empresa', [ticket.proyecto_nombre, ticket.base_nombre, ticket.empresa].filter(Boolean).join(' / '));
  block('No. de orden / ticket', [ticket.numero_orden, ticket.folio].filter(Boolean).join(' / '));
  block('Fecha de solicitud', date(ticket.created_at));
  section('2. INFORMACIÓN DEL SOPORTE');
  block('Inventario del equipo', ticket.equipo_hostname || ticket.hostname);
  block('Marca / modelo / serie', [ticket.equipo_marca || ticket.marca, ticket.equipo_modelo || ticket.modelo, ticket.equipo_serial || ticket.serial].filter(Boolean).join(' / '));
  block('Motivo de la solicitud', ticket.categoria_falla);
  block('Descripción / observaciones', ticket.descripcion_problema);
  section('3. DIAGNÓSTICO Y SOLUCIONES');
  block('Técnico responsable', ticket.tecnico_nombre);
  block('Fecha de finalización', date(ticket.fecha_resolucion));
  block('Diagnóstico', ticket.diagnostico_tecnico);
  block('Solución y observaciones', ticket.solucion_tecnico);
  section('4. SATISFACCIÓN DEL SERVICIO');
  faces();
  block('Observación o sugerencia', ticket.comentarios_cierre);
  ensure(26);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7);
  const signatureWidth = body / 3;
  for (let i = 0; i < 3; i++) {
    const x = margin + i * signatureWidth;
    doc.line(x + 4, y + 15, x + signatureWidth - 4, y + 15);
    const label = ['Solicitante / coordinador', 'Tecnología de la Información', 'Nombre y firma'][i];
    doc.text(label, x + signatureWidth / 2, y + 19, { align: 'center', maxWidth: signatureWidth - 4 });
  }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5);
    doc.text(`${i} de ${pages}`, width - margin - 23, margin + 19.4);
  }
  return Buffer.from(doc.output('arraybuffer'));
}

module.exports = { createTicketReportPdf };
