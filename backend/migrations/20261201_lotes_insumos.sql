-- Ejecutar una vez después de crear centros_stock y mantenimiento_insumos.
BEGIN;
SELECT pg_advisory_xact_lock(2026120101);
CREATE TABLE IF NOT EXISTS lotes_insumos (
  id SERIAL PRIMARY KEY,
  insumo_id INT NOT NULL REFERENCES insumos(id),
  centro_stock_id VARCHAR(10) NOT NULL REFERENCES centros_stock(id),
  numero_lote TEXT,
  cantidad_inicial NUMERIC(10,2) NOT NULL CHECK (cantidad_inicial > 0),
  cantidad_disponible NUMERIC(10,2) NOT NULL CHECK (cantidad_disponible >= 0 AND cantidad_disponible <= cantidad_inicial),
  costo_unitario NUMERIC(14,4) CHECK (costo_unitario >= 0),
  moneda VARCHAR(3), proveedor TEXT, fecha_caducidad DATE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_lotes_insumos_fifo ON lotes_insumos (insumo_id, centro_stock_id, created_at, id);
CREATE TABLE IF NOT EXISTS consumo_lotes (
  id SERIAL PRIMARY KEY,
  mantenimiento_insumo_id INT NOT NULL REFERENCES mantenimiento_insumos(id) ON DELETE CASCADE,
  lote_id INT NOT NULL REFERENCES lotes_insumos(id),
  cantidad NUMERIC(10,2) NOT NULL CHECK (cantidad > 0),
  costo_unitario NUMERIC(14,4), moneda VARCHAR(3)
);
CREATE TABLE IF NOT EXISTS inventario_migraciones (nombre TEXT PRIMARY KEY);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM inventario_migraciones WHERE nombre = 'lotes_saldo_inicial_v1') THEN
    INSERT INTO lotes_insumos (insumo_id, centro_stock_id, cantidad_inicial, cantidad_disponible)
      SELECT insumo_id, centro_stock_id, stock_actual, stock_actual FROM stock_insumos_centros WHERE stock_actual > 0;
    INSERT INTO inventario_migraciones (nombre) VALUES ('lotes_saldo_inicial_v1');
  END IF;
END $$;
ALTER TABLE mantenimientos ADD COLUMN IF NOT EXISTS centro_stock_id VARCHAR(10) REFERENCES centros_stock(id);
UPDATE mantenimientos m SET centro_stock_id = x.centro_stock_id
FROM (SELECT mantenimiento_id, MIN(centro_stock_id) AS centro_stock_id
      FROM movimientos_insumos WHERE mantenimiento_id IS NOT NULL AND centro_stock_id IS NOT NULL
      GROUP BY mantenimiento_id HAVING COUNT(DISTINCT centro_stock_id) = 1) x
WHERE m.id = x.mantenimiento_id AND m.centro_stock_id IS NULL;
COMMIT;
