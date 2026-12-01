# PostgreSQL y migraciones

La conexión se lee del `.env` de la raíz, también desde el CLI. Se utiliza exclusivamente la base indicada en `DB_DATABASE`; el proyecto no crea ni modifica otras bases. TypeORM mantiene `synchronize: false`.

En PowerShell:

```powershell
cd backend
npm.cmd run migration:run
npm.cmd run seed
```

La migración inicial está en `backend/src/database/migrations/1796043600000-InitialSchema.ts`. Crea doce tablas, claves externas restrictivas, índices y restricciones para datos obligatorios, valores monetarios, fechas, estados, períodos y visitas duplicadas. La extensión PostgreSQL `btree_gist` permite excluir contratos activos con intervalos inclusivos superpuestos para el mismo inmueble, incluso en solicitudes concurrentes.

Los triggers financieros bloquean la obligación o el contrato antes de comprobar el saldo; el API además usa transacciones. La disponibilidad se actualiza al cambiar contratos. Los saldos nunca se guardan como una segunda fuente de verdad: se suman los movimientos.

La carga inicial inserta por claves de demostración únicas y conserva cambios existentes. Las obligaciones usan `ON CONFLICT DO NOTHING` y solo crean sus recibos al insertarse por primera vez; los usuarios existentes no cambian de contraseña. Las fechas se calculan al ejecutar el seed y los datos son ficticios. Las contraseñas aleatorias se guardan en el archivo local ignorado `backend/.demo-credentials.json`; puede configurarse `DEMO_PASSWORD` en el entorno del proceso antes de la primera carga.

`migration:revert` es destructivo y se reserva para una base de desarrollo vacía de datos relevantes. No es necesario para instalar ni arrancar el proyecto.
