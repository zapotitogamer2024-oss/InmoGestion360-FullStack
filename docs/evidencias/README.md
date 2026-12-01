# Evidencias reales — 1 de diciembre de 2026

Capturas obtenidas con Playwright 1.65.1 y el Microsoft Edge 158.0.4370.45 instalado, sobre el frontend y la API locales en funcionamiento. Viewport 1440×1000; las páginas extensas usan captura de página completa. No se generaron ni editaron imágenes del sistema.

| Archivo | Pantalla real |
| --- | --- |
| [01-dashboard.png](01-dashboard.png) | Resumen administrativo con indicadores y ocho gráficos |
| [02-catalogo.png](02-catalogo.png) | Catálogo en tarjetas, búsqueda `INM-` y fotografías cargadas |
| [03-inmuebles.png](03-inmuebles.png) | Catálogo alternado a la vista de tabla |
| [04-arrendatarios.png](04-arrendatarios.png) | Listado de arrendatarios |
| [05-contratos.png](05-contratos.png) | Listado de contratos y estados |
| [06-pagos.png](06-pagos.png) | Historial de pagos |
| [07-garantias.png](07-garantias.png) | Movimientos de garantía y saldos |
| [08-consultas.png](08-consultas.png) | Consulta avanzada de ocupación con período aplicado en Reportes |
| [09-reportes.png](09-reportes.png) | Reporte de ingresos con exportación Excel comprobada |
| [10-swagger.png](10-swagger.png) | Swagger real servido por NestJS |
| [11-pruebas.png](11-pruebas.png) | Informe de la ejecución real de Newman: 62 solicitudes y 62 aserciones, 0 fallos |

La última captura presenta [11-pruebas.html](11-pruebas.html), generado exclusivamente desde [newman-results.json](../newman-results.json). Es un informe de pruebas, no una imitación de la interfaz de Postman.

Las URL, fechas y huellas SHA256 de las imágenes se registran en [browser-results.json](../browser-results.json). La verificación de todos los archivos está en [evidence-manifest.json](evidence-manifest.json).

## Archivos Excel originales

- [ingresos-mes-actual.xlsx](ingresos-mes-actual.xlsx): 7 filas de diciembre de 2026, USD 1.500,00.
- [ingresos-verificado.xlsx](ingresos-verificado.xlsx): 7 filas filtradas por arrendatario, USD 4.200,00.

Se conservaron los bytes de la descarga, sin reexportar ni modificar libros. Su contenido coincide con la API JSON, y las celdas monetarias son numéricas. Detalles, filtros y SHA256 en [excel-results.json](../excel-results.json).
