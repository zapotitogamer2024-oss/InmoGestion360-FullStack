import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const root = resolve(import.meta.dirname, '..');
const base = 'http://localhost:3000/api';
const credentials = JSON.parse(readFileSync(resolve(root, 'backend/.demo-credentials.json'), 'utf8')).users;
const results = [];
async function call(path, token, options = {}) {
  const response = await fetch(base + path, { headers: token ? { Authorization: `Bearer ${token}` } : {}, ...options });
  return { status: response.status, value: await response.json().catch(() => null), headers: response.headers };
}
async function check(name, action) {
  try { await action(); results.push({ name, ok: true }); console.log('PASS ' + name); }
  catch (error) { results.push({ name, ok: false, error: error.message }); console.error('FAIL ' + name + ': ' + error.message); }
}
const sessions = {};
for (const role of ['ADMINISTRADOR','AGENTE','ARRENDATARIO']) {
  const user = credentials.find(c => c.rol === role);
  const response = await call('/auth/login', null, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: user.email, password: user.password }) });
  assert.equal(response.status, 201); sessions[role] = response.value.access_token;
}
const admin = sessions.ADMINISTRADOR;
await check('Ocho series de gráficos con datos PostgreSQL', async () => {
  const response = await call('/dashboard', admin); assert.equal(response.status, 200);
  const expected = ['ingresos','estados','contratos_ciudad','cobros','alquilados_oficina','inmuebles_ciudad','tipos','visitas'];
  for (const key of expected) { assert(Array.isArray(response.value.charts[key])); assert(response.value.charts[key].length > 0); }
  assert.equal(response.value.charts.ingresos.length, 6);
  assert.equal(response.value.charts.estados.reduce((sum, x) => sum + Number(x.value), 0), Number(response.value.indicators.total_inmuebles));
});
for (const type of ['contratos','vencimientos','ingresos','pendientes','vencidos','historial','estado_cuenta','garantias','oficinas','inmuebles','visitas','ocupacion']) {
  await check('Reporte funcional: ' + type, async () => {
    const response = await call('/reportes?tipo=' + type + '&limit=5', admin);
    assert.equal(response.status, 200, JSON.stringify(response.value)); assert(Array.isArray(response.value.data)); assert(response.value.data.length <= 5);
  });
}
await check('Reportes filtran ciudad y arrendatario', async () => {
  const city = await call('/reportes?tipo=inmuebles&ciudad=Machala&limit=100', admin);
  assert.equal(city.status, 200); assert(city.value.data.length); for (const row of city.value.data) assert.equal(row.ciudad, 'Machala');
  const tenant = await call('/reportes?tipo=estado_cuenta&arrendatario_id=1&limit=100', admin);
  assert.equal(tenant.status, 200); for (const row of tenant.value.data) assert.equal(row.arrendatario_id, 1);
});
await check('Ocupación respeta el período y orden solicitados', async () => {
  const response = await call('/reportes?tipo=ocupacion&desde=2026-11-01&hasta=2026-11-30&sort=dias_ocupados&order=DESC&limit=100', admin);
  assert.equal(response.status, 200); assert(response.value.data.length);
  const occupied = response.value.data.map(row => Number(row.dias_ocupados));
  assert.deepEqual(occupied, [...occupied].sort((a,b) => b-a));
  for (const row of response.value.data) { assert(Number(row.dias_ocupados) <= 30); assert(Number(row.porcentaje_ocupacion) <= 100); }
});
await check('Excel conserva los importes como celdas numéricas', async () => {
  const response = await fetch(base + '/reportes/excel?tipo=ingresos', { headers: { Authorization: 'Bearer ' + admin } });
  assert.equal(response.status, 200);
  const require = createRequire(resolve(root, 'backend/package.json'));
  const ExcelJS = require('exceljs'); const book = new ExcelJS.Workbook();
  await book.xlsx.load(Buffer.from(await response.arrayBuffer()));
  const sheet = book.worksheets[0]; assert(sheet.rowCount > 1);
  const header = sheet.getRow(1).values; const column = header.findIndex(value => value === 'VALOR');
  assert(column > 0); assert.equal(typeof sheet.getRow(2).getCell(column).value, 'number');
});
await check('Búsqueda y sort parametrizados', async () => {
  const normal = await call('/inmuebles?q=QA&limit=100', admin); assert.equal(normal.status, 200); assert(normal.value.data.length);
  const hostile = await call('/inmuebles?q=' + encodeURIComponent("'; DROP TABLE inmuebles;--") + '&sort=' + encodeURIComponent('id;SELECT 1') + '&order=ASC', admin);
  assert.equal(hostile.status, 200); assert.equal(hostile.value.total, 0);
});
await check('Agente sin historial de pagos por rutas indirectas', async () => {
  const response = await call('/arrendatarios/1', sessions.AGENTE); assert.equal(response.status, 200);
  assert(!response.value.pagos || response.value.pagos.length === 0);
  const contract = await call('/contratos/1', sessions.AGENTE); assert.equal(contract.status, 200);
  assert(!contract.value.garantias || contract.value.garantias.length === 0);
  assert(!contract.value.obligaciones || contract.value.obligaciones.length === 0);
});
await check('Arrendatario no accede a reportes ni dashboard administrativos', async () => {
  for (const path of ['/reportes?tipo=estado_cuenta','/reportes/excel?tipo=contratos','/dashboard','/usuarios','/inmuebles','/oficinas']) assert.equal((await call(path, sessions.ARRENDATARIO)).status, 403);
});
await check('CORS admite frontend y no otro origen', async () => {
  const valid = await fetch(base + '/health', { headers: { Origin: 'http://localhost:4200' } });
  assert.equal(valid.headers.get('access-control-allow-origin'), 'http://localhost:4200');
  const invalid = await fetch(base + '/health', { headers: { Origin: 'http://example.invalid' } });
  assert.equal(invalid.headers.get('access-control-allow-origin'), null);
});
await check('Swagger y OpenAPI disponibles', async () => {
  assert.equal((await fetch(base + '/docs')).status, 200);
  const schema = await call('/docs-json'); assert.equal(schema.status, 200); assert(schema.value.openapi); assert(Object.keys(schema.value.paths).length >= 10);
});
const report = { executedAt: new Date().toISOString(), passed: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok).length, results };
writeFileSync(resolve(root, 'docs/read-check-results.json'), JSON.stringify(report, null, 2));
console.log(`${report.passed} correctas; ${report.failed} fallidas.`);
process.exitCode = report.failed ? 1 : 0;
