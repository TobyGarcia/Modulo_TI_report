const express = require('express');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');
const { archivePdfSafely } = require('../services/sharepoint-archive.service');

const router = express.Router();

const ALLOWED_CATEGORIES = new Set([
  '01_Tickets_Mesa_Ayuda',
  '02_Reportes_Mantenimiento',
  '03_Resguardos_y_Cartas_Responsivas',
  '04_Bajas_y_Salidas',
  '05_Programa_Anual_R1PTI1',
  '06_Respaldos_Auditorias'
]);

router.post('/archive-pdf', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  try {
    const { category, date, filename, pdfBase64, metadata } = req.body || {};
    const safeCategory = ALLOWED_CATEGORIES.has(category) ? category : '02_Reportes_Mantenimiento';
    const rawName = String(filename || '').trim();
    if (!rawName || !pdfBase64 || typeof pdfBase64 !== 'string') {
      return res.status(400).json({ error: 'Se requiere filename y pdfBase64.' });
    }
    const cleanBase64 = pdfBase64.includes(',') ? pdfBase64.split(',').pop() : pdfBase64;
    const pdfBuffer = Buffer.from(cleanBase64, 'base64');
    if (!pdfBuffer.length || pdfBuffer.subarray(0, 4).toString('ascii') !== '%PDF') {
      return res.status(400).json({ error: 'El archivo recibido no es un PDF válido.' });
    }
    const finalName = rawName.toLowerCase().endsWith('.pdf') ? rawName : `${rawName}.pdf`;
    const result = await archivePdfSafely({
      category: safeCategory,
      date: date || new Date(),
      filename: finalName,
      pdfBuffer,
      metadata: metadata && typeof metadata === 'object' ? metadata : {}
    });
    res.json(result);
  } catch (err) {
    console.error('Error en /api/sharepoint/archive-pdf:', err);
    res.status(500).json({ error: 'No fue posible archivar el PDF en SharePoint.' });
  }
});

module.exports = router;
