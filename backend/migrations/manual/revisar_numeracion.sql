-- Solo lectura. Ejecutar antes de numerar los equipos existentes.
SELECT COUNT(*) AS equipos,
       COUNT(*) FILTER (WHERE numero_inventario IS NOT NULL) AS ya_numerados,
       COUNT(*) FILTER (WHERE item BETWEEN 1 AND 999999) AS con_item,
       COUNT(*) FILTER (WHERE item IS NULL) AS sin_item,
       MAX(item) AS item_mayor
FROM equipos;

SELECT item, COUNT(*) AS veces
FROM equipos WHERE item IS NOT NULL
GROUP BY item HAVING COUNT(*) > 1
ORDER BY veces DESC, item;
