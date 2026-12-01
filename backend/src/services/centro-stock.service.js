function centroPorBase(base) {
  const nombre = String(base || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toUpperCase();
  if (nombre === 'PERU' || nombre === 'BASE PERU') return 'PERU';
  if (nombre === 'YL' || nombre === 'BASE YL') return 'YL';
  return null;
}

async function centroPorEquipo(client, equipoId) {
  const result = await client.query('SELECT ciudad FROM equipos WHERE id = $1 FOR SHARE', [equipoId]);
  const centro = result.rows.length && centroPorBase(result.rows[0].ciudad);
  if (!centro) throw Object.assign(new Error('El equipo debe tener asignada la base Perú o YL para consumir insumos'), { status: 409 });
  return centro;
}

module.exports = { centroPorBase, centroPorEquipo };
