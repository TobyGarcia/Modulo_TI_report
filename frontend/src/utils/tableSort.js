// Orden de columnas del inventario: se aplica sobre toda la lista, antes de paginar.
const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

const clean = (value) => String(value ?? '').trim();

// Compara por cada par de valores; los vacíos quedan al final en ambos sentidos.
function compareValues(a, b, direction) {
  for (let i = 0; i < a.length; i += 1) {
    const x = clean(a[i]);
    const y = clean(b[i]);
    if (x === y) continue;
    if (!x) return 1;
    if (!y) return -1;
    const result = collator.compare(x, y);
    if (result !== 0) return direction === 'desc' ? -result : result;
  }
  return 0;
}

export function sortRows(rows, columns, sort) {
  const column = sort && columns[sort.key];
  if (!column) return rows;
  return [...rows].sort((a, b) => compareValues(column.values(a), column.values(b), sort.direction));
}

// Clic en una columna: ascendente → descendente → orden original.
export function nextSort(sort, key) {
  if (sort?.key !== key) return { key, direction: 'asc' };
  return sort.direction === 'asc' ? { key, direction: 'desc' } : null;
}
