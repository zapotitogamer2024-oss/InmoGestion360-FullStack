# Referencia de integración

Base local: `http://localhost:3000/api`. Documentación interactiva: `/api/docs`. Importes en USD y fechas `YYYY-MM-DD`. Los `NUMERIC` PostgreSQL pueden devolverse como cadenas decimales; no tratarlos como enteros.

## Autenticación

`POST /auth/login` recibe `{ "email": "correo local", "password": "contraseña local" }` y devuelve `{ "access_token": "JWT", "user": { "id", "nombre", "email", "rol", "arrendatario_id" } }`.

Enviar `Authorization: Bearer <token>` en las demás operaciones. `GET /auth/me` devuelve el usuario vigente. `/health` es público y consulta PostgreSQL. Los hashes de contraseñas no se devuelven.

## Recursos

Los listados devuelven `{ data: [], total, page, limit }`. Los detalles y escrituras devuelven el registro. CRUD: `GET /recurso`, `GET /recurso/:id`, `POST /recurso`, `PATCH /recurso/:id`, `DELETE /recurso/:id`.

Recursos: `inmuebles`, `propietarios`, `oficinas`, `clientes`, `visitas`, `arrendatarios`, `usuarios`. Para las finanzas se usan las operaciones especializadas siguientes. Los cuerpos usan nombres de campos de [database/schema-contract.md](../database/schema-contract.md). Los campos no admitidos son rechazados.

Filtros generales: `q` (texto), `page`, `limit` (hasta 100), `sort`, `order=ASC|DESC`. Cada recurso admite filtros exactos de sus relaciones y estados. Las fechas de negocio admiten `desde` y `hasta` donde corresponda.

Inmuebles admite `ciudad`, `canton`, `zona`, `tipo`, `estado`, `modalidad`, `propietario_id`, `oficina_id`, `oficina_llaves_id`, `precio_min`, `precio_max`, `superficie_min`, `superficie_max`, `habitaciones`, `banos`, `equipamiento` y `urbanizacion`. El rango de precio usa venta si `modalidad=VENTA`; en los demás casos usa alquiler. Los filtros se combinan con AND.

`GET /contratos?proximos=true` limita a contratos activos que vencen en treinta días. `GET /arrendatarios?vencidos=true` devuelve arrendatarios con obligaciones vencidas. Los historiales se consultan por `inmueble_id`, `cliente_id`, `arrendatario_id` o `contrato_id` según recurso.

## Contratos y finanzas

| Método y ruta | Operación |
| --- | --- |
| `POST /contratos` | Crear pendiente con código, participantes, oficina, fechas, canon, garantía y día de vencimiento |
| `PATCH /contratos/:id` | Editar campos permitidos; conserva los valores pactados tras activación o movimientos |
| `POST /contratos/:id/activar` | Activar comprobando disponibilidad y solapamientos |
| `POST /contratos/:id/renovar` | Crear nuevo contrato pendiente, código nuevo y fechas posteriores al original |
| `POST /contratos/:id/finalizar` | Finalizar contrato activo y actualizar disponibilidad |
| `POST /contratos/:id/cancelar` | Cancelar pendiente/activo conservando historial |
| `GET /obligaciones` | Consultar abono, saldo y estado calculados |
| `POST /obligaciones` | Crear período único con `contrato_id`, `periodo`, `fecha_vencimiento`; importe del canon contractual |
| `GET /pagos` | Historial de abonos |
| `POST /pagos` | Registrar `obligacion_id`, `valor`, `metodo`, fecha opcional, comprobante y observaciones |
| `GET /garantias` | Historial de movimientos con saldo por contrato |
| `POST /garantias` | Registrar `contrato_id`, `tipo`, `valor`, `motivo` y fecha opcional |

El estado contractual cambia mediante las acciones; no se escribe libremente desde el cliente. `periodo` es el primer día del mes. Los métodos de pago son `TRANSFERENCIA`, `EFECTIVO`, `TARJETA` y `DEPOSITO`. Los tipos de garantía son `RECEPCION`, `DESCUENTO` y `DEVOLUCION`.

## Imágenes

- `GET /inmuebles/:id/imagenes`: galería.
- `POST /inmuebles/:id/imagenes`: `multipart/form-data`, campo `file`, JPG/PNG/WebP hasta 5 MB. Se validan firma y MIME.
- `PATCH /inmuebles/:id/imagenes/:imageId`: `principal`, `orden` o `nombre`.
- `DELETE /inmuebles/:id/imagenes/:imageId`: elimina referencia y archivo local.

Las URLs locales `/uploads/...` se resuelven contra el origen de la API.

## Dashboard y reportes

`GET /dashboard` devuelve `indicators`, `charts`, `proximos_contratos` y `actividad`. Los ocho conjuntos de gráficos son `ingresos`, `estados`, `contratos_ciudad`, `cobros`, `alquilados_oficina`, `inmuebles_ciudad`, `tipos` y `visitas`, con filas `{ label, value }`.

`GET /reportes?tipo=...` devuelve datos paginados. `GET /reportes/excel?tipo=...` aplica los mismos filtros y genera un archivo `.xlsx` real. `GET /consultas` comparte las consultas avanzadas.

Tipos: `contratos`, `vencimientos`, `ingresos`, `pendientes`, `vencidos`, `historial`, `estado_cuenta`, `garantias`, `oficinas`, `inmuebles`, `visitas`, `ocupacion`. Se combinan filtros de ciudad, oficina, inmueble y arrendatario según las columnas del reporte. Dentro del reporte `inmuebles`, usa `tipo_inmueble=CASA` para filtrar el tipo de propiedad; `tipo` selecciona el reporte. `solo_pendientes=true` limita garantías a saldos por devolver. `ocupacion` calcula días y porcentaje de ocupación dentro de `desde`/`hasta`. El ordenamiento utiliza `sort` y `order` sobre columnas permitidas de cada reporte. Los reportes administrativos requieren rol administrador.

## Errores

`400`: datos inválidos. `401`: sesión inexistente o inválida. `403`: rol no autorizado. `404`: registro inexistente o ajeno al usuario autenticado. `409`: duplicidad, relación protegida, solapamiento o saldo insuficiente. Los errores no incluyen secretos ni SQL interno.
