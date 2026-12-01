# Verificación ejecutada

## Actualización: 1 de diciembre de 2026

Verificación sobre el sistema existente, sin reconstrucción ni cambios en funcionalidades de Angular/NestJS. API real en `http://localhost:3000` y frontend real en `http://localhost:4200`. Las marcas de tiempo de los archivos JSON están en UTC; las fechas de negocio usan `America/Guayaquil`.

| Verificación nueva | Resultado real | Evidencia |
| --- | --- | --- |
| Newman 6.2.3, colección original | 54 solicitudes, 0 aserciones registradas, 1 fallo | `newman-initial-results.json` |
| Newman 6.2.3, colección corregida | **62 solicitudes, 62 aserciones aprobadas, 0 fallos** | `newman-results.json` |
| Playwright 1.65.1 + Microsoft Edge 158.0.4370.45 | **11 capturas auténticas y 14 comprobaciones aprobadas** | `browser-results.json` y `evidencias/` |
| JavaScript, consola, HTTP y solicitudes de navegador | 0 errores en la ejecución final | `browser-results.json` |
| ExcelJS, XLSX original descargado | **23 comprobaciones aprobadas, 0 fallos** | `excel-results.json` y dos XLSX en `evidencias/` |
| Protección de archivos en Git | 28/28 comprobaciones aprobadas | `git-audit.json` |
| Conservación de filas anteriores, doce tablas | Sin IDs eliminados ni filas modificadas | `data-preservation-results.json` |

### Correcciones de la colección

Las comprobaciones originales ejecutaban `pm.expect` fuera de `pm.test`; Newman no las contaba como aserciones con nombre. El caso de datos ajenos usaba el token administrativo: la respuesta 200 era correcta para ese rol y fallaba la expectativa de rechazo. Se envolvieron las comprobaciones en `pm.test` y se añadieron sesiones específicas de arrendatario y agente, con token usado exclusivamente en memoria. El caso de contrato ajeno ahora obtiene 404 con la sesión del arrendatario.

Se precisaron los códigos esperados: 401 sin autenticación, 403 por rol, 404 para contrato ajeno, 409 para sobrepago/duplicidad/garantía insuficiente y 400 para importe negativo. Se añadieron casos de activación de contratos superpuestos, consulta exclusiva de contratos propios, intento de ampliar el acceso con un identificador ajeno y restricciones del agente. Las fechas se calculan respecto a Ecuador y las referencias usan un identificador único por ejecución.

`scripts/run-newman.mjs` invoca el motor real de Newman como biblioteca Node, sin reporters que vuelquen cuerpos o entornos. El JSON guardado selecciona únicamente nombres de pruebas, rutas, estados HTTP, tiempos, contadores y errores redactados. La colección y el informe registran su SHA256 para comprobar que corresponden a la misma versión. No se imprimieron ni guardaron contraseñas o tokens en los informes.

### Capturas auténticas

Las once imágenes solicitadas se guardaron con sus nombres exactos en [evidencias/](evidencias/README.md). Playwright inició sesión por el formulario real, comprobó los ocho gráficos mediante sus canvas renderizados, realizó una búsqueda de catálogo, alternó a tabla, visitó los módulos y aplicó filtros de ocupación desde la interfaz. También inició una descarga real de Excel y abrió Swagger. Se esperó la carga de imágenes antes de capturar.

`08-consultas.png` muestra la consulta avanzada de ocupación dentro del módulo existente de Reportes; no se creó una ruta nueva. `11-pruebas.png` es la captura del informe HTML generado a partir de la ejecución real de Newman; no pretende representar una ventana de Postman. No se dibujaron, editaron ni simularon pantallas. Cada PNG tiene URL de origen, fecha, tamaño y SHA256 en `browser-results.json`.

### Excel y conservación de datos

Después de Newman se descargó y abrió el reporte de ingresos de diciembre de 2026: **7 filas y USD 1.500,00**, con coincidencia íntegra frente a JSON. Un segundo reporte, filtrado por un arrendatario con movimientos, tuvo **7 filas y USD 4.200,00**. Los valores se comprobaron al centavo y como celdas numéricas en ExcelJS y en el XML interno; se validaron estructura ZIP/OpenXML y CRC. Los XLSX se guardaron con los bytes originales de la descarga.

El snapshot previo registró IDs y SHA256 de filas, sin `password_hash`, en `.local/`. La comparación posterior confirmó que ninguna fila preexistente de las doce tablas se eliminó o modificó. Las dos ejecuciones de Newman agregaron fixtures QA; cada una eliminó únicamente el cliente independiente creado en esa misma ejecución. No se ejecutaron migraciones, seed ni borrados de datos existentes durante esta revisión.

La auditoría local de Git revisó índice, referencias, reflog y todos los objetos, incluidos inalcanzables. El repositorio tiene **0 archivos versionados, 0 archivos preparados, 0 commits, 0 objetos y 0 remotos**; por tanto, todavía no hay un historial con cambios publicados que revisar. Se reforzó `.gitignore` para variantes de credenciales y JWT, temporales, reportes crudos Newman, autenticación de Playwright y HAR. No se detectaron secretos locales ni patrones de tokens en los archivos revisados. Esta revisión no demuestra la ausencia absoluta de secretos desconocidos; los resultados y su alcance figuran en `git-audit.json`. No se publicó, confirmó ni reescribió el repositorio.

## Verificación anterior: 30 de noviembre de 2026

## Entorno y compilación

- Node.js real: 24.21.0; npm: 11.19.0; Git: 2.56.1.windows.1.
- Angular, Material y CDK instalados: 22.3.0; TypeScript frontend: 6.0.3; Chart.js: 4.6.2.
- NestJS instalado: 11.2.12; TypeORM: 0.3.31; PostgreSQL local: 18.
- Dependencias separadas y dos `package-lock.json`; instalación sin `--force` y sin `--legacy-peer-deps`.
- Backend `npm.cmd run build`: aprobado. Arranque compilado con `npm.cmd start`: aprobado en puerto3000.
- Backend `npm.cmd run start:dev`: arranque verificado en un puerto temporal usando ts-node; proceso temporal detenido.
- Frontend `npm.cmd run build`: aprobado en la revisión final, sin errores ni advertencias; paquete inicial1,32MB (transferencia estimada285KB). Servidor Angular responde HTTP200 en puerto4200.
- Swagger `/api/docs` y esquema OpenAPI `/api/docs-json`: HTTP200.

## Resultados automatizados

| Comando | Resultado | Evidencia |
| --- | --- | --- |
| `node database/verify.mjs` | 22 comprobaciones aprobadas | `database/verification-results.json` |
| `node scripts/integration.mjs` | 29 pruebas aprobadas, 0 fallidas | `docs/integration-results.json` |
| `node scripts/read-checks.mjs` | 21 pruebas aprobadas, 0 fallidas | `docs/read-check-results.json` |
| Detener API, iniciar API y ejecutar `node scripts/persistence-check.mjs` | Persistencia comprobada | `docs/persistence-results.json` |

Las 72 comprobaciones de las tres primeras suites cubren restricciones PostgreSQL, autenticación de tres roles, ausencia de hashes en respuestas, aislamiento de arrendatarios, permisos indirectos del agente, CRUD, pagos, garantías, concurrencia, reportes y exportación. La prueba adicional de reinicio confirmó que el inmueble, el contrato, los pagos y el saldo de garantía seguían disponibles.

La suite de integración crea un inmueble y arrendatario; activa un contrato; intenta un solapamiento; realiza dos activaciones concurrentes; verifica el canon histórico y una edición parcial; rechaza períodos duplicados; registra pago parcial y completo; compite por el mismo saldo; recibe y devuelve garantías; sube, actualiza y elimina una imagen; rechaza imágenes falsas; programa y cancela visitas; renueva y cierra contratos; verifica que el dashboard cambie y descarga XLSX.

La suite de lectura consulta los doce reportes, comprueba filtros y ordenamiento, compara el total de inmuebles con su gráfico, comprueba las seis mensualidades de ingresos y abre el Excel con ExcelJS para verificar que el importe es una celda numérica.

## Datos y conservación

Las dos migraciones están aplicadas; la ejecución final de `npm.cmd run migration:run` confirmó `No migrations are pending`. El seed fue ejecutado dos veces y conservó los mismos conteos iniciales: 25 inmuebles, 10 propietarios, 5 oficinas, 15 arrendatarios, 20 contratos, 120 obligaciones, 90 pagos, 20 visitas, 12 clientes, 75 imágenes, 25 movimientos de garantía y 6 usuarios.

Después de las pruebas hay registros ficticios adicionales `QA`, conservados para comprobar persistencia. El conteo real posterior figura en `database/verification-results.json`.

El SHA256 del `.env` al inicio y después de las pruebas coincide; no se sobrescribió. Git confirma que `.env`, las contraseñas de demostración, el secreto JWT y las subidas están ignorados. No se publicó ningún repositorio remoto.

## Comprobación visual anterior y resolución

El 30 de noviembre no se pudo inspeccionar la aplicación mediante los controladores disponibles: devolvieron `Computer Use native pipe is unavailable`. Ese límite se resolvió en la actualización del 1 de diciembre usando Playwright explícitamente solicitado por el usuario. Las capturas y resultados de esa ejecución constan al principio de este documento.

La entrega anterior de la colección fue únicamente JSON. La revisión del 1 de diciembre sí la ejecutó con Newman; no fue necesario usar la aplicación Postman.
