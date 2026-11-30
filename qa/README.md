# QA del entorno de pruebas

El workflow `.github/workflows/qa.yml` compila el frontend en cada PR y push a `main`. En GitHub, abre Actions > QA de desarrollo y Render > Run workflow después de que termine el despliegue de Render. El trabajo genera el artefacto `reporte-qa-render` y falla si una comprobación falla. También se puede ejecutar con `node qa/smoke.mjs` (Node 22 o superior).

Las comprobaciones consultan `/health`, el HTML del frontend y la protección de `/api/auth/me`, y envían una solicitud de login vacía para comprobar su validación. No crean ni borran registros. El destino está fijado en el script para evitar apuntar accidentalmente a AWS. `/health` no comprueba la base de datos; un resultado positivo tampoco valida que las funciones autenticadas estén operativas.

Este workflow es una base automatizada, no incluye agentes de IA ni correcciones automáticas. Para completar ese ciclo hace falta elegir y configurar un ejecutor de agentes, sus permisos y credenciales, y agregar pruebas autenticadas con una cuenta exclusiva de QA y datos de prueba identificables. Una corrección debe incluir una prueba de regresión y revisión antes de integrarse.

La ejecución manual no verifica que Render tenga desplegado el mismo commit que GitHub. Espera a que finalice el despliegue y confirma su versión antes de interpretar el resultado como validación de ese cambio.
