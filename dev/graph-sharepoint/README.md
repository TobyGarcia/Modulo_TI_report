# Prueba aislada de Microsoft Graph y SharePoint

Este directorio permite verificar, en modo de solo lectura, la identidad de una
aplicación y su acceso a un sitio de **pruebas** de SharePoint. No configura el
servidor productivo, no crea archivos en SharePoint y no requiere dependencias
de npm. Se necesita Node.js 22 o posterior y conectividad HTTPS saliente.

## Preparación en Microsoft 365

1. Seleccionar un sitio y biblioteca de pruebas, separados de producción.
2. Un administrador registra una aplicación de desarrollo en Microsoft Entra y
   concede consentimiento de administrador al permiso de aplicación
   `Sites.Selected` de Microsoft Graph.
3. El administrador asigna explícitamente a esa aplicación acceso al sitio de
   pruebas. El consentimiento de `Sites.Selected` por sí solo no lo asigna.
4. Crear una credencial de desarrollo, con vencimiento y custodia adecuados.
   Nunca guardar credenciales en Git ni pegarlas en un chat.

## Ejecución

En una carpeta privada del entorno de desarrollo, copiar `.env.example` a
`.env`, restringir permisos de acceso, configurar los cuatro valores y ejecutar:

```sh
node comprobar.mjs
```

El script autentica la aplicación mediante el flujo de credenciales de cliente,
consulta el sitio y enumera las bibliotecas visibles. No escribe archivos. Un
resultado correcto no verifica permisos de escritura, vista previa, flujos de
negocio ni el despliegue; eso requiere una prueba independiente autorizada.
Para un despliegue permanente, evaluar certificados o una identidad sin
secretos en lugar de depender de un secreto de aplicación.

El endpoint de vista previa de Graph produce URLs temporales que actúan con los
permisos de la identidad que las solicita. No entregar URLs obtenidas con una
identidad de escritura a usuarios de solo lectura. Definir la autorización y el
mecanismo de entrega de archivos en el backend antes de implementarlos.
