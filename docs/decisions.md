# Decisiones técnicas y diseño

## Arquitectura

Angular y NestJS tienen instalaciones y lockfiles independientes. Angular utiliza componentes standalone, formularios reactivos, HttpClient, Material/CDK y Chart.js. NestJS expone JSON bajo `/api`, valida entradas, aplica guards y controla las transacciones. PostgreSQL es la fuente de verdad. No se usa almacenamiento del navegador como base de datos.

NestJS separa DatabaseModule, AuthModule, ResourcesModule, FinanceModule, AnalyticsModule e ImagesModule. ResourcesRepository encapsula las escrituras genéricas y acepta EntityManager para participar en las transacciones del servicio.

TypeORM ejecuta migraciones explícitas y administra la conexión. Las consultas parametrizadas permiten calcular agregados y aplicar bloqueos PostgreSQL sin cargar colecciones completas en memoria. `synchronize: false` evita alterar el esquema al iniciar la API. Las relaciones y restricciones permanecen en la base además de validarse en servicios.

## Dinero, períodos y concurrencia

Los importes utilizan `NUMERIC(12,2)`; los cálculos transaccionales y las restricciones impiden saldos negativos. Una obligación pertenece a un contrato y un período mensual único. El saldo y su estado se derivan de la suma de pagos. El canon contractual se captura al registrar el contrato.

La activación bloquea la propiedad correspondiente y comprueba disponibilidad y fechas. Una exclusión PostgreSQL impide superponer rangos inclusivos de contratos activos, incluso con solicitudes concurrentes. Por ser rangos inclusivos, una renovación debe empezar después del último día del contrato anterior.

Los abonos bloquean la obligación; los movimientos de garantía bloquean el contrato. Los triggers de la migración refuerzan estos controles al escribir directamente en la base. No se eliminan contratos con movimientos económicos, y las relaciones protegidas impiden borrar personas u oficinas aún referenciadas.

Las fechas contractuales y los períodos son fechas de calendario; los registros de auditoría usan `timestamptz`. La conexión usa `America/Guayaquil`, las fechas de negocio predeterminadas usan `CURRENT_DATE` y los DATE se leen como cadenas de calendario. Esto evita registrar un pago con la fecha del día siguiente cuando UTC ya cambió de día. La carga inicial toma la fecha de ejecución para distribuir operaciones recientes y vencimientos útiles.

## Seguridad

Las contraseñas se almacenan mediante bcrypt y los hashes se excluyen de las respuestas. JWT tiene vencimiento y firma con secreto local; cada solicitud autenticada verifica el usuario vigente. Los roles se verifican en el servidor. Los identificadores de arrendatarios se obtienen del usuario autenticado, nunca del cuerpo enviado por el cliente.

El rol AGENTE tiene permisos explícitos sobre gestión comercial. El ARRENDATARIO solo consulta filas relacionadas con su registro. La interfaz oculta las opciones no autorizadas, pero la restricción efectiva reside en los guards y filtros del backend.

La API restringe CORS al origen local configurado. Las imágenes se validan por tipo y tamaño; su persistencia es local. La subida usa nombres generados en el servidor. Excel se genera en el backend con los mismos permisos y filtros aplicados a los datos.

Los archivos `.env`, secretos JWT, contraseñas de demostración, subidas y logs están excluidos de Git. El ejemplo de configuración contiene nombres de variables y marcadores, nunca credenciales reales.

## Interfaz

Las referencias visuales se adaptan a una consola administrativa en español: navegación lateral, superficie gris clara, tarjetas blancas, tipografía oscura y acentos azules y verdes. Las etiquetas distinguen estados y no dependen solo del color. Los formularios muestran errores, los listados ofrecen estados vacíos y se informa del resultado de las operaciones mediante notificaciones.

Las fotografías del catálogo complementan los datos de la propiedad; ante un fallo se muestra una imagen alternativa. La ficha imprimible concentra datos generales, propietario, oficinas, características e historial de visitas.
