# Diagramas InmoGestión 360

## Arquitectura

```mermaid
flowchart LR
    U[Administrador / Agente / Arrendatario] --> UI[Angular 22 standalone\nMaterial + CDK + Chart.js]
    UI -->|HttpClient JSON + JWT| API[NestJS localhost:3000/api]
    API --> G[Guards JWT + roles + pertenencia]
    G --> V[DTO + ValidationPipe]
    V --> S[Servicios de negocio\ntransacciones y bloqueos]
    S --> ORM[TypeORM\nsynchronize: false]
    ORM --> DB[(PostgreSQL 18\ninmogestion360)]
    M[Migraciones y seed idempotente] --> ORM
    S --> F[uploads persistentes\nimágenes validadas]
    S --> X[Reportes Excel]
    API --> SW[Swagger /api/docs]
```

## Diagrama entidad relación

```mermaid
erDiagram
    oficinas ||--o{ inmuebles : responsable
    oficinas ||--o{ inmuebles : custodia_llaves
    propietarios ||--o{ inmuebles : posee
    inmuebles ||--o{ inmueble_imagenes : muestra
    inmuebles ||--o{ visitas : recibe
    clientes ||--o{ visitas : solicita
    inmuebles ||--o{ contratos : historial
    propietarios ||--o{ contratos : arrienda
    oficinas ||--o{ contratos : gestiona
    arrendatarios ||--o{ contratos : firma
    arrendatarios o|--o| usuarios : acceso
    contratos ||--o{ contratos : renovacion
    contratos ||--o{ obligaciones_mensuales : genera
    obligaciones_mensuales ||--o{ pagos : recibe_abonos
    contratos ||--o{ movimientos_garantia : registra
    oficinas {
      int id PK
      string codigo UK
      string nombre
      string direccion
      string ciudad
      string canton
      string telefono
      string correo
      string estado
    }
    propietarios {
      int id PK
      string identificacion UK
      string nombres
      string apellidos
      string telefono
      string correo
      string direccion
      string ciudad
      string estado
    }
    inmuebles {
      int id PK
      string referencia UK
      string titulo
      string tipo
      numeric superficie
      string direccion
      string ciudad
      string canton
      string zona
      string modalidad
      numeric precio_venta
      numeric precio_alquiler
      string estado
      int propietario_id FK
      int oficina_id FK
      int oficina_llaves_id FK
      int habitaciones
      int banos
      int cocinas
      numeric parcela
      string urbanizacion
      string equipamiento
      int numero_accesos
      string acondicionamiento
    }
    inmueble_imagenes {
      int id PK
      int inmueble_id FK
      string url
      string nombre
      string mime
      boolean principal
      int orden
    }
    clientes {
      int id PK
      string identificacion UK
      string nombres
      string apellidos
      string telefono
      string correo
      string ciudad
      string observaciones
    }
    visitas {
      int id PK
      int inmueble_id FK
      int cliente_id FK
      date fecha
      time hora
      string estado
      string observaciones
    }
    arrendatarios {
      int id PK
      string identificacion UK
      string nombres
      string apellidos
      string telefono
      string correo
      string direccion
      string ciudad
      string ocupacion
      string referencias
      string estado
    }
    contratos {
      int id PK
      string codigo UK
      int inmueble_id FK
      int propietario_id FK
      int arrendatario_id FK
      int oficina_id FK
      int contrato_origen_id FK
      date fecha_inicio
      date fecha_fin
      numeric canon_mensual
      numeric garantia
      int dia_vencimiento
      string estado
      string condiciones
      string observaciones
    }
    obligaciones_mensuales {
      int id PK
      int contrato_id FK
      date periodo
      date fecha_vencimiento
      numeric valor_mensual
    }
    pagos {
      int id PK
      int obligacion_id FK
      date fecha_pago
      numeric valor
      string metodo
      string comprobante
      string observaciones
    }
    movimientos_garantia {
      int id PK
      int contrato_id FK
      date fecha
      string tipo
      numeric valor
      string motivo
    }
    usuarios {
      int id PK
      string nombre
      string email UK
      string password_hash
      string rol
      int arrendatario_id FK
      boolean activo
    }
```

## Diagrama de clases

Todos los modelos incluyen `id`, `created_at` y `updated_at`. Los valores monetarios corresponden a `NUMERIC(12,2)`.

```mermaid
classDiagram
    class Oficina {
      +int id
      +string codigo
      +string nombre
      +string ciudad
      +string canton
      +string direccion
      +string telefono
      +string correo
      +string estado
    }
    class Propietario {
      +int id
      +string identificacion
      +string nombres
      +string apellidos
      +string telefono
      +string correo
      +string direccion
      +string ciudad
    }
    class Inmueble {
      +int id
      +string referencia
      +string titulo
      +string tipo
      +decimal superficie
      +string direccion
      +string ciudad
      +string canton
      +string zona
      +string descripcion
      +string modalidad
      +decimal precio_venta
      +decimal precio_alquiler
      +string estado
      +int habitaciones
      +int banos
      +int cocinas
      +decimal parcela
      +string urbanizacion
      +string equipamiento
      +int numero_accesos
      +string acondicionamiento
    }
    class InmuebleImagen {
      +int id
      +string url
      +string nombre
      +string mime
      +bool principal
      +int orden
    }
    class Cliente {
      +int id
      +string identificacion
      +string nombres
      +string apellidos
      +string telefono
      +string correo
      +string ciudad
      +string observaciones
    }
    class Visita {
      +int id
      +date fecha
      +time hora
      +string estado
      +string observaciones
    }
    class Arrendatario {
      +int id
      +string identificacion
      +string nombres
      +string apellidos
      +string telefono
      +string correo
      +string direccion
      +string ciudad
      +string ocupacion
      +string referencias
      +string estado
    }
    class Contrato {
      +int id
      +string codigo
      +date fecha_inicio
      +date fecha_fin
      +decimal canon_mensual
      +decimal garantia
      +int dia_vencimiento
      +string estado
      +string condiciones
      +string observaciones
    }
    class ObligacionMensual {
      +int id
      +date periodo
      +date fecha_vencimiento
      +decimal valor_mensual
      +decimal abono_calculado
      +decimal saldo_calculado
      +string estado_calculado
    }
    class Pago {
      +int id
      +date fecha_pago
      +decimal valor
      +string metodo
      +string comprobante
      +string observaciones
    }
    class MovimientoGarantia {
      +int id
      +date fecha
      +string tipo
      +decimal valor
      +string motivo
    }
    class Usuario {
      +int id
      +string nombre
      +string email
      -string password_hash
      +string rol
      +bool activo
    }
    Oficina "1" --> "0..*" Inmueble : responsable
    Oficina "1" --> "0..*" Inmueble : custodia llaves
    Propietario "1" --> "0..*" Inmueble : posee
    Inmueble "1" *-- "0..*" InmuebleImagen : galería
    Cliente "1" --> "0..*" Visita : agenda
    Inmueble "1" --> "0..*" Visita : recibe
    Inmueble "1" --> "0..*" Contrato : historial
    Propietario "1" --> "0..*" Contrato : firma
    Oficina "1" --> "0..*" Contrato : administra
    Arrendatario "1" --> "0..*" Contrato : arrienda
    Contrato "0..1" --> "0..*" Contrato : renovación
    Contrato "1" --> "0..*" ObligacionMensual : genera
    ObligacionMensual "1" --> "0..*" Pago : abonos
    Contrato "1" --> "0..*" MovimientoGarantia : garantía
    Arrendatario "0..1" --> "0..1" Usuario : identidad
```
