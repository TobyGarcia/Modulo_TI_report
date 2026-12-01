-- No se infiere la fecha de asignación de tickets anteriores: updated_at puede
-- corresponder a otro cambio posterior y fecha_programada no es asignación.
ALTER TABLE tickets_mantenimiento ADD COLUMN IF NOT EXISTS fecha_asignado TIMESTAMP;
