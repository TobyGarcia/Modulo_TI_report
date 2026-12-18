export function buildTicketSubmission(form, selectedPerson) {
  if (form.para !== 'other') {
    return { ...form, beneficiario_oid: '', beneficiario_empleado_id: '' };
  }

  if (!selectedPerson) {
    throw new Error('Selecciona una persona del directorio.');
  }

  const objectId = String(selectedPerson.object_id || '').trim();
  const employeeId = selectedPerson.empleado_id;
  if (!objectId && !employeeId) {
    throw new Error('La persona seleccionada no tiene un identificador válido. Vuelve a buscarla.');
  }

  return {
    ...form,
    beneficiario_oid: objectId,
    beneficiario_empleado_id: objectId ? '' : String(employeeId)
  };
}
