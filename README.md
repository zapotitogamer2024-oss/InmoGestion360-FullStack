# InmoGestión 360

Sistema universitario de gestión inmobiliaria y alquileres para Ecuador. Aplicación Angular standalone con Angular Material, API REST NestJS y PostgreSQL. La información de negocio se persiste en PostgreSQL; el navegador solo conserva la sesión de autenticación.

## Requisitos

- Windows, Node.js 24.21.0 y npm 11 o compatibles con Angular 22.
- PostgreSQL 18 disponible en `localhost:5432`.
- Base de datos `inmogestion360` y usuario `inmogestion_app` con permisos sobre esa base y el esquema `public`.
- Git. Si no figura en PATH, usar `C:\Program Files\Git\cmd\git.exe`.

El archivo `.env` de la raíz existente se conserva. Nunca lo sustituyas por `.env.example`. Solo si instalas en otra máquina y no existe `.env`, copia el ejemplo y configura tus credenciales. Los comandos de TypeORM también cargan este archivo desde la raíz.

## Instalación en PowerShell

Se usa `npm.cmd` para funcionar incluso cuando Windows bloquea `npm.ps1`.

```powershell
cd backend
npm.cmd ci
npm.cmd run build
npm.cmd run migration:run
npm.cmd run seed
cd ../frontend
npm.cmd ci
npm.cmd run build
```

Las migraciones son reproducibles y `synchronize` está desactivado. La carga inicial es idempotente: repetir `npm.cmd run seed` conserva los datos y no duplica registros. No se crean ni modifican otras bases de datos.

## Ejecución

Terminal 1:

```powershell
cd backend
npm.cmd run start:dev
```

Terminal 2:

```powershell
cd frontend
npm.cmd start
```

| Servicio | Dirección |
| --- | --- |
| Angular | http://localhost:4200 |
| API REST | http://localhost:3000/api |
| Swagger | http://localhost:3000/api/docs |
| Salud | http://localhost:3000/api/health |
| PostgreSQL | localhost:5432 |

También se incluye `scripts/start.ps1` para instalar cuando corresponda, compilar, migrar, sembrar e iniciar los dos procesos en segundo plano. `scripts/stop.ps1` detiene esos procesos. Si la política local impide ejecutar archivos PowerShell, usa las dos terminales anteriores.

## Acceso de demostración

El seed crea usuarios ficticios de los tres roles. Las contraseñas aleatorias se escriben exclusivamente en `backend/.demo-credentials.json`, ignorado por Git. Consulta ese archivo local para iniciar sesión. Opcionalmente configura `DEMO_PASSWORD` en tu `.env` **antes del primer seed** para elegir una contraseña local de al menos doce caracteres. No publiques el archivo de credenciales ni el `.env`.

`JWT_SECRET` puede configurarse en `.env`. Si no existe, la API genera un secreto criptográfico en `backend/.jwt-secret`, también ignorado por Git. Mantener este archivo permite conservar la validez de la sesión entre reinicios. El backend consulta el usuario y su rol actuales; no usa un rol o identificador de arrendatario suministrado por el navegador.

- **Administrador:** acceso a todos los módulos y usuarios.
- **Agente:** inmuebles, clientes, visitas y contratos; consulta de propietarios y oficinas para relacionar operaciones.
- **Arrendatario:** exclusivamente sus contratos, obligaciones, pagos y garantías.

## Uso

1. Inicia sesión con las credenciales locales.
2. Revisa indicadores y gráficos en el panel.
3. En Inmuebles combina filtros, cambia tarjetas/tabla y abre el detalle. Registra propietarios y oficinas antes de asociarlos a una propiedad nueva.
4. Registra al arrendatario, crea el contrato y actívalo. El canon se conserva en el contrato y no cambia al modificar el anuncio.
5. Crea las obligaciones mensuales, registra abonos y consulta el saldo calculado a partir de pagos reales.
6. En Garantías registra recepción, descuentos justificados y devoluciones.
7. Filtra los reportes, descarga Excel y usa la ficha imprimible desde el detalle del inmueble.

Las imágenes subidas se guardan en `backend/uploads/` y sus referencias en PostgreSQL. Conserva esta carpeta al reiniciar y al respaldar la instalación. Los datos iniciales incluyen fotografías de referencia externas y una alternativa local para errores de carga.

## Verificación

```powershell
node scripts/verify-env.mjs
cd backend
npm.cmd run build
cd ../frontend
npm.cmd run build
cd ..
node scripts/integration.mjs
node scripts/read-checks.mjs
node database/verify.mjs
```

La integración requiere la API encendida y el seed ejecutado. Crea registros ficticios con prefijo `QA` para verificar restricciones, pagos concurrentes y autorización. `database/verify.mjs` comprueba también las restricciones directamente en PostgreSQL y limpia sus propios fixtures. Para repetir la comprobación de persistencia: ejecuta la integración, reinicia la API y, con Angular activo, ejecuta `node scripts/persistence-check.mjs`. Consulta los resultados efectivamente ejecutados en [docs/verification.md](docs/verification.md); la matriz funcional no sustituye las pruebas.

### Ejecución real de la colección y evidencias — 1 de diciembre de 2026

La colección se ejecutó realmente con **Newman 6.2.3: 62 solicitudes, 62 aserciones aprobadas y 0 fallos**. Se corrigieron las pruebas de la colección; las funcionalidades existentes de Angular y NestJS no se modificaron.

Las herramientas de verificación se instalan separadas de las aplicaciones:

```powershell
cd scripts/qa
npm.cmd ci
cd ../..
node scripts/run-newman.mjs
node scripts/verify-excel-evidence.mjs
node scripts/capture-evidence.mjs
node scripts/audit-git.mjs
node scripts/verify-evidence.mjs
```

Mantén la API y Angular activos. El runner carga las credenciales de los tres roles desde el archivo local **solo en memoria**. No usa contraseñas en argumentos de terminal, no exporta entornos de Postman ni conserva respuestas con tokens. El resumen seguro está en [docs/newman-results.json](docs/newman-results.json). Las fechas de la colección se calculan para Ecuador y las referencias QA son únicas por ejecución.

Las pruebas CRUD agregan datos ficticios QA. Solo se elimina un cliente independiente creado por la propia ejecución. En esta verificación se compararon IDs y hashes de las filas anteriores en las doce tablas: **no faltó ni cambió ninguna fila preexistente**. No vuelvas a ejecutar el seed para estas pruebas. Si deseas repetir la comparación de datos, conserva el snapshot previo en `.local/qa-before-database.json` y ejecuta `node scripts/snapshot-db.mjs compare` después de la colección; un snapshot inicial se toma con `node scripts/snapshot-db.mjs before` cuando aún no existe ese archivo.

Playwright 1.65.1 controló el **Microsoft Edge instalado**, contra `localhost:4200` y Swagger en `localhost:3000/api/docs`, y obtuvo las [11 capturas auténticas](docs/evidencias/README.md). El script no guarda el estado de autenticación. Si Edge no está instalado, instala el navegador de Playwright con `node scripts/qa/node_modules/playwright/cli.js install chromium` antes de repetir las capturas.

La verificación de Excel aprobó 23 comprobaciones, incluyendo apertura del XLSX original, comparación completa con JSON e importes numéricos. Se conservaron dos [libros descargados originales](docs/evidencias/README.md). La revisión de Git comprobó 28 reglas de exclusión; el repositorio local no tiene commits, objetos ni remotos. Resultados completos y límites en [docs/verification.md](docs/verification.md).

## Estructura y documentación

- `frontend/`: Angular 22, Material/CDK, formularios reactivos, servicios HttpClient y Chart.js.
- `backend/`: NestJS, autenticación, autorización, validaciones, operaciones transaccionales, Swagger y reportes Excel.
- `backend/src/database/`: entidades TypeORM, migraciones y carga inicial.
- `database/`: contrato del esquema y documentación de integridad.
- [Diagramas de clases, ER y arquitectura](docs/diagrams.md).
- [Decisiones técnicas](docs/decisions.md).
- [Matriz de requisitos](docs/compliance.md).
- [Guía de sustentación](docs/presentation.md).
- [Colección Postman](docs/InmoGestion360.postman_collection.json).

Repositorio privado: [zapotitogamer2024-oss/InmoGestion360-FullStack](https://github.com/zapotitogamer2024-oss/InmoGestion360-FullStack). Rama principal: `main`.

Antes de subir cambios, compila frontend y backend y ejecuta `node scripts/audit-git.mjs`. El informe corresponde al momento de la revisión; comprueba también el contenido preparado para el commit. Conserva las credenciales, secretos y dependencias fuera del repositorio conforme a `.gitignore`.
