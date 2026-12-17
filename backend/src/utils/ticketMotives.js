const catalog = require('../../../shared/ticket-motives.json');

const clean = value => String(value == null ? '' : value).trim();
const key = value => clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const findByIdOrLabel = (items, value) => items.find(item => item.id === clean(value) || key(item.label) === key(value));

function validateTicketMotive(input = {}, text) {
  const raw = input.motivo && typeof input.motivo === 'object' ? input.motivo : {};
  const hasStructured = input.motivo_grupo != null || input.motivo_opcion != null || input.motivo != null;
  if (!hasStructured) {
    const legacyTitle = text(input.titulo, 'Motivo', 3, 180);
    return { structured: false, title: legacyTitle, group: '', option: '', other: '', observations: '', category: 'Solicitud de servicio' };
  }
  const group = findByIdOrLabel(catalog, input.motivo_grupo ?? raw.grupo);
  if (!group) throw Object.assign(new Error('Selecciona un grupo de motivo válido.'), { status: 400 });
  const option = findByIdOrLabel(group.options, input.motivo_opcion ?? raw.opcion ?? (typeof input.motivo === 'string' ? input.motivo : ''));
  if (!option) throw Object.assign(new Error('Selecciona un motivo válido.'), { status: 400 });
  const other = option.requiresDetail ? text(input.motivo_otro ?? raw.otro, 'Otros / motivo registrado', 3, 1000) : '';
  const observationsValue = input.observaciones ?? input.observaciones_solicitante ?? raw.observaciones ?? '';
  const observations = observationsValue === '' || observationsValue == null ? '' : text(observationsValue, 'Observaciones', 1, 12000);
  const category = `${group.label} · ${option.label}`;
  const title = `${category}${other ? `: ${other}` : ''}`.slice(0, 180);
  return { structured: true, group: group.label, groupId: group.id, position: group.position, option: option.label, optionId: option.id, requiresDetail: !!option.requiresDetail, other, observations, category, title };
}

function catalogForPdf() { return catalog; }

module.exports = { catalogForPdf, validateTicketMotive, key };
