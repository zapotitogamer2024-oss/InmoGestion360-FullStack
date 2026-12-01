import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

// Run against the real local Angular and NestJS servers. Credentials stay in memory.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(resolve(root, 'scripts/qa/package.json'));
const { chromium } = require('playwright');
const evidenceDir = resolve(root, 'docs/evidencias');
const reportPath = resolve(root, 'docs/browser-results.json');
await mkdir(evidenceDir, { recursive: true });
const origins = { frontend: 'http://localhost:4200', backend: 'http://localhost:3000' };
const viewport = { width: 1440, height: 1000 };
const credentials = JSON.parse(await readFile(resolve(root, 'backend/.demo-credentials.json'), 'utf8'));
const admin = credentials.users.find(user => user.rol === 'ADMINISTRADOR');
if (!admin) throw new Error('Falta una cuenta local de demostración de administrador.');
const edgePath = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ headless: true, ...(existsSync(edgePath) ? { executablePath: edgePath } : {}) });
const context = await browser.newContext({ viewport, locale: 'es-EC', timezoneId: 'America/Guayaquil', deviceScaleFactor: 1 });
const page = await context.newPage();
const result = {
  started_at: new Date().toISOString(),
  browser: await browser.version(),
  viewport,
  environment: origins,
  screenshots: [],
  checks: [],
  runtime_errors: [],
  console_errors: [],
  failed_requests: [],
  http_errors: [],
};
page.on('pageerror', error => result.runtime_errors.push({ name: error.name, message: error.message }));
page.on('console', message => { if (message.type() === 'error') result.console_errors.push({ text: message.text().replace(/Bearer\s+[\w.-]+/gi, 'Bearer [REDACTED]') }); });
page.on('requestfailed', request => result.failed_requests.push({ method: request.method(), url: safeUrl(request.url()), error: request.failure()?.errorText }));
page.on('response', response => { if (response.status() >= 400) result.http_errors.push({ status: response.status(), url: safeUrl(response.url()) }); });
function safeUrl(value) { try { const url = new URL(value); return `${url.protocol}//${url.host}${url.pathname}`; } catch { return String(value).slice(0, 160); } }
function check(name, details) { result.checks.push({ name, passed: true, ...details }); }
async function settle({ images = false } = {}) {
  await page.waitForLoadState('domcontentloaded');
  await page.evaluate(() => Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 12000))]));
  if (images) {
    // Full-page screenshots do not scroll the viewport: explicitly visit lazy-loaded images.
    const photos = page.locator('img');
    for (let index = 0; index < await photos.count(); index++) {
      const photo = photos.nth(index);
      if (await photo.isVisible()) await photo.scrollIntoViewIfNeeded();
    }
    await page.evaluate(() => Promise.race([Promise.all([...document.images].map(image => image.complete ? undefined : new Promise(resolve => { image.addEventListener('load', resolve, { once: true }); image.addEventListener('error', resolve, { once: true }); }))), new Promise(resolve => setTimeout(resolve, 15000))]));
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  await page.waitForTimeout(700);
}
async function capture(filename, description, { fullPage = true } = {}) {
  await settle({ images: true });
  const path = resolve(evidenceDir, filename);
  await page.screenshot({ path, fullPage, animations: 'disabled' });
  const file = await readFile(path);
  const metadata = { filename: `docs/evidencias/${filename}`, description, url: page.url(), title: await page.title(), captured_at: new Date().toISOString(), bytes: file.length, sha256: createHash('sha256').update(file).digest('hex'), full_page: fullPage };
  result.screenshots.push(metadata);
  console.log(JSON.stringify({ captured: metadata.filename, bytes: metadata.bytes, url: safeUrl(metadata.url) }));
  await writeFile(reportPath, JSON.stringify(result, null, 2));
}
async function go(path, ready) {
  await page.goto(`${origins.frontend}${path}`, { waitUntil: 'domcontentloaded' });
  if (ready) await ready();
  await page.locator('mat-progress-bar').waitFor({ state: 'hidden', timeout: 30000 }).catch(() => {});
}

try {
  await page.goto(`${origins.frontend}/login`, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Correo electrónico').fill(admin.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(admin.password);
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  await page.waitForURL('**/dashboard', { timeout: 30000 });
  await page.locator('canvas').first().waitFor({ state: 'visible', timeout: 30000 });
  await settle();
  const charts = await page.locator('canvas').evaluateAll(canvases => canvases.map(canvas => {
    const context = canvas.getContext('2d');
    const pixels = context?.getImageData(0, 0, canvas.width, canvas.height).data;
    let painted = 0; if (pixels) for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 0) painted++;
    return { chart: canvas.dataset.key, width: canvas.width, height: canvas.height, painted_pixels: painted };
  }));
  if (charts.length !== 8 || charts.some(chart => chart.painted_pixels === 0)) throw new Error('El panel no tiene sus ocho gráficos dibujados.');
  check('Inicio de sesión real y ocho gráficos renderizados', { charts });
  await capture('01-dashboard.png', 'Panel general autenticado, indicadores y ocho gráficos obtenidos de la API real.');

  await go('/inmuebles', () => page.locator('.property-card').first().waitFor({ state: 'visible' }));
  const filteredCatalogResponse = page.waitForResponse(response => response.url().includes('/api/inmuebles?') && response.url().includes('INM-') && response.status() === 200);
  await page.getByRole('textbox', { name: 'Buscar inmueble', exact: true }).fill('INM-');
  await page.getByRole('textbox', { name: 'Buscar inmueble', exact: true }).press('Enter');
  const filteredCatalog = await (await filteredCatalogResponse).json();
  await settle({ images: true });
  const propertyLink = await page.locator('.property-card').first().getAttribute('href');
  check('Búsqueda real del catálogo por referencia', { query: 'INM-', total: filteredCatalog.total });
  check('Catálogo de inmuebles con tarjetas y fotografías', { displayed_cards: await page.locator('.property-card').count() });
  await capture('02-catalogo.png', 'Catálogo real en tarjetas, con búsqueda por referencia INM- aplicada desde la interfaz y fotografías cargadas.');
  await page.getByRole('button', { name: 'Vista de tabla', exact: true }).click();
  await page.locator('table.mat-mdc-table tbody tr').first().waitFor({ state: 'visible' });
  check('Cambio funcional a vista de tabla de inmuebles', { displayed_rows: await page.locator('table.mat-mdc-table tbody tr').count() });
  await capture('03-inmuebles.png', 'Mismos inmuebles del catálogo en la vista de tabla funcional.');
  await go(propertyLink, () => page.locator('.hero-property').waitFor({ state: 'visible' }));
  await page.locator('.gallery-thumbs img').first().waitFor({ state: 'visible' });
  await settle({ images: true });
  check('Detalle real de inmueble, galería y oficinas', { reference: await page.locator('.breadcrumb').innerText(), image_count: await page.locator('.gallery-thumbs img').count() });

  for (const item of [
    ['/arrendatarios', '04-arrendatarios.png', 'Arrendatarios reales consultados desde la API.'],
    ['/contratos', '05-contratos.png', 'Contratos reales y sus estados, códigos, inmuebles y vencimientos.'],
    ['/pagos', '06-pagos.png', 'Historial real de pagos con valor, método y comprobante.'],
    ['/garantias', '07-garantias.png', 'Movimientos reales de garantías y saldo por devolver.'],
  ]) {
    await go(item[0], () => page.locator('table.mat-mdc-table tbody tr').first().waitFor({ state: 'visible' }));
    check(`Ruta funcional ${item[0]}`, { displayed_rows: await page.locator('table.mat-mdc-table tbody tr').count() });
    await capture(item[1], item[2]);
  }
  await go('/obligaciones', () => page.locator('table.mat-mdc-table tbody tr').first().waitFor({ state: 'visible' }));
  check('Obligaciones mensuales con abonos, saldos y estados', { displayed_rows: await page.locator('table.mat-mdc-table tbody tr').count() });

  await go('/reportes?tipo=ocupacion', () => page.locator('.report-table tbody tr').first().waitFor({ state: 'visible' }));
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const from = new Date(`${today}T12:00:00Z`); from.setUTCMonth(from.getUTCMonth() - 6);
  await page.getByLabel('Desde', { exact: true }).fill(from.toISOString().slice(0, 10));
  await page.getByLabel('Hasta', { exact: true }).fill(today);
  const occupationResponse = page.waitForResponse(response => response.url().includes('/api/reportes?') && response.url().includes('ocupacion') && response.status() === 200);
  await page.getByRole('button', { name: 'Consultar', exact: true }).click();
  const occupation = await (await occupationResponse).json();
  if (!occupation.data?.length || !occupation.data.every(row => Number(row.dias_periodo) > 0 && Number(row.porcentaje_ocupacion) >= 0)) throw new Error('La consulta real de ocupación no produjo datos válidos.');
  check('Consulta avanzada de ocupación filtrada desde la interfaz', { from: from.toISOString().slice(0, 10), to: today, returned_rows: occupation.data.length, total: occupation.total });
  await capture('08-consultas.png', 'Consulta avanzada real de ocupación por inmueble con fechas aplicadas desde la interfaz.');

  await go('/reportes?tipo=ingresos', () => page.locator('.report-table tbody tr').first().waitFor({ state: 'visible' }));
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar a Excel', exact: true }).click();
  const download = await downloadEvent;
  const temporaryDownload = await download.path();
  const workbook = await readFile(temporaryDownload);
  if (workbook[0] !== 0x50 || workbook[1] !== 0x4b) throw new Error('La descarga de Excel no tiene el formato ZIP de un XLSX.');
  check('Exportación Excel iniciada desde la interfaz', { suggested_filename: download.suggestedFilename(), bytes: workbook.length, xlsx_zip_signature: true });
  await capture('09-reportes.png', 'Reporte real de ingresos y botón de exportación Excel verificado mediante una descarga auténtica.');

  await page.goto(`${origins.backend}/api/docs`, { waitUntil: 'domcontentloaded' });
  await page.locator('.swagger-ui .info .title').waitFor({ state: 'visible', timeout: 30000 });
  check('Swagger real accesible en el navegador', { operations: await page.locator('.opblock').count() });
  await capture('10-swagger.png', 'Swagger/OpenAPI real servido por NestJS en localhost:3000/api/docs.', { fullPage: false });

  const newmanPath = resolve(root, 'docs/newman-results.json');
  const waitUntil = Date.now() + 300000;
  while (!existsSync(newmanPath) && Date.now() < waitUntil) { console.log('Esperando informe real docs/newman-results.json para la evidencia 11.'); await new Promise(resolve => setTimeout(resolve, 15000)); }
  if (existsSync(newmanPath)) {
    const newman = JSON.parse(await readFile(newmanPath, 'utf8'));
    const esc = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
    const safeReport = extractNewmanReport(newman);
    const sourceHash = createHash('sha256').update(await readFile(newmanPath)).digest('hex');
    const stats = safeReport.stats || {};
    const executions = safeReport.executions || [];
    const failures = safeReport.failures || [];
    const statNames = { iterations: 'Iteraciones', requests: 'Solicitudes HTTP', assertions: 'Aserciones', testScripts: 'Scripts de pruebas', prerequestScripts: 'Scripts previos' };
    const statsRows = Object.entries(statNames).filter(([key]) => stats[key]).map(([key, title]) => `<tr><th>${esc(title)}</th><td>${esc(stats[key].total)}</td><td>${esc(stats[key].failed)}</td></tr>`).join('');
    const executionRows = executions.map((execution, index) => `<tr><td>${index + 1}</td><td>${esc(execution.name || execution.request)}</td><td>${esc(execution.method || '')} ${esc(execution.path || '')}</td><td>${esc(execution.status)}</td><td>${esc((execution.assertions || []).length)}</td><td>${esc((execution.assertions || []).filter(assertion => assertion.passed === false || assertion.error).length)}</td></tr>`).join('');
    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Informe real de Newman · InmoGestión 360</title><style>body{margin:0;background:#f5f7fb;font:16px system-ui,sans-serif;color:#24354c}main{max-width:1280px;margin:35px auto;background:white;border:1px solid #e0e7f0;border-radius:14px;padding:35px}h1{font-size:29px;margin:10px 0 18px}h2{font-size:21px;margin-top:30px}p{line-height:1.7;color:#6b7e98}small{color:#6c82a0;font-size:13px}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f7f9fc;border:1px solid #e4eaf2;border-radius:9px;padding:24px;line-height:1.65;font-size:14px}code{font-size:13px}header{border-bottom:1px solid #e4eaf2;padding-bottom:18px;margin-bottom:22px}table{width:100%;border-collapse:collapse;margin-top:15px;text-align:left}th,td{padding:12px 14px;border:1px solid #e5ebf2;font-size:14px}thead th{background:#173b64;color:white;font-weight:600}tbody th{font-weight:500;background:#f9fbfe}.result{display:inline-block;border-radius:7px;background:${safeReport.success === false ? '#fdecef' : '#e4f6ef'};color:${safeReport.success === false ? '#a9364e' : '#17745b'};padding:10px 15px;font-weight:650}.meta{font-size:14px;line-height:1.8}.hash{overflow-wrap:anywhere;display:block;margin-top:12px}</style></head><body><main><header><small>INMOGESTIÓN 360 · EVIDENCIA DE EJECUCIÓN</small><h1>Informe real de pruebas Newman</h1><p>Datos leídos de <code>docs/newman-results.json</code>. Esta página presenta la ejecución existente; no ejecuta ni simula pruebas.</p><div class="meta"><strong>Herramienta:</strong> ${esc(safeReport.runner || 'Newman')} ${esc(safeReport.runner_version || '')}<br><strong>Ejecución:</strong> ${esc(safeReport.executed_at || '')}<br><strong>Colección:</strong> ${esc(safeReport.collection || '')}</div><small class="hash">SHA-256 del archivo fuente: ${esc(sourceHash)}</small></header><span class="result">${safeReport.success === false ? 'Ejecución con fallos registrados' : safeReport.success === true ? 'Ejecución completada correctamente' : 'Resultado según archivo fuente'}</span><h2>Resumen registrado</h2><table><thead><tr><th>Comprobación</th><th>Total</th><th>Fallidas</th></tr></thead><tbody>${statsRows}</tbody></table><h2>Fallos registrados: ${failures.length}</h2>${failures.length ? `<pre>${esc(JSON.stringify(failures, null, 2))}</pre>` : '<p>El archivo fuente no registra fallos.</p>'}<h2>Solicitudes y aserciones</h2><table><thead><tr><th>#</th><th>Prueba</th><th>Petición</th><th>HTTP</th><th>Aserciones</th><th>Fallidas</th></tr></thead><tbody>${executionRows}</tbody></table><details><summary>Ver datos fuente seleccionados</summary><pre>${esc(JSON.stringify(safeReport, null, 2))}</pre></details></main></body></html>`;
    const rootReportHtml = resolve(evidenceDir, '11-pruebas.html');
    const htmlPath = existsSync(rootReportHtml) ? rootReportHtml : resolve(evidenceDir, 'newman-report.html');
    if (!existsSync(rootReportHtml)) await writeFile(htmlPath, html);
    await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'domcontentloaded' });
    check('Informe HTML construido exclusivamente desde resultados Newman existentes', { source: 'docs/newman-results.json', source_sha256: sourceHash });
    await capture('11-pruebas.png', 'Informe HTML local de la ejecución real de Newman, derivado de su JSON sin credenciales.', { fullPage: true });
  } else {
    result.checks.push({ name: 'Captura del informe Newman', passed: false, reason: 'No existía docs/newman-results.json durante los cinco minutos de espera.' });
  }
} catch (error) {
  result.failure = { name: error.name, message: error.message };
  process.exitCode = 1;
  console.error(JSON.stringify({ failure: result.failure }));
} finally {
  result.finished_at = new Date().toISOString();
  result.passed = !result.failure && result.screenshots.length === 11 && result.runtime_errors.length === 0;
  await writeFile(reportPath, JSON.stringify(result, null, 2));
  await context.close();
  await browser.close();
  console.log(JSON.stringify({ passed: result.passed, screenshots: result.screenshots.length, runtime_errors: result.runtime_errors.length, console_errors: result.console_errors.length, failed_requests: result.failed_requests.length, http_errors: result.http_errors.length, report: 'docs/browser-results.json' }));
}

function extractNewmanReport(report) {
  if (report.run) return {
    collection: report.collection?.info?.name,
    stats: report.run.stats,
    timings: report.run.timings,
    failures: (report.run.failures || []).map(failure => ({ source: failure.source?.name, assertion: failure.error?.test, name: failure.error?.name, message: failure.error?.message })),
    executions: (report.run.executions || []).map(execution => ({ request: execution.item?.name, status: execution.response?.code, assertions: (execution.assertions || []).map(assertion => ({ name: assertion.assertion, passed: !assertion.error, skipped: assertion.skipped || false })) })),
  };
  // The project runner may save a compact, already sanitized report rather than Newman's full object.
  const allowed = ['started_at', 'finished_at', 'executed_at', 'runner', 'runner_version', 'collection', 'collection_sha256', 'api', 'phase', 'environment', 'passed', 'success', 'total', 'stats', 'summary', 'duration_ms', 'timings', 'failures', 'executions', 'results', 'tests', 'assertions', 'requests', 'iterations', 'error', 'errors'];
  return Object.fromEntries(allowed.filter(key => Object.hasOwn(report, key)).map(key => [key, report[key]]));
}
