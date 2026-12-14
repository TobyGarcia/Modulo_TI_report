const express = require('express');
const multer = require('multer');
const pool = require('../config/db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');
const { importAudits } = require('../services/audit-import.service');
const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 30, fields: 1, fieldSize: 32 },
  fileFilter: (req, file, callback) => {
    const valid = file.mimetype === 'application/json' || file.originalname.toLowerCase().endsWith('.json');
    callback(valid ? null : Object.assign(new Error('Sólo se permiten archivos JSON.'), { status: 400 }), valid);
  }
});

router.get('/equipo/:id', authenticateToken, authorizeRoles('admin', 'supervisor', 'tecnico'), async (req, res) => {
  const equipmentId = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(equipmentId) || equipmentId <= 0) return res.status(400).json({ error: 'Identificador inválido' });
  try {
    const { rows } = await pool.query(`
      SELECT fecha_recoleccion, uuid_hardware, numero_serie, hostname, metodo_coincidencia,
             origen_archivo, general_json, inventario_json
      FROM equipos_auditorias WHERE equipo_id = $1 ORDER BY fecha_recoleccion DESC
    `, [equipmentId]);
    return res.json({ auditorias: rows.map(row => {
      const data = row.inventario_json || {};
      const general = row.general_json || {};
      const controls = data.ControlTI || {};
      return {
        fecha_recoleccion: row.fecha_recoleccion,
        uuid_hardware: row.uuid_hardware,
        numero_serie: row.numero_serie,
        hostname: row.hostname,
        metodo_coincidencia: row.metodo_coincidencia,
        origen_archivo: row.origen_archivo,
        fabricante: general.Fabricante,
        modelo: general.Modelo,
        sistema_operativo: general.Windows,
        version_so: general.Version,
        ram_gib: general.RAMTotalGiB,
        bios: general.BIOSVersion,
        base: general.Base,
        programas: Array.isArray(data.Programas) ? data.Programas.length : 0,
        procesadores: Array.isArray(data.Procesadores) ? data.Procesadores.length : 0,
        modulos_ram: Array.isArray(data.ModulosRAM) ? data.ModulosRAM.length : 0,
        discos: Array.isArray(data.DiscosFisicos) ? data.DiscosFisicos.length : 0,
        interfaces_red: Array.isArray(data.Red) ? data.Red.length : 0,
        controles: Array.isArray(controls.Comprobaciones) ? controls.Comprobaciones.length : 0,
        estado_entra: general.EstadoEntra
      };
    }) });
  } catch (error) {
    console.error('Error al consultar auditorías del equipo:', error);
    return res.status(500).json({ error: 'No fue posible consultar las auditorías' });
  }
});

router.post('/importar', authenticateToken, authorizeRoles('admin', 'supervisor'), upload.array('files', 30), async (req, res, next) => {
  if (!req.files?.length) return res.status(400).json({ error: 'Selecciona uno o más archivos JSON de auditoría' });
  if (req.body.mode && !['preview', 'commit'].includes(req.body.mode)) return res.status(400).json({ error: 'Modo de importación inválido' });
  try { res.json(await importAudits(pool, req.files, req.body.mode === 'commit')); }
  catch (error) { next(error); }
});
router.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) return res.status(413).json({ error: 'La carga supera los límites permitidos.' });
  const conflict = ['23505', '55P03', '40P01'].includes(error.code);
  console.error('Importación de auditorías cancelada:', error.code || error.name);
  res.status(error.status || (conflict ? 409 : 500)).json({ error: error.status ? error.message :
    'No se pudo importar el lote. No se guardaron cambios; revisa la vista previa e intenta nuevamente.' });
});
module.exports = router;
