// Jornada definida para el tablero: lunes a viernes, de 08:00 a 17:00,
// según la zona horaria del navegador. Los días festivos no se excluyen.
export function businessMinutes(from, to = new Date()) {
  if (!from || !to) return null;
  const cursor = new Date(from);
  const end = new Date(to);
  if (Number.isNaN(cursor.getTime()) || Number.isNaN(end.getTime())) return null;
  let total = 0;
  while (cursor < end) {
    const open = new Date(cursor); open.setHours(8, 0, 0, 0);
    const close = new Date(cursor); close.setHours(17, 0, 0, 0);
    const start = new Date(Math.max(cursor, open));
    const finish = new Date(Math.min(end, close));
    if (cursor.getDay() !== 0 && cursor.getDay() !== 6 && finish > start) total += (finish - start) / 60000;
    cursor.setDate(cursor.getDate() + 1); cursor.setHours(0, 0, 0, 0);
  }
  return Math.floor(total);
}

export function stateStart(ticket) {
  if (ticket.estado === 'asignado') return ticket.fecha_asignado || null;
  if (ticket.estado === 'abierto') return ticket.fecha_abierto || null;
  if (ticket.estado === 'en_proceso') return ticket.fecha_inicio_atencion || null;
  if (ticket.estado === 'nuevo') return ticket.created_at || null;
  return null;
}
