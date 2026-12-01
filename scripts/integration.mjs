import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const base = process.env.API_URL || 'http://localhost:3000/api';
const credentialDocument = JSON.parse(readFileSync(resolve(root, 'backend/.demo-credentials.json'), 'utf8').replace(/^\uFEFF/, ''));
const credentials = Array.isArray(credentialDocument) ? credentialDocument : credentialDocument.users || credentialDocument.usuarios;
assert(Array.isArray(credentials), 'El archivo local de credenciales debe incluir users.');
const results = [];
const context = {};
const runId = Date.now().toString(36).toUpperCase();
const isoDate = date => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
const dateInDays = days => isoDate(new Date(Date.now() + days * 86400000));

async function request(path, { token, method = 'GET', body, raw = false } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const value = raw ? Buffer.from(await response.arrayBuffer()) : await response.json().catch(() => null);
  return { status: response.status, value, headers: response.headers };
}
function ok(response) {
  assert(response.status >= 200 && response.status < 300, `HTTP ${response.status}: ${JSON.stringify(response.value)}`);
  return response.value;
}
function rejected(response) { assert(response.status >= 400 && response.status < 500, `Se esperaba rechazo: HTTP ${response.status}`); }
async function check(name, action) {
  const start = Date.now();
  try { await action(); results.push({ name, ok: true, milliseconds: Date.now() - start }); console.log(`PASS ${name}`); }
  catch (error) { results.push({ name, ok: false, error: error.message }); console.error(`FAIL ${name}: ${error.message}`); }
}
const admin = credentials.find(user => (user.rol || user.role) === 'ADMINISTRADOR');
const agent = credentials.find(user => (user.rol || user.role) === 'AGENTE');
const tenant = credentials.find(user => (user.rol || user.role) === 'ARRENDATARIO');
assert(admin && agent && tenant, 'Se requieren usuarios de los tres roles.');

await check('Endpoint de salud conecta con PostgreSQL', async () => { const value = ok(await request('/health')); assert(value); });
await check('Rechazo de acceso sin token', async () => { assert.equal((await request('/inmuebles')).status, 401); });
await check('Rechazo de contraseña incorrecta', async () => { assert.equal((await request('/auth/login', { method: 'POST', body: { email: admin.email, password: 'incorrect-password-value' } })).status, 401); });
await check('Autenticación de los tres roles sin exponer hashes', async () => {
  for (const [role, credential] of [['admin', admin], ['agent', agent], ['tenant', tenant]]) {
    const value = ok(await request('/auth/login', { method: 'POST', body: { email: credential.email, password: credential.password } }));
    assert(value.access_token); assert(!JSON.stringify(value).includes('password_hash'));
    context[role] = value.access_token;
    context[`${role}User`] = value.user;
  }
});
await check('Dashboard devuelve indicadores y gráficos reales', async () => { context.before = ok(await request('/dashboard', { token: context.admin })); assert(context.before); });
await check('Registro y consulta persistida de inmueble', async () => {
  const offices = ok(await request('/oficinas?limit=100', { token: context.admin })).data;
  const owners = ok(await request('/propietarios?limit=100', { token: context.admin })).data;
  assert(offices.length && owners.length);
  context.office = offices[0].id; context.owner = owners[0].id;
  context.property = ok(await request('/inmuebles', { method: 'POST', token: context.admin, body: {
    referencia: `QA-${runId}`, titulo: `Casa de prueba ${runId}`, tipo: 'CASA', superficie: 120,
    direccion: 'Calle Ficticia QA 123', ciudad: 'Machala', canton: 'Machala', zona: 'Centro',
    descripcion: 'Registro ficticio creado por pruebas verificables de integración.', modalidad: 'ALQUILER',
    precio_alquiler: 500, propietario_id: context.owner, oficina_id: context.office, oficina_llaves_id: context.office,
    habitaciones: 3, banos: 2, cocinas: 1, parcela: 150, estado: 'DISPONIBLE',
  } }));
  assert(context.property.id);
  assert.equal(ok(await request(`/inmuebles/${context.property.id}`, { token: context.admin })).referencia, `QA-${runId}`);
});
await check('Registro de arrendatario', async () => {
  context.newTenant = ok(await request('/arrendatarios', { method: 'POST', token: context.admin, body: {
    identificacion: `QA${runId}`, nombres: 'Persona', apellidos: `Ficticia ${runId}`, telefono: '0990000000',
    correo: `qa-${runId.toLowerCase()}@example.test`, direccion: 'Dirección de pruebas', ciudad: 'Machala', ocupacion: 'Docente', referencias: 'Referencia ficticia', estado: 'ACTIVO',
  } })); assert(context.newTenant.id);
});
await check('Creación y activación de contrato', async () => {
  context.contractBody = {
    codigo: `QA-C-${runId}`, inmueble_id: context.property.id, propietario_id: context.owner,
    arrendatario_id: context.newTenant.id, oficina_id: context.office,
    fecha_inicio: dateInDays(-2), fecha_fin: dateInDays(365), canon_mensual: 500, garantia: 1000,
    dia_vencimiento: 5, condiciones: 'Contrato ficticio para verificación automática.',
  };
  context.contract = ok(await request('/contratos', { method: 'POST', token: context.admin, body: context.contractBody }));
  ok(await request(`/contratos/${context.contract.id}/activar`, { method: 'POST', token: context.admin, body: {} }));
  const property = ok(await request(`/inmuebles/${context.property.id}`, { token: context.admin }));
  assert.equal(property.estado, 'ALQUILADO');
});
await check('Rechazo de contratos superpuestos', async () => {
  const created = await request('/contratos', { method: 'POST', token: context.admin, body: { ...context.contractBody, codigo: `QA-O-${runId}` } });
  if (created.status >= 400) { rejected(created); return; }
  const overlap = ok(created);
  rejected(await request(`/contratos/${overlap.id}/activar`, { method: 'POST', token: context.admin, body: {} }));
});
await check('Activaciones concurrentes admiten un solo contrato', async () => {
  const fields = ['titulo','tipo','superficie','direccion','ciudad','canton','zona','descripcion','modalidad','precio_alquiler','propietario_id','oficina_id','oficina_llaves_id','habitaciones','banos','cocinas','parcela'];
  const body = Object.fromEntries(fields.map(field => [field, context.property[field]]));
  for (const field of ['superficie','precio_alquiler','parcela']) body[field] = Number(body[field]);
  body.referencia = `QA-RACE-${runId}`; body.estado = 'DISPONIBLE';
  const property = ok(await request('/inmuebles', { method: 'POST', token: context.admin, body }));
  const contracts = [];
  for (const suffix of ['A','B']) contracts.push(ok(await request('/contratos', { method: 'POST', token: context.admin, body: { ...context.contractBody, codigo: `QA-R${suffix}-${runId}`, inmueble_id: property.id } })));
  const attempts = await Promise.all(contracts.map(contract => request(`/contratos/${contract.id}/activar`, { method: 'POST', token: context.admin, body: {} })));
  assert.equal(attempts.filter(r => r.status < 300).length, 1);
  assert.equal(attempts.filter(r => r.status === 409).length, 1);
});
await check('Canon contractual se conserva al cambiar el precio publicado', async () => {
  ok(await request(`/inmuebles/${context.property.id}`, { method: 'PATCH', token: context.admin, body: { precio_alquiler: 650 } }));
  assert.equal(Number(ok(await request(`/contratos/${context.contract.id}`, { token: context.admin })).canon_mensual), 500);
});
await check('Edición parcial conserva los campos del contrato', async () => {
  const updated = ok(await request(`/contratos/${context.contract.id}`, { method: 'PATCH', token: context.admin, body: { observaciones: 'Observación de verificación' } }));
  assert.equal(updated.observaciones, 'Observación de verificación'); assert.equal(Number(updated.canon_mensual), 500);
});
await check('Creación de obligación y rechazo de período duplicado', async () => {
  const period = isoDate(new Date()).slice(0,7) + '-01';
  context.obligationBody = { contrato_id: context.contract.id, periodo: period, fecha_vencimiento: dateInDays(3), valor_mensual: 500 };
  context.obligation = ok(await request('/obligaciones', { method: 'POST', token: context.admin, body: context.obligationBody }));
  rejected(await request('/obligaciones', { method: 'POST', token: context.admin, body: context.obligationBody }));
});
await check('Creación concurrente de obligaciones respeta período único', async () => {
  const date = new Date(isoDate(new Date()) + 'T12:00:00-05:00'); date.setUTCMonth(date.getUTCMonth() + 1, 1);
  const period = isoDate(date).slice(0, 7) + '-01';
  const body = { contrato_id: context.contract.id, periodo: period, fecha_vencimiento: period.slice(0,7) + '-05', valor_mensual: 500 };
  const attempts = await Promise.all([1,2].map(() => request('/obligaciones', { method: 'POST', token: context.admin, body })));
  assert.equal(attempts.filter(r => r.status < 300).length, 1); assert.equal(attempts.filter(r => r.status === 409).length, 1);
});
await check('Pago parcial recalcula saldo', async () => {
  ok(await request('/pagos', { method: 'POST', token: context.admin, body: { obligacion_id: context.obligation.id, valor: 200, metodo: 'TRANSFERENCIA', comprobante: `QA-P-${runId}`, fecha_pago: dateInDays(0) } }));
  const rows = ok(await request(`/obligaciones?contrato_id=${context.contract.id}`, { token: context.admin })).data;
  const row = rows.find(r => r.id === context.obligation.id);
  assert.equal(Number(row.saldo), 300); assert.equal(row.estado, 'PARCIAL');
});
await check('Rechazo de pago superior al saldo y valor negativo', async () => {
  for (const valor of [301, -1]) rejected(await request('/pagos', { method: 'POST', token: context.admin, body: { obligacion_id: context.obligation.id, valor, metodo: 'EFECTIVO' } }));
});
await check('Pagos concurrentes no sobrepasan saldo', async () => {
  const attempts = await Promise.all([1, 2].map(() => request('/pagos', { method: 'POST', token: context.admin, body: { obligacion_id: context.obligation.id, valor: 200, metodo: 'EFECTIVO', fecha_pago: dateInDays(0) } })));
  assert.equal(attempts.filter(r => r.status < 300).length, 1);
  assert.equal(attempts.filter(r => r.status >= 400 && r.status < 500).length, 1);
});
await check('Pago completo deja saldo cero', async () => {
  ok(await request('/pagos', { method: 'POST', token: context.admin, body: { obligacion_id: context.obligation.id, valor: 100, metodo: 'EFECTIVO', fecha_pago: dateInDays(0) } }));
  const rows = ok(await request(`/obligaciones?contrato_id=${context.contract.id}`, { token: context.admin })).data;
  const row = rows.find(r => r.id === context.obligation.id);
  assert.equal(Number(row.saldo), 0); assert.equal(row.estado, 'PAGADO');
});
await check('Garantías: recepción y rechazo de sobregiro', async () => {
  ok(await request('/garantias', { method: 'POST', token: context.admin, body: { contrato_id: context.contract.id, tipo: 'RECEPCION', valor: 1000, motivo: 'Garantía de prueba' } }));
  ok(await request('/garantias', { method: 'POST', token: context.admin, body: { contrato_id: context.contract.id, tipo: 'DESCUENTO', valor: 100, motivo: 'Reparación ficticia documentada' } }));
  rejected(await request('/garantias', { method: 'POST', token: context.admin, body: { contrato_id: context.contract.id, tipo: 'DEVOLUCION', valor: 901, motivo: 'Intento que debe rechazarse' } }));
});
await check('Devoluciones concurrentes respetan el saldo de garantía', async () => {
  const attempts = await Promise.all([1,2].map(() => request('/garantias', { method: 'POST', token: context.admin, body: { contrato_id: context.contract.id, tipo: 'DEVOLUCION', valor: 600, motivo: 'Devolución parcial de QA' } })));
  assert.equal(attempts.filter(r => r.status < 300).length, 1);
  assert.equal(attempts.filter(r => r.status === 409).length, 1);
});
await check('Imagen: subida persistente, actualización, validación y eliminación', async () => {
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j7C8AAAAASUVORK5CYII=', 'base64');
  const form = new FormData(); form.append('file', new Blob([pixel], { type: 'image/png' }), 'qa.png');
  let response = await fetch(`${base}/inmuebles/${context.property.id}/imagenes`, { method: 'POST', headers: { Authorization: `Bearer ${context.admin}` }, body: form });
  const image = ok({status: response.status, value: await response.json()}); assert(image.id); assert.match(image.url, /^\/uploads\//);
  response = await fetch(`http://localhost:3000${image.url}`); assert.equal(response.status, 200); assert.equal((await response.arrayBuffer()).byteLength, pixel.length);
  ok(await request(`/inmuebles/${context.property.id}/imagenes/${image.id}`, { method: 'PATCH', token: context.admin, body: { nombre: 'Imagen de QA', principal: true, orden: 0 } }));
  const invalid = new FormData(); invalid.append('file', new Blob(['<script>bad</script>'], { type: 'image/png' }), 'invalid.png');
  response = await fetch(`${base}/inmuebles/${context.property.id}/imagenes`, { method: 'POST', headers: { Authorization: `Bearer ${context.admin}` }, body: invalid });
  rejected({ status: response.status });
  ok(await request(`/inmuebles/${context.property.id}/imagenes/${image.id}`, { method: 'DELETE', token: context.admin }));
  assert.equal((await fetch(`http://localhost:3000${image.url}`)).status, 404);
});
await check('Protección de eliminación con relaciones económicas', async () => {
  rejected(await request(`/contratos/${context.contract.id}`, { method: 'DELETE', token: context.admin }));
  rejected(await request(`/propietarios/${context.owner}`, { method: 'DELETE', token: context.admin }));
});
await check('Agente no puede gestionar usuarios ni pagos', async () => {
  assert.equal((await request('/usuarios', { token: context.agent })).status, 403);
  assert.equal((await request('/pagos', { method: 'POST', token: context.agent, body: { obligacion_id: context.obligation.id, valor: 1, metodo: 'EFECTIVO' } })).status, 403);
});
await check('Arrendatario no consulta ni altera datos ajenos', async () => {
  const mine = ok(await request('/contratos?limit=100', { token: context.tenant }));
  for (const row of mine.data) assert.equal(Number(row.arrendatario_id), Number(context.tenantUser.arrendatario_id));
  rejected(await request(`/contratos/${context.contract.id}`, { token: context.tenant }));
  rejected(await request(`/arrendatarios/${context.newTenant.id}`, { token: context.tenant }));
  const filtered = await request(`/pagos?arrendatario_id=${context.newTenant.id}`, { token: context.tenant });
  if (filtered.status < 300) for (const row of filtered.value.data) assert.equal(Number(row.arrendatario_id), Number(context.tenantUser.arrendatario_id));
  else rejected(filtered);
});
await check('Visita duplicada se rechaza y cancelada permite reprogramar', async () => {
  const clients = ok(await request('/clientes?limit=1', { token: context.admin })).data;
  const body = { inmueble_id: context.property.id, cliente_id: clients[0].id, fecha: dateInDays(5), hora: '10:30', estado: 'PROGRAMADA', observaciones: 'Visita de QA' };
  const visit = ok(await request('/visitas', { method: 'POST', token: context.agent, body }));
  rejected(await request('/visitas', { method: 'POST', token: context.agent, body }));
  ok(await request(`/visitas/${visit.id}`, { method: 'PATCH', token: context.agent, body: { estado: 'CANCELADA' } }));
  ok(await request('/visitas', { method: 'POST', token: context.agent, body }));
});
await check('Renovación, finalización y cancelación actualizan disponibilidad', async () => {
  const renewal = ok(await request(`/contratos/${context.contract.id}/renovar`, { method: 'POST', token: context.admin, body: { codigo: `QA-REN-${runId}`, fecha_inicio: dateInDays(366), fecha_fin: dateInDays(730), canon_mensual: 550 } }));
  assert.equal(renewal.contrato_origen_id, context.contract.id); assert.equal(renewal.estado, 'PENDIENTE');
  ok(await request(`/contratos/${renewal.id}/activar`, { method: 'POST', token: context.admin, body: {} }));
  ok(await request(`/contratos/${context.contract.id}/finalizar`, { method: 'POST', token: context.admin, body: {} }));
  assert.equal(ok(await request(`/inmuebles/${context.property.id}`, { token: context.admin })).estado, 'ALQUILADO');
  ok(await request(`/contratos/${renewal.id}/cancelar`, { method: 'POST', token: context.admin, body: {} }));
  assert.equal(ok(await request(`/inmuebles/${context.property.id}`, { token: context.admin })).estado, 'DISPONIBLE');
});
await check('Dashboard cambia tras operaciones persistidas', async () => {
  const after = ok(await request('/dashboard', { token: context.admin }));
  assert.notDeepEqual(after, context.before);
});
await check('Exportación XLSX real', async () => {
  const response = await request('/reportes/excel?tipo=contratos', { token: context.admin, raw: true });
  assert.equal(response.status, 200); assert.equal(response.value.subarray(0, 2).toString(), 'PK');
  assert(response.value.length > 1000);
  assert.match(response.headers.get('content-type'), /spreadsheetml/);
});
await check('Paginación y filtros en servidor', async () => {
  const response = ok(await request('/inmuebles?ciudad=Machala&limit=2&page=1&sort=precio_alquiler&order=ASC', { token: context.admin }));
  assert(response.data.length <= 2); assert(response.total >= response.data.length);
  for (const property of response.data) assert.equal(property.ciudad, 'Machala');
});

mkdirSync(resolve(root, '.local'), { recursive: true });
writeFileSync(resolve(root, '.local/integration-context.json'), JSON.stringify({ propertyId: context.property?.id, contractId: context.contract?.id, reference: `QA-${runId}` }, null, 2));
const report = { executedAt: new Date().toISOString(), base, passed: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok).length, results };
mkdirSync(resolve(root, 'docs'), { recursive: true });
writeFileSync(resolve(root, 'docs/integration-results.json'), JSON.stringify(report, null, 2));
console.log(`${report.passed} pruebas correctas, ${report.failed} fallidas.`);
process.exitCode = report.failed ? 1 : 0;
