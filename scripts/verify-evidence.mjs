import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

const root = resolve(import.meta.dirname, '..');
const json = path => JSON.parse(readFileSync(resolve(root,path),'utf8'));
const sha = buffer => createHash('sha256').update(buffer).digest('hex');
const browser = json('docs/browser-results.json');
const newman = json('docs/newman-results.json');
const excel = json('docs/excel-results.json');
const expected = ['01-dashboard.png','02-catalogo.png','03-inmuebles.png','04-arrendatarios.png','05-contratos.png','06-pagos.png','07-garantias.png','08-consultas.png','09-reportes.png','10-swagger.png','11-pruebas.png'];
const pngSignature = Buffer.from([137,80,78,71,13,10,26,10]);
const files = [];
assert.equal(browser.passed,true);
for(const field of ['runtime_errors','console_errors','http_errors','failed_requests'])assert.equal(browser[field].length,0,field);
assert(browser.checks.every(check=>check.passed));
assert.equal(browser.screenshots.length,11);
for(const filename of expected){
  const path = 'docs/evidencias/' + filename;
  const buffer = readFileSync(resolve(root,path));
  assert(buffer.subarray(0,8).equals(pngSignature),filename+' no es PNG');
  const metadata = browser.screenshots.find(image=>image.filename===path); assert(metadata,filename);
  assert.equal(sha(buffer),metadata.sha256,filename+' cambió después de la captura');
  assert.equal(buffer.length,metadata.bytes);
  files.push({path,format:'PNG',width:buffer.readUInt32BE(16),height:buffer.readUInt32BE(20),bytes:buffer.length,sha256:sha(buffer),source_url:metadata.url,captured_at:metadata.captured_at});
}
assert.equal(newman.success,true); assert.equal(newman.failures.length,0);
assert.equal(newman.stats.requests.total,newman.executions.length);
assert.equal(newman.stats.assertions.total,newman.executions.reduce((sum,execution)=>sum+execution.assertions.length,0));
assert.equal(sha(readFileSync(resolve(root,newman.collection))),newman.collection_sha256,'La colección no corresponde al informe Newman.');
assert.equal(excel.failed,0);
for(const entry of excel.cases){
  const buffer = readFileSync(resolve(root,entry.filename));
  assert.equal(sha(buffer),entry.sha256);
  assert.equal(entry.sourceTotalUsd,entry.excelTotalUsd);
  assert.equal(entry.rowsMatch,true);
  files.push({path:entry.filename,format:'XLSX',bytes:buffer.length,sha256:sha(buffer),rows:entry.rows,total_usd:entry.excelTotalUsd,filters:entry.filters});
}
const localPreservation = resolve(root,'.local/qa-after-database-comparison.json');
if(existsSync(localPreservation))writeFileSync(resolve(root,'docs/data-preservation-results.json'),readFileSync(localPreservation));
const preservation = json('docs/data-preservation-results.json');
assert.equal(preservation.preexisting_rows_preserved,true);
assert.equal(preservation.preexisting_rows_unchanged,true);
assert.equal(Object.keys(preservation.tables).length,12);
const result = {verified_at:new Date().toISOString(),success:true,
  screenshots_verified:expected.length,browser_checks_passed:browser.checks.length,newman_requests:newman.stats.requests.total,newman_assertions_passed:newman.stats.assertions.total-newman.stats.assertions.failed,
  excel_checks_passed:excel.passed,preexisting_data_preserved:true,files};
writeFileSync(resolve(root,'docs/evidencias/evidence-manifest.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify({success:true,screenshots:expected.length,newman_assertions:result.newman_assertions_passed,browser_checks:result.browser_checks_passed,excel_checks:excel.passed,xlsx_files:excel.cases.length,preexisting_data_preserved:true},null,2));
