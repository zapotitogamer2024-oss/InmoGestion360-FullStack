# Guía de sustentación

## Preparación

1. Verificar PostgreSQL y ejecutar las migraciones y el seed conforme al README.
2. Ejecutar `npm.cmd run build` en backend y frontend.
3. Iniciar API y Angular. Abrir Swagger en `http://localhost:3000/api/docs`.
4. Consultar las credenciales locales de `backend/.demo-credentials.json` sin proyectar ni publicar el archivo.
5. Revisar `docs/verification.md` y ejecutar `node scripts/integration.mjs` con la API activa.

## Recorrido sugerido (12–15 minutos)

1. **Arquitectura y persistencia:** explicar la separación Angular/NestJS/PostgreSQL y mostrar las doce tablas, migraciones y `synchronize: false`.
2. **Panel:** mostrar indicadores y ocho gráficos, explicar que provienen de consultas reales. Cambiar un dato y regresar al panel.
3. **Catálogo:** combinar ciudad, modalidad y estado; alternar tarjetas y tabla, abrir detalle, imprimir ficha y gestionar imágenes.
4. **Personas y oficinas:** registrar propietario y arrendatario, relacionarlos con una propiedad y explicar las FKs que bloquean eliminaciones inconsistentes.
5. **Visitas:** programar, reprogramar y cancelar. Intentar duplicar una visita para evidenciar la validación.
6. **Contrato:** crear y activar; intentar un segundo contrato superpuesto. Explicar el bloqueo y la exclusión en PostgreSQL.
7. **Cuenta:** generar obligación, registrar pago parcial y completar saldo. Intentar sobrepago y duplicación del período.
8. **Garantías:** recibir garantía, registrar descuento justificado, devolución parcial y mostrar saldo disponible.
9. **Reportes:** filtrar un período y descargar un Excel real. Abrirlo con Excel o LibreOffice.
10. **Seguridad:** iniciar sesión como agente y como arrendatario. Usar Postman para demostrar 401 sin token, 403 por rol y rechazo de datos ajenos.
11. **Persistencia:** reiniciar la API y volver a consultar los registros creados.

## Preguntas que conviene preparar

- ¿Por qué `NUMERIC` y no un flotante para dinero?
- ¿Cómo evita la base un contrato superpuesto cuando llegan dos peticiones a la vez?
- ¿Por qué el canon contractual no depende del precio publicado actual?
- ¿Cómo se calcula el saldo a partir de movimientos?
- ¿Qué diferencia hay entre ocultar un menú y autorizar realmente una operación?
- ¿Cómo se recupera la instalación conservando base, imágenes y secretos locales?

## Evidencia

Mostrar resultados reales de compilación y pruebas. La colección Postman usa variables para URL, token e identificadores; las contraseñas se introducen localmente. No mostrar `.env`, hashes, secretos JWT o credenciales en diapositivas, capturas o repositorio.
