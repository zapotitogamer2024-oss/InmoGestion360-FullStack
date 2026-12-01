# Diagrama entidad-relación

```mermaid
erDiagram
  oficinas ||--o{ inmuebles : administra
  oficinas ||--o{ inmuebles : custodia_llaves
  propietarios ||--o{ inmuebles : posee
  inmuebles ||--o{ inmueble_imagenes : muestra
  inmuebles ||--o{ visitas : recibe
  clientes ||--o{ visitas : agenda
  inmuebles ||--o{ contratos : registra
  propietarios ||--o{ contratos : arrienda
  oficinas ||--o{ contratos : gestiona
  arrendatarios ||--o{ contratos : firma
  arrendatarios o|--o| usuarios : autentica
  contratos o|--o{ contratos : renueva
  contratos ||--o{ obligaciones_mensuales : genera
  obligaciones_mensuales ||--o{ pagos : recibe_abonos
  contratos ||--o{ movimientos_garantia : contabiliza
  oficinas {
    int id PK
    text codigo UK
    text nombre
    text direccion
    text ciudad
    text canton
    text telefono
    text correo
    text estado
  }
  propietarios {
    int id PK
    text identificacion UK
    text nombres
    text apellidos
    text telefono
    text correo
    text direccion
    text ciudad
    text estado
  }
  inmuebles {
    int id PK
    text referencia UK
    text titulo
    text tipo
    numeric superficie
    text direccion
    text ciudad
    text canton
    text zona
    text descripcion
    text modalidad
    numeric precio_venta
    numeric precio_alquiler
    int propietario_id FK
    int oficina_id FK
    int oficina_llaves_id FK
    text estado
    int habitaciones
    int banos
    int cocinas
    numeric parcela
    text urbanizacion
    text equipamiento
    int numero_accesos
    text acondicionamiento
  }
  inmueble_imagenes {
    int id PK
    int inmueble_id FK
    text url
    text nombre
    text mime
    boolean principal
    int orden
  }
  clientes {
    int id PK
    text identificacion UK
    text nombres
    text apellidos
    text telefono
    text correo
    text ciudad
    text observaciones
    text estado
  }
  visitas {
    int id PK
    int inmueble_id FK
    int cliente_id FK
    date fecha
    time hora
    text estado
    text observaciones
  }
  arrendatarios {
    int id PK
    text identificacion UK
    text nombres
    text apellidos
    text telefono
    text correo
    text direccion
    text ciudad
    text ocupacion
    text referencias
    text estado
  }
  contratos {
    int id PK
    text codigo UK
    int inmueble_id FK
    int propietario_id FK
    int arrendatario_id FK
    int oficina_id FK
    date fecha_inicio
    date fecha_fin
    numeric canon_mensual
    numeric garantia
    int dia_vencimiento
    text condiciones
    text observaciones
    text estado
    int contrato_origen_id FK
  }
  obligaciones_mensuales {
    int id PK
    int contrato_id FK
    date periodo UK
    date fecha_vencimiento
    numeric valor_mensual
    text observaciones
  }
  pagos {
    int id PK
    int obligacion_id FK
    date fecha_pago
    numeric valor
    text metodo
    text comprobante
    text observaciones
  }
  movimientos_garantia {
    int id PK
    int contrato_id FK
    date fecha
    text tipo
    numeric valor
    text motivo
  }
  usuarios {
    int id PK
    text nombre
    text email UK
    text password_hash
    text rol
    int arrendatario_id FK,UK
    boolean activo
  }
```

Cada tabla incluye `created_at` y `updated_at`. La unicidad de obligaciones es compuesta `(contrato_id, periodo)`. La unicidad de visitas es parcial `(inmueble_id, fecha, hora)` para estados distintos de CANCELADA. La exclusión de contratos usa `(inmueble_id, daterange(fecha_inicio, fecha_fin, '[]'))` cuando ACTIVO. Los saldos y estados de cobro se calculan a partir de las obligaciones y sus movimientos; no son columnas persistidas.
