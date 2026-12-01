# Contrato de datos

Todas las claves primarias son `id` enteros generados. Las tablas tienen `created_at` y `updated_at` timestamptz. Los valores monetarios son numeric(12,2); PostgreSQL/TypeORM los devuelve como cadenas decimales. Las fechas de negocio son `date` en formato YYYY-MM-DD.

- `oficinas`: codigo UNIQUE, nombre, direccion, ciudad, canton, telefono, correo, estado (ACTIVO/INACTIVO).
- `propietarios`: identificacion UNIQUE, nombres, apellidos, telefono, correo, direccion, ciudad, estado.
- `inmuebles`: referencia UNIQUE, titulo, tipo (CASA/DEPARTAMENTO/VILLA/LOCAL_COMERCIAL/OFICINA), superficie, direccion, ciudad, canton, zona, descripcion, modalidad (VENTA/ALQUILER/AMBAS), precio_venta nullable, precio_alquiler nullable, propietario_id, oficina_id, oficina_llaves_id, estado (DISPONIBLE/RESERVADO/ALQUILADO/VENDIDO/MANTENIMIENTO), habitaciones, banos, cocinas, parcela, urbanizacion, equipamiento, numero_accesos, acondicionamiento.
- `inmueble_imagenes`: inmueble_id, url, nombre, mime, principal boolean, orden integer.
- `clientes`: identificacion UNIQUE, nombres, apellidos, telefono, correo, ciudad, observaciones, estado.
- `visitas`: inmueble_id, cliente_id, fecha date, hora time, estado (PROGRAMADA/REALIZADA/CANCELADA), observaciones. UNIQUE parcial sobre inmueble_id/fecha/hora cuando estado <> CANCELADA.
- `arrendatarios`: identificacion UNIQUE, nombres, apellidos, telefono, correo, direccion, ciudad, ocupacion, referencias, estado.
- `contratos`: codigo UNIQUE, inmueble_id, propietario_id, arrendatario_id, oficina_id, fecha_inicio, fecha_fin, canon_mensual, garantia, dia_vencimiento (1..28), condiciones, observaciones, estado (PENDIENTE/ACTIVO/FINALIZADO/CANCELADO), contrato_origen_id nullable. EXCLUDE por inmueble_id/rango inclusivo de fechas para ACTIVO.
- `obligaciones_mensuales`: contrato_id, periodo (primer día de mes date), fecha_vencimiento, valor_mensual, observaciones. UNIQUE(contrato_id,periodo). Abono/saldo/estado se calculan agregando pagos.
- `pagos`: obligacion_id, fecha_pago date, valor numeric, metodo (TRANSFERENCIA/EFECTIVO/TARJETA/DEPOSITO), comprobante, observaciones.
- `movimientos_garantia`: contrato_id, fecha date, tipo (RECEPCION/DESCUENTO/DEVOLUCION), valor numeric, motivo.
- `usuarios`: nombre, email UNIQUE, password_hash (select:false), rol (ADMINISTRADOR/AGENTE/ARRENDATARIO), arrendatario_id nullable UNIQUE, activo boolean. Rol ARRENDATARIO exige arrendatario_id.

Los recibos no superan el canon de la obligación: trigger bloquea la obligación y suma los movimientos. Los movimientos de garantía bloquean el contrato y no permiten saldo negativo ni recepción superior a la garantía pactada. Las FKs usan RESTRICT salvo imágenes CASCADE. Las operaciones financieras deben seguir dentro de transacciones de servicio.

Exportación TypeORM: `AppDataSource` como único export de instancia desde backend/src/database/data-source.ts (el CLI rechaza exportaciones duplicadas). `entities` desde entities.ts. Migración y seed se ejecutan con tsx.
