// Estas operaciones deben ejecutarse dentro de la transacción del mantenimiento.
async function consumir(client, mantenimientoId, insumoId, centro, cantidad, usuarioId) {
  if (!Number.isFinite(cantidad) || cantidad <= 0 || Math.abs(cantidad * 100 - Math.round(cantidad * 100)) > 0.000001) throw Object.assign(new Error('Cantidad inválida: máximo dos decimales'), { status: 400 });
  const insumo = await client.query('SELECT unidad_medida FROM insumos WHERE id = $1', [insumoId]);
  if (!insumo.rowCount) throw Object.assign(new Error('Insumo no encontrado'), { status: 400 });
  if (/^(pza|pieza|piezas|unidad|unidades)$/i.test(String(insumo.rows[0].unidad_medida || '').trim()) && !Number.isInteger(cantidad)) throw Object.assign(new Error('Las piezas deben consumirse en unidades enteras'), { status: 400 });
  const stock = await client.query('UPDATE stock_insumos_centros SET stock_actual = stock_actual - $1, updated_at = CURRENT_TIMESTAMP WHERE insumo_id = $2 AND centro_stock_id = $3 AND stock_actual >= $1 RETURNING stock_actual', [cantidad, insumoId, centro]);
  if (!stock.rowCount) throw Object.assign(new Error('Stock insuficiente o insumo sin centro de stock'), { status: 409 });
  const lotes = await client.query('SELECT id, cantidad_disponible, costo_unitario, moneda FROM lotes_insumos WHERE insumo_id = $1 AND centro_stock_id = $2 AND cantidad_disponible > 0 ORDER BY created_at, id FOR UPDATE', [insumoId, centro]);
  let pendiente = Math.round(cantidad * 100);
  const linea = await client.query('INSERT INTO mantenimiento_insumos (mantenimiento_id, insumo_id, cantidad) VALUES ($1, $2, $3) RETURNING id', [mantenimientoId, insumoId, cantidad]);
  for (const lote of lotes.rows) {
    const unidades = Math.min(pendiente, Math.round(Number(lote.cantidad_disponible) * 100));
    if (!unidades) continue;
    await client.query('UPDATE lotes_insumos SET cantidad_disponible = cantidad_disponible - $1 WHERE id = $2', [unidades / 100, lote.id]);
    await client.query('INSERT INTO consumo_lotes (mantenimiento_insumo_id, lote_id, cantidad, costo_unitario, moneda) VALUES ($1, $2, $3, $4, $5)', [linea.rows[0].id, lote.id, unidades / 100, lote.costo_unitario, lote.moneda]);
    pendiente -= unidades;
    if (!pendiente) break;
  }
  if (pendiente) throw Object.assign(new Error('El saldo no coincide con los lotes disponibles; requiere conciliación'), { status: 409 });
  await client.query("INSERT INTO movimientos_insumos (insumo_id, centro_stock_id, tipo_movimiento, cantidad, mantenimiento_id, usuario_id, motivo) VALUES ($1, $2, 'salida_mantenimiento', $3, $4, $5, $6)", [insumoId, centro, cantidad, mantenimientoId, usuarioId, `Consumo en mantenimiento #${mantenimientoId}`]);
}

async function devolver(client, mantenimientoId, insumoId, centro, cantidad, usuarioId) {
  // El saldo se bloquea antes que los lotes, igual que en consumir, para evitar interbloqueos.
  const stock = await client.query('UPDATE stock_insumos_centros SET stock_actual = stock_actual + $1, updated_at = CURRENT_TIMESTAMP WHERE insumo_id = $2 AND centro_stock_id = $3 RETURNING stock_actual', [cantidad, insumoId, centro]);
  if (!stock.rowCount) throw Object.assign(new Error('No existe stock para el centro original'), { status: 409 });
  const lineas = await client.query('SELECT id, cantidad FROM mantenimiento_insumos WHERE mantenimiento_id = $1 AND insumo_id = $2 ORDER BY id DESC FOR UPDATE', [mantenimientoId, insumoId]);
  let pendiente = Math.round(cantidad * 100);
  for (const linea of lineas.rows) {
    const lotes = await client.query('SELECT id, lote_id, cantidad FROM consumo_lotes WHERE mantenimiento_insumo_id = $1 ORDER BY id DESC FOR UPDATE', [linea.id]);
    let devueltoLinea = 0;
    for (const lote of lotes.rows) {
      const unidades = Math.min(pendiente, Math.round(Number(lote.cantidad) * 100));
      if (!unidades) continue;
      await client.query('UPDATE lotes_insumos SET cantidad_disponible = cantidad_disponible + $1 WHERE id = $2', [unidades / 100, lote.lote_id]);
      if (unidades === Math.round(Number(lote.cantidad) * 100)) await client.query('DELETE FROM consumo_lotes WHERE id = $1', [lote.id]);
      else await client.query('UPDATE consumo_lotes SET cantidad = cantidad - $1 WHERE id = $2', [unidades / 100, lote.id]);
      pendiente -= unidades;
      devueltoLinea += unidades;
      if (!pendiente) break;
    }
    if (devueltoLinea === Math.round(Number(linea.cantidad) * 100)) await client.query('DELETE FROM mantenimiento_insumos WHERE id = $1', [linea.id]);
    else if (devueltoLinea) await client.query('UPDATE mantenimiento_insumos SET cantidad = cantidad - $1 WHERE id = $2', [devueltoLinea / 100, linea.id]);
    if (!pendiente) break;
  }
  if (pendiente) throw Object.assign(new Error('Consumo histórico sin trazabilidad de lote; requiere conciliación'), { status: 409 });
  await client.query("INSERT INTO movimientos_insumos (insumo_id, centro_stock_id, tipo_movimiento, cantidad, mantenimiento_id, usuario_id, motivo) VALUES ($1, $2, 'entrada', $3, $4, $5, $6)", [insumoId, centro, cantidad, mantenimientoId, usuarioId, `Devolución de mantenimiento #${mantenimientoId}`]);
}

module.exports = { consumir, devolver };
