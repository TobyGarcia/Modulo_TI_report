export const formatInventoryNumber = value => (value ? `ITZ-${String(value).padStart(6, '0')}` : '');
