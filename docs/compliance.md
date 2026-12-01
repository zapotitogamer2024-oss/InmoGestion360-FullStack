# Matriz de cumplimiento funcional

La matriz vincula cada requisito con su implementación y una evidencia que debe comprobarse en ejecución. Los resultados de compilación e integración efectivamente ejecutados se registran en `verification.md` e `integration-results.json`.

| Requisito | Implementación | Evidencia verificable |
| --- | --- | --- |
| Angular 22 standalone y Material/CDK | `frontend/package.json`, componentes y formularios de `frontend/src/app` | `npm.cmd run build`, navegación y formularios |
| NestJS, REST, HttpClient | `backend/src`, `frontend/src/app/api.ts` | Swagger y llamadas HTTP desde Angular |
| PostgreSQL y TypeORM | `backend/src/database/data-source.ts` | Salud, migraciones y conteos en base real |
| Doce tablas, PK/FK/UNIQUE/CHECK | Migración inicial y entidades | Catálogo PostgreSQL y rechazos por restricciones |
| Migraciones reproducibles | `migration:run`, `synchronize: false` | Segunda ejecución no altera el esquema |
| Carga idempotente | `backend/src/database/seed.ts` | Repetir seed conserva conteos |
| Inmuebles: CRUD y referencia única | `/api/inmuebles` y catálogo Angular | Registro, edición, búsqueda y rechazo de duplicados |
| Características y validación por tipo | DTO y validación de inmuebles | Villa sin parcela/urbanización y local sin accesos se rechazan |
| Propietarios y oficinas | CRUD, relaciones de propiedad y custodia | Detalles relacionados y eliminación referenciada bloqueada |
| Clientes y visitas | `/api/clientes`, `/api/visitas` | Programación, reprogramación, cancelación e historial |
| Visita única por inmueble/fecha/hora | Índice único parcial | Duplicada rechazada; cancelación libera horario |
| Arrendatarios y su historial | `/api/arrendatarios/:id` | Detalle con contratos y pagos |
| Contratos y estados | `/api/contratos` y acciones | Crear, activar, renovar, finalizar y cancelar |
| Contratos concurrentes sin superposición | Bloqueo de propiedad y exclusión PostgreSQL | Intentos superpuestos y concurrentes rechazados |
| Canon contractual histórico | Campo `canon_mensual` en contrato | Modificar precio del inmueble no cambia contrato |
| Disponibilidad automática | Transacciones de activación y cierre | Propiedad alquilada al activar y liberada al cerrar |
| Conservación de documentos financieros | Servicio y FKs restrictivas | Eliminación económica rechazada |
| Obligaciones mensuales únicas | `UNIQUE(contrato_id,periodo)` | Segundo registro del mismo período rechazado |
| Múltiples abonos y saldo calculado | `/api/pagos`, consulta agregada de obligaciones | Pago parcial, completo y estado resultante |
| Sin sobrepagos concurrentes | `FOR UPDATE`, trigger y transacción | Dos abonos simultáneos: solo se admite el que cabe en saldo |
| Garantías e historial | `/api/garantias` y movimientos | Recepción, descuento justificado y devoluciones |
| Garantías sin sobregiros | Bloqueo de contrato y trigger | Descuento/devolución excesivo rechazado |
| JWT, bcrypt y roles reales | `backend/src/auth` | Login, 401 sin token y 403 de módulos no autorizados |
| Aislamiento del arrendatario | Filtros de pertenencia en servidor | Consulta de detalle y listados ajenos rechazada o filtrada |
| Protección de secretos | `.gitignore`, archivos locales de credenciales y JWT | Hashes ausentes de respuestas; `.env` sin modificar |
| Catálogo: tarjetas y tabla | Componente de inmuebles | Filtros combinados, paginación y ordenamiento |
| Detalle, galería y alternativa | Detalle de inmueble y assets | Fotografías, ficha y fallback |
| Imágenes persistentes | Endpoint multipart y carpeta uploads | Subir, actualizar, borrar y volver a consultar |
| Dashboard real | `/api/dashboard` | Cambios en indicadores después de registrar operaciones |
| Ocho gráficos | Chart.js y agregados PostgreSQL | Ingresos, estados, contratos/ciudad, cobrado/pendiente, oficinas, ciudades, tipos y visitas |
| Consultas avanzadas | Filtros parametrizados y reportes | Ciudad/precio/tipo/superficie, vencimientos, saldos, ocupación e historial |
| Reportes filtrables | `/api/reportes` | Resultados según tipo, período y relaciones |
| Exportación Excel real | `/api/reportes/excel` | Archivo XLSX con contenido y tipo MIME correcto |
| Ficha imprimible | Detalle de inmueble | Vista de impresión con información e historial |
| Validación y errores | ValidationPipe, DTO y filtro HTTP | Datos inválidos devuelven 400/409 con mensaje |
| CORS local, Swagger y salud | Configuración NestJS | Origen local, `/api/docs`, `/api/health` |
| Datos ficticios ecuatorianos | Seed de Machala, Pasaje, Santa Rosa, Cuenca, Loja y otras ciudades | Conteos reales y diversidad de estados |
| Documentación completa | README, diagramas, decisiones, Postman y sustentación | Archivos en `docs/` y `database/` |
| Git local | `.git` y `.gitignore` | Estado local; no publicación remota |

## Cantidades de carga inicial

El seed inicial genera 25 inmuebles, 10 propietarios, 5 oficinas, 15 arrendatarios, 20 contratos, 120 obligaciones, 90 pagos, 20 visitas y 6 usuarios, además de clientes, imágenes y garantías. Las pruebas de integración agregan registros ficticios `QA`; los conteos finales pueden ser mayores.
