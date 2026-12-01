import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';

const root = resolve(import.meta.dirname, '..');
const require = createRequire(resolve(root, 'scripts/qa/package.json'));
const newman = require('newman');
const initial = process.argv.includes('--initial');
const api = 'http://localhost:3000/api';
const collectionFile = resolve(root, 'docs/InmoGestion360.postman_collection.json');
const source = readFileSync(collectionFile);
const collection = JSON.parse(source);
const accounts = JSON.parse(readFileSync(resolve(root, 'backend/.demo-credentials.json'), 'utf8')).users;
const admin = accounts.find(user => user.rol === 'ADMINISTRADOR');
const tenant = accounts.find(user => user.rol === 'ARRENDATARIO');
const agent = accounts.find(user => user.rol === 'AGENTE');
if (!admin || !tenant || !agent) throw new Error('Faltan cuentas locales de demostración para las pruebas.');
const secrets = new Set(accounts.map(account => account.password).filter(Boolean));
const redact = value => {
  let text = String(value ?? '');
  for (const secret of secrets) text = text.replaceAll(secret, '[REDACTADO]');
  return text.replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[JWT REDACTADO]').replace(/Bearer\s+[^\s"']+/gi, 'Bearer [REDACTADO]');
};
// Discover an existing contract belonging to somebody else without altering business data.
const preflight = await fetch(api + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: admin.email, password: admin.password }) });
if (!preflight.ok) throw new Error('La API no admite la cuenta local de administrador.');
const preflightSession = await preflight.json(); secrets.add(preflightSession.access_token);
const contractsResponse = await fetch(api + '/contratos?limit=100', { headers: { Authorization: 'Bearer ' + preflightSession.access_token } });
if (!contractsResponse.ok) throw new Error('No fue posible preparar el caso de aislamiento.');
const contracts = (await contractsResponse.json()).data;
const foreign = contracts.find(contract => Number(contract.arrendatario_id) !== Number(tenant.arrendatario_id));
if (!foreign) throw new Error('Falta un contrato ajeno para verificar pertenencia.');
const variables = { baseUrl: api, email: admin.email, password: admin.password, tenantEmail: tenant.email, tenantPassword: tenant.password, tenantId: tenant.arrendatario_id, agentEmail:agent.email, agentPassword:agent.password, contratoAjenoId: foreign.id };
const environment = { name: 'Credenciales locales solo en memoria', values: Object.entries(variables).map(([key,value]) => ({ key, value: String(value), enabled: true, type: ['password','tenantPassword','agentPassword'].includes(key) ? 'secret' : 'default' })) };
const paths = [];
function flatten(items, parents = []) { for (const item of items) item.item ? flatten(item.item, [...parents,item.name]) : paths.push({ group: parents.join(' / '), name: item.name }); }
flatten(collection.item);
console.log(`Ejecutando colección real con Newman ${require('newman/package.json').version}; credenciales únicamente en memoria.`);
const summary = await new Promise((resolveRun, rejectRun) => {
  newman.run({ collection, environment, reporters: [], timeoutRequest: 15000, timeoutScript: 10000, insecure: false, color: 'off' }, (error, result) => error ? rejectRun(new Error(redact(error.message))) : resolveRun(result))
    .on('request', (error, args) => {
      if (args.response && /\/auth\/login(?:\?|$)/.test(args.request.url.toString())) {
        try { const token = args.response.json().access_token; if (token) secrets.add(token); } catch {}
      }
      console.log(`${args.cursor.position + 1}. ${redact(args.item.name)}: ${error ? 'ERROR DE CONEXIÓN' : args.response.code}`);
    });
});
const executions = summary.run.executions.map((execution, index) => {
  const requestUrl = execution.request.url.toString();
  const path = requestUrl.startsWith(api) ? requestUrl.slice(api.length) : new URL(requestUrl).pathname;
  return { sequence: index + 1, ...paths[index], method: execution.request.method, path: redact(path), status: execution.response?.code ?? null,
    duration_ms: execution.response?.responseTime ?? null, response_bytes: execution.response?.responseSize ?? null,
    assertions: (execution.assertions || []).map(assertion => ({ name: redact(assertion.assertion), passed: !assertion.error, ...(assertion.error ? { error: redact(assertion.error.message) } : {}) })),
    ...(execution.requestError ? { request_error: redact(execution.requestError.message) } : {}) };
});
const failures = summary.run.failures.map(failure => ({ name: redact(failure.source?.name || failure.parent?.name || 'Comprobación'), stage: redact(failure.at), error: redact(failure.error?.message || failure.error?.name || 'Falló') }));
const report = { executed_at: new Date().toISOString(), runner: 'Newman', runner_version: require('newman/package.json').version,
  collection: 'docs/InmoGestion360.postman_collection.json', collection_sha256: createHash('sha256').update(source).digest('hex'), api,
  phase: initial ? 'original_before_corrections' : 'corrected_collection', credentials: 'Solo memoria; no se exportaron entornos, contraseñas ni tokens.',
  success: failures.length === 0 && !summary.run.stats.requests.failed,
  stats: Object.fromEntries(Object.entries(summary.run.stats).map(([key,stat]) => [key, { total: stat.total, failed: stat.failed }])),
  duration_ms: summary.run.timings.completed - summary.run.timings.started, executions, failures };
const output = initial ? 'docs/newman-initial-results.json' : 'docs/newman-results.json';
const json = JSON.stringify(report, null, 2);
for (const secret of secrets) if (secret && json.includes(secret)) throw new Error('Se bloqueó un informe que contenía un secreto.');
if (/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(json)) throw new Error('Se bloqueó un informe que contenía un JWT.');
writeFileSync(resolve(root, output), json);
if (!initial) {
  const htmlEscape = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const rows = executions.map(execution => `<tr><td>${execution.sequence}</td><td>${htmlEscape(execution.group)}</td><td>${htmlEscape(execution.name)}</td><td>${execution.method}</td><td>${execution.status}</td><td>${execution.assertions.filter(a => a.passed).length}/${execution.assertions.length}</td><td>${execution.duration_ms} ms</td></tr>`).join('');
  mkdirSync(resolve(root, 'docs/evidencias'), { recursive: true });
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Resultados reales de Newman · InmoGestión 360</title><style>body{margin:0;background:#f5f7fb;color:#18324f;font:16px system-ui,sans-serif}main{max-width:1400px;margin:32px auto;padding:0 28px}h1{font-size:30px}h2{font-size:18px}p{line-height:1.6}.metrics{display:flex;gap:20px;margin:24px 0}.metric{padding:22px;background:white;border:1px solid #dae2ec;border-radius:10px;flex:1}.metric strong{font-size:30px;display:block;margin-top:10px}.passed{color:#087c50}.failed{color:#a51f34}table{border-collapse:collapse;width:100%;background:white;font-size:14px}th,td{text-align:left;padding:12px;border-bottom:1px solid #e1e7ee}th{background:#18324f;color:white}code{font-size:13px;word-break:break-all}.source{font-size:14px;color:#5b6f87}</style></head><body><main><p>InmoGestión 360 · Verificación de API</p><h1>Resultados reales de Newman</h1><p>Informe generado a partir de la ejecución de la colección contra <strong>${api}</strong>. No representa una ventana de Postman.</p><div class="metrics"><div class="metric">Solicitudes<strong>${report.stats.requests.total}</strong></div><div class="metric">Aserciones correctas<strong>${report.stats.assertions.total - report.stats.assertions.failed}/${report.stats.assertions.total}</strong></div><div class="metric">Fallos<strong class="${report.success?'passed':'failed'}">${failures.length}</strong></div><div class="metric">Duración<strong>${(report.duration_ms/1000).toFixed(2)} s</strong></div></div><p><strong>${report.success?'Ejecución aprobada':'Ejecución con fallos'}</strong> · Newman ${report.runner_version} · ${htmlEscape(report.executed_at)}</p><p class="source">Fuente: docs/newman-results.json. Credenciales usadas solo en memoria. SHA256 de la colección: <code>${report.collection_sha256}</code></p><table><thead><tr><th>#</th><th>Módulo</th><th>Solicitud</th><th>Método</th><th>HTTP</th><th>Aserciones</th><th>Tiempo</th></tr></thead><tbody>${rows}</tbody></table></main></body></html>`;
  writeFileSync(resolve(root, 'docs/evidencias/11-pruebas.html'), html);
}
console.log(`Resultado: ${report.stats.requests.total} solicitudes, ${report.stats.assertions.total} aserciones, ${failures.length} fallos. Resumen seguro: ${output}`);
process.exitCode = report.success ? 0 : 1;
