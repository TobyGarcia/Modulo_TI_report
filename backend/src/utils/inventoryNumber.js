const formatInventoryNumber = value => (value ? `ITZ-${String(value).padStart(6, '0')}` : '');

// "ITZ-000123", "itz123" o "000123" -> 123. Otro texto -> null.
function parseInventoryNumber(text) {
  const match = /^\s*(?:ITZ-?)?0*([1-9]\d{0,8})\s*$/i.exec(String(text || ''));
  return match ? Number(match[1]) : null;
}

module.exports = { formatInventoryNumber, parseInventoryNumber };
