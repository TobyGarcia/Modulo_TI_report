ALTER TABLE empleados ADD COLUMN IF NOT EXISTS base_id INT REFERENCES catalogos_bases(id) ON DELETE RESTRICT;
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS base_id INT REFERENCES catalogos_bases(id) ON DELETE RESTRICT;
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS fecha_calificacion TIMESTAMP;
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS calificacion_pendiente BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE tickets_mantenimiento SET estado = 'cerrado', calificacion_pendiente = (calificacion_servicio IS NULL) WHERE estado = 'resuelto';
CREATE TABLE IF NOT EXISTS mensajes_tickets (
  id SERIAL PRIMARY KEY,
  ticket_id INT NOT NULL REFERENCES tickets_mantenimiento(id) ON DELETE CASCADE,
  autor_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
  autor_nombre VARCHAR(150) NOT NULL,
  autor_rol VARCHAR(30) NOT NULL,
  contenido TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_mensajes_ticket ON mensajes_tickets(ticket_id, id);
CREATE TABLE IF NOT EXISTS reasignaciones_tickets (
  id SERIAL PRIMARY KEY,
  ticket_id INT NOT NULL REFERENCES tickets_mantenimiento(id) ON DELETE CASCADE,
  tecnico_anterior_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
  tecnico_nuevo_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
  autor_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
