const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const pool = require('../config/db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth.middleware');

const router = express.Router();

async function getProtectedUserReason(dbClient, targetUserId, currentUser) {
  const res = await dbClient.query('SELECT id, username FROM usuarios WHERE id = $1', [targetUserId]);
  const row = res.rows[0];
  if (!row) return null;
  if (row.username === 'postgres') {
    return 'La cuenta maestra del sistema (postgres) está protegida y no puede editarse ni eliminarse.';
  }
  if (currentUser?.id && Number(row.id) === Number(currentUser.id)) {
    return 'No puedes editar ni eliminar tu propio usuario en la sesión actual.';
  }
  return null;
}

function createClientPin() {
  return String(crypto.randomInt(0, 10000).toString().padStart(4, '0'));
}

// Todas las rutas de usuarios requieren autenticación previa
router.use(authenticateToken);

// Supervisión puede asignar tickets, pero sólo necesita conocer el directorio
// mínimo de técnicos; la administración completa sigue siendo exclusiva de admin.
router.get('/tecnicos', authorizeRoles('admin', 'supervisor'), async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT u.id, e.nombre, e.role
       FROM usuarios u JOIN empleados e ON e.id = u.empleado_id
       WHERE e.role = 'tecnico' AND e.estado = 'activo' ORDER BY e.nombre ASC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Error al listar técnicos:', err);
    res.status(500).json({ error: 'Error al consultar técnicos' });
  }
});

router.use(authorizeRoles('admin'));

// Listar todos los usuarios
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT u.id, u.nombre, u.username, u.email, u.role, u.empleado_id, u.created_at,
              e.nombre AS empleado_nombre, (u.pin_hash IS NOT NULL) AS tiene_pin
       FROM usuarios u LEFT JOIN empleados e ON e.id = u.empleado_id ORDER BY u.id ASC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Error al listar usuarios:', err);
    res.status(500).json({ error: 'Error al consultar usuarios' });
  }
});

// Crear un nuevo usuario con contraseña encriptada en bcrypt
router.post('/', async (req, res) => {
  try {
    const { nombre, username, email, password, role, empleado_id, pin } = req.body;

    const allowedRoles = ['admin', 'supervisor', 'tecnico', 'cliente'];
    const selectedRole = allowedRoles.includes(role) ? role : 'tecnico';

    if (selectedRole === 'cliente') {
      const employeeId = parseInt(empleado_id, 10);
      if (!employeeId) return res.status(400).json({ error: 'Selecciona el empleado para la cuenta de cliente' });
      const employee = await pool.query("SELECT id, nombre, email FROM empleados WHERE id = $1 AND estado = 'activo'", [employeeId]);
      if (!employee.rows.length) return res.status(400).json({ error: 'El empleado seleccionado no está activo' });
      const existingClient = await pool.query("SELECT id FROM usuarios WHERE empleado_id = $1 AND role = 'cliente'", [employeeId]);
      if (existingClient.rows.length) return res.status(400).json({ error: 'Ese empleado ya tiene una cuenta de cliente' });

      const generatedPin = /^\d{4}$/.test(String(pin || '')) ? String(pin) : createClientPin();
      const pinHash = await bcrypt.hash(generatedPin, 10);
      const passwordHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
      const clientUsername = `cliente_${employeeId}`;
      const result = await pool.query(`
        INSERT INTO usuarios (nombre, username, email, password_hash, role, empleado_id, pin_hash)
        VALUES ($1, $2, $3, $4, 'cliente', $5, $6)
        RETURNING id, nombre, username, email, role, empleado_id, created_at
      `, [employee.rows[0].nombre, clientUsername, employee.rows[0].email, passwordHash, employeeId, pinHash]);
      return res.status(201).json({ ...result.rows[0], generated_pin: generatedPin });
    }

    if (!nombre || !username || !password) {
      return res.status(400).json({ error: 'Nombre, usuario y contraseña son requeridos' });
    }

    // Verificar si el usuario ya existe
    const existing = await pool.query('SELECT id FROM usuarios WHERE username = $1', [username.trim()]);
    if (existing.rows.length > 0) {
      return res.status(400).json({ error: 'El nombre de usuario ya está registrado' });
    }

    // Generar hash seguro de la contraseña
    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    const query = `
      INSERT INTO usuarios (nombre, username, email, password_hash, role)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id, nombre, username, email, role, created_at;
    `;
    const values = [nombre.trim(), username.trim(), email ? email.trim() : null, passwordHash, selectedRole];

    const result = await pool.query(query, values);
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('Error al crear usuario:', err);
    res.status(500).json({ error: err.message || 'Error al guardar usuario' });
  }
});

// Regenera un PIN y lo muestra una sola vez a quien lo administra.
router.post('/:id/generar-pin', async (req, res) => {
  return res.status(410).json({ error: 'La generación de PIN fue retirada; usa Microsoft Entra.' });
  try {
    const id = parseInt(req.params.id, 10);
    const user = await pool.query("SELECT id FROM usuarios WHERE id = $1 AND role = 'cliente'", [id]);
    if (!user.rows.length) return res.status(404).json({ error: 'Cuenta de cliente no encontrada' });
    const generatedPin = createClientPin();
    const pinHash = await bcrypt.hash(generatedPin, 10);
    await pool.query('UPDATE usuarios SET pin_hash = $1 WHERE id = $2', [pinHash, id]);
    res.json({ message: 'PIN generado correctamente', generated_pin: generatedPin });
  } catch (err) {
    console.error('Error al generar PIN:', err);
    res.status(500).json({ error: 'No fue posible generar el PIN' });
  }
});

// Editar usuario
router.put('/:id', async (req, res) => {
  let client;
  try {
    const id = Number(req.params.id);
    const reject = (status, message) => { throw Object.assign(new Error(message), { status }); };
    if (!Number.isSafeInteger(id) || id <= 0) reject(400, 'Usuario inválido');
    const { nombre, username, email, password, role, empleado_id } = req.body;
    if (typeof nombre !== 'string' || !nombre.trim() || typeof username !== 'string' || !username.trim()) {
      reject(400, 'Nombre y usuario son requeridos');
    }
    if (email != null && typeof email !== 'string') reject(400, 'Correo inválido');
    if (password != null && typeof password !== 'string') reject(400, 'Contraseña inválida');
    const allowedRoles = ['admin', 'supervisor', 'tecnico', 'cliente'];
    if (role != null && !allowedRoles.includes(role)) reject(400, 'Rol inválido');
    const hasEmployee = Object.hasOwn(req.body, 'empleado_id');
    let requestedEmployee = null;
    if (hasEmployee && empleado_id !== null && empleado_id !== '') {
      if (!['string', 'number'].includes(typeof empleado_id)) reject(400, 'Empleado inválido');
      requestedEmployee = Number(empleado_id);
      if (!Number.isSafeInteger(requestedEmployee) || requestedEmployee <= 0) reject(400, 'Empleado inválido');
    }
    const passwordHash = password?.trim() ? await bcrypt.hash(password, 10) : null;

    client = await pool.connect();
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout = '5s'");
    const observed = (await client.query('SELECT empleado_id FROM usuarios WHERE id=$1', [id])).rows[0];
    if (!observed) reject(404, 'Usuario no encontrado');
    const targetEmployee = hasEmployee ? requestedEmployee : observed.empleado_id;
    const employeeIds = [...new Set([observed.empleado_id, targetEmployee].filter(value => value != null))];
    // Personal locks the employee before its account. Use the same order here,
    // and lock both identities by ID to serialize concurrent relinks safely.
    const employees = await client.query('SELECT id, role, estado FROM empleados WHERE id=ANY($1::int[]) ORDER BY id FOR UPDATE', [employeeIds]);
    const current = (await client.query('SELECT empleado_id, role FROM usuarios WHERE id=$1 FOR UPDATE', [id])).rows[0];
    if (!current || current.empleado_id !== observed.empleado_id) reject(409, 'La cuenta cambió durante la edición. Recarga e intenta nuevamente.');
    const protectedReason = await getProtectedUserReason(client, id, req.user);
    if (protectedReason) reject(403, protectedReason);
    const employee = employees.rows.find(row => row.id === targetEmployee);
    if (targetEmployee != null && !employee) reject(400, 'Empleado no encontrado');
    const relinked = targetEmployee !== current.empleado_id;
    if (relinked && employee) {
      if (employee.estado !== 'activo') reject(400, 'El empleado seleccionado no está activo');
      const occupied = await client.query('SELECT id FROM usuarios WHERE empleado_id=$1 AND id<>$2', [targetEmployee, id]);
      if (occupied.rows.length) reject(409, 'Ese empleado ya tiene una cuenta vinculada');
      // Relinking inherits the new employee's permissions; never transfer the
      // old employee's elevated role implicitly to a different person.
      if (role != null && role !== employee.role) reject(400, 'El rol debe coincidir con el del empleado seleccionado');
    }
    const selectedRole = relinked ? (employee?.role || current.role) : (role || employee?.role || current.role);
    if (employee && employee.role !== selectedRole) {
      if (employee.id === Number(req.user.empleado_id)) reject(403, 'No puedes modificar tu propio rol en la sesión actual');
      const master = await client.query("SELECT id FROM usuarios WHERE empleado_id=$1 AND username='postgres'", [employee.id]);
      if (master.rows.length) reject(403, 'La cuenta maestra del sistema está protegida y no puede editarse mediante otra cuenta vinculada');
      // Personal is the canonical role. Persist it and the technical account in
      // one transaction, including the revocation performed by both triggers.
      await client.query('UPDATE empleados SET role=$1 WHERE id=$2', [selectedRole, employee.id]);
    }
    const result = await client.query(`
      UPDATE usuarios SET nombre=$1, username=$2, email=$3, password_hash=COALESCE($4,password_hash), role=$5, empleado_id=$6
      WHERE id=$7 RETURNING id, nombre, username, email, role, empleado_id, created_at
    `, [nombre.trim(), username.trim(), email?.trim() || null, passwordHash, selectedRole, targetEmployee, id]);
    await client.query('COMMIT');
    res.json(result.rows[0]);
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    console.error('Error al actualizar usuario:', err.code || err.name);
    const conflict = ['23505', '55P03', '40P01'].includes(err.code);
    res.status(err.status || (conflict ? 409 : 500)).json({ error: err.status ? err.message :
      conflict ? 'Conflicto al guardar la cuenta. No se guardaron cambios.' : 'Error al actualizar usuario' });
  } finally { client?.release(); }
});

// Eliminar usuario
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const protectedReason = await getProtectedUserReason(pool, id, req.user);
    if (protectedReason) return res.status(403).json({ error: protectedReason });

    // Impedir que se elimine a sí mismo
    if (parseInt(id, 10) === req.user.id) {
      return res.status(400).json({ error: 'No puedes eliminar tu propio usuario activo' });
    }

    const result = await pool.query('DELETE FROM usuarios WHERE id = $1 RETURNING id, username', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Usuario no encontrado' });
    }

    res.json({ message: 'Usuario eliminado correctamente', user: result.rows[0] });
  } catch (err) {
    console.error('Error al eliminar usuario:', err);
    res.status(500).json({ error: 'Error al eliminar usuario' });
  }
});

module.exports = router;
