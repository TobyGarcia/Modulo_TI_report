-- Las versiones conservan una copia inmutable aunque se edite o elimine la receta.
CREATE TABLE IF NOT EXISTS recetas_versiones (
  id SERIAL PRIMARY KEY,
  receta_id INT REFERENCES recetas_mantenimiento(id) ON DELETE SET NULL,
  version INT NOT NULL,
  nombre VARCHAR(150) NOT NULL,
  tipo_mantenimiento VARCHAR(50) NOT NULL,
  descripcion TEXT,
  insumos JSONB NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (receta_id, version)
);
ALTER TABLE mantenimientos ADD COLUMN IF NOT EXISTS receta_version_id INT REFERENCES recetas_versiones(id);

CREATE TABLE IF NOT EXISTS tipos_servicio_mantenimiento (
  id SERIAL PRIMARY KEY,
  nombre VARCHAR(150) NOT NULL UNIQUE,
  categoria VARCHAR(20) NOT NULL CHECK (categoria IN ('preventivo', 'correctivo', 'especializado')),
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE recetas_mantenimiento ADD COLUMN IF NOT EXISTS servicio_id INT REFERENCES tipos_servicio_mantenimiento(id) ON DELETE SET NULL;
ALTER TABLE recetas_versiones ADD COLUMN IF NOT EXISTS servicio_nombre VARCHAR(150);

-- Crear una primera versión para recetas que ya existían antes de la migración.
INSERT INTO recetas_versiones (receta_id, version, nombre, tipo_mantenimiento, descripcion, insumos)
SELECT r.id, 1, r.nombre, r.tipo_mantenimiento, r.descripcion,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('insumo_id', ri.insumo_id, 'cantidad', ri.cantidad) ORDER BY ri.id)
                 FROM receta_insumos ri WHERE ri.receta_id = r.id), '[]'::jsonb)
FROM recetas_mantenimiento r
WHERE NOT EXISTS (SELECT 1 FROM recetas_versiones v WHERE v.receta_id = r.id);
