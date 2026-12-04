// Preserve the stored states for API actions and timings; group equivalent
// stages only when presenting the helpdesk workflow.
export function ticketBoardState(state) {
  if (state === 'abierto') return 'asignado';
  if (state === 'resuelto') return 'cerrado';
  return state;
}

export function ticketBoardLabel(state) {
  const grouped = ticketBoardState(state);
  return ({ nuevo: 'Nuevo', asignado: 'Asignado', en_proceso: 'En progreso', cerrado: 'Cerrado' })[grouped]
    || String(grouped || '').replaceAll('_', ' ');
}
