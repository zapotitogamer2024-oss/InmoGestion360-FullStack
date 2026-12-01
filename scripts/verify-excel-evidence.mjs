import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

// Download and inspect the API's original XLSX bytes. This script never edits business data.
const root = resolve(import.meta.dirname, '..');
const requireBackend = createRequire(resolve(root, 'backend/package.json'));
const ExcelJS = requireBackend('exceljs');
const JSZip = requireBackend('jszip');
const base = (process.env.API_URL || 'http://localhost:3000/api').replace(/\/$/, '');
const evidenceDirectory = resolve(root, 'docs/evidencias');
mkdirSync(evidenceDirectory, { recursive: true });
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());
const firstOfMonth = `${today.slice(0, 7)}-01`;
const monthNumber = Number(today.slice(5, 7));
const lastDay = new Date(Date.UTC(Number(today.slice(0, 4)), monthNumber, 0)).getUTCDate();
const lastOfMonth = `${today.slice(0, 7)}-${String(lastDay).padStart(2, '0')}`;
const output = {
  executedAt: new Date().toISOString(), businessDate: today, timeZone: 'America/Guayaquil',
  base, engine: `ExcelJS ${requireBackend('exceljs/package.json').version}`,
  mode: 'Descarga original y lectura independiente; sin cambios en datos ni en libros exportados.',
  currency: 'USD', passed: 0, failed: 0, checks: [], cases: [],
};

function record(name, action) {
  try { action(); output.checks.push({ name, ok: true }); output.passed += 1; }
  catch (error) { output.checks.push({ name, ok: false, error: error.message }); output.failed += 1; }
}
async function getJson(path, token) {
  const response = await fetch(`${base}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  assert.equal(response.status, 200, `La consulta de solo lectura ${path} devolvió HTTP ${response.status}.`);
  return response.json();
}
async function reportRows(filters, token) {
  const query = new URLSearchParams({ ...filters, sort: 'id', order: 'DESC', limit: '100', page: '1' });
  const first = await getJson(`/reportes?${query}`, token);
  const rows = [...first.data];
  for (let page = 2; rows.length < first.total; page += 1) {
    query.set('page', String(page));
    const next = await getJson(`/reportes?${query}`, token);
    assert(next.data.length, 'La paginación terminó antes del total declarado.');
    rows.push(...next.data);
  }
  assert.equal(rows.length, Number(first.total));
  return rows;
}
const fingerprint = rows => createHash('sha256').update(JSON.stringify(rows)).digest('hex');
const cents = value => Math.round(Number(value) * 100);

async function verifyCase({ name, filters, filename, requireRows }, token) {
  const started = Date.now();
  const prefix = `${name}: `;
  let rows, bytes, response, stable = false;
  // A simultaneous user payment must not create a false reconciliation failure.
  for (let attempt = 0; attempt < 3 && !stable; attempt += 1) {
    const before = await reportRows(filters, token);
    const query = new URLSearchParams({ ...filters, sort: 'id', order: 'DESC' });
    response = await fetch(`${base}/reportes/excel?${query}`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(response.status, 200, `Exportación HTTP ${response.status}.`);
    bytes = Buffer.from(await response.arrayBuffer());
    rows = await reportRows(filters, token);
    stable = fingerprint(before) === fingerprint(rows);
  }
  record(prefix + 'fuente JSON estable antes y después de la descarga', () => assert(stable));
  record(prefix + 'Content-Type XLSX y nombre de archivo', () => {
    assert.match(response.headers.get('content-type') || '', /application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet/i);
    assert.match(response.headers.get('content-disposition') || '', /attachment;.*\.xlsx/i);
  });
  record(prefix + 'firma ZIP PK de un archivo XLSX real', () => assert.equal(bytes.subarray(0, 4).toString('hex'), '504b0304'));
  record(prefix + 'datos presentes cuando se exigen', () => { if (requireRows) assert(rows.length > 0); });

  const archive = await JSZip.loadAsync(bytes, { checkCRC32: true });
  const archiveNames = Object.keys(archive.files).filter(name => !archive.files[name].dir);
  const worksheetPath = 'xl/worksheets/sheet1.xml';
  record(prefix + 'estructura OpenXML y CRC del ZIP válidos', () => {
    for (const name of ['[Content_Types].xml', 'xl/workbook.xml', worksheetPath]) assert(archive.file(name), `Falta ${name}.`);
  });
  const worksheetXml = await archive.file(worksheetPath).async('string');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes);
  const sheet = workbook.worksheets[0];
  record(prefix + 'ExcelJS abre el libro y encuentra una hoja', () => assert.equal(workbook.worksheets.length, 1));
  const actualHeaders = [];
  sheet.getRow(1).eachCell({ includeEmpty: false }, cell => actualHeaders.push(String(cell.value)));
  const keys = rows.length ? Object.keys(rows[0]) : [];
  const expectedHeaders = keys.map(key => key.replace(/_/g, ' ').toUpperCase());
  const amountColumn = keys.indexOf('valor') + 1;
  const sourceTotalCents = rows.reduce((sum, row) => sum + cents(row.valor), 0);
  let excelTotalCents = 0;
  const numericCellReferences = [];
  record(prefix + 'cabeceras y cantidad de filas coinciden con JSON', () => {
    if (rows.length) {
      assert.deepEqual(actualHeaders, expectedHeaders);
      assert.equal(sheet.actualRowCount - 1, rows.length);
    } else {
      assert.equal(sheet.actualRowCount, 1);
      assert.match(String(sheet.getCell('A1').value), /No se encontraron registros/);
    }
  });
  record(prefix + 'todas las filas y columnas coinciden con la API', () => {
    for (let index = 0; index < rows.length; index += 1) {
      for (let column = 0; column < keys.length; column += 1) {
        const key = keys[column], expected = rows[index][key];
        const cell = sheet.getCell(index + 2, column + 1), actual = cell.value;
        if (key === 'valor') {
          assert.equal(typeof actual, 'number', `${cell.address} debe ser numérica.`);
          assert.equal(cents(actual), cents(expected), `Importe diferente en ${cell.address}.`);
        } else if (expected === null) assert(actual === null || actual === '', `Se esperaba celda vacía en ${cell.address}.`);
        else assert.equal(actual, expected, `Valor diferente en ${cell.address} (${key}).`);
      }
    }
  });
  record(prefix + 'importes son celdas numéricas y su suma coincide al centavo', () => {
    if (rows.length) assert(amountColumn > 0);
    for (let index = 0; index < rows.length; index += 1) {
      const cell = sheet.getCell(index + 2, amountColumn);
      assert.equal(cell.type, ExcelJS.ValueType.Number);
      assert.equal(typeof cell.value, 'number');
      numericCellReferences.push(cell.address);
      excelTotalCents += cents(cell.value);
    }
    assert.equal(excelTotalCents, sourceTotalCents);
  });
  record(prefix + 'XML conserva importes numéricos sin shared strings', () => {
    for (const reference of numericCellReferences) {
      const match = worksheetXml.match(new RegExp(`<c\\b([^>]*\\br="${reference}"[^>]*)>([\\s\\S]*?)<\\/c>`));
      assert(match, `No existe ${reference} en el XML.`);
      assert(!/\bt="(?:s|inlineStr|str)"/.test(match[1]), `${reference} se serializó como texto.`);
      assert.match(match[2], /<v>-?\d+(?:\.\d+)?<\/v>/);
    }
  });
  const path = resolve(evidenceDirectory, filename);
  writeFileSync(path, bytes);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  record(prefix + 'archivo guardado sin alterar los bytes descargados', () => {
    assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'), sha256);
  });
  output.cases.push({
    name, filters, rows: rows.length, columns: keys.length, sourceRowsSha256: fingerprint(rows),
    sourceTotalUsd: (sourceTotalCents / 100).toFixed(2), excelTotalUsd: (excelTotalCents / 100).toFixed(2),
    numericAmountCells: numericCellReferences.length, amountRange: numericCellReferences.length ? `${numericCellReferences[0]}:${numericCellReferences.at(-1)}` : null,
    contentType: response.headers.get('content-type'), contentDisposition: response.headers.get('content-disposition'),
    filename: `docs/evidencias/${filename}`, sha256, bytes: bytes.length,
    worksheets: workbook.worksheets.map(sheet => sheet.name), zipEntries: archiveNames.length,
    rowsMatch: stable && !output.checks.some(check => check.name.startsWith(prefix) && !check.ok), milliseconds: Date.now() - started,
  });
}

try {
  const health = await getJson('/health');
  record('La API confirma conexión real con PostgreSQL', () => { assert.equal(health.status, 'ok'); assert.equal(health.database, 'PostgreSQL'); });
  const credentialFile = JSON.parse(readFileSync(resolve(root, 'backend/.demo-credentials.json'), 'utf8').replace(/^\uFEFF/, ''));
  const credentials = Array.isArray(credentialFile) ? credentialFile : credentialFile.users;
  const admin = credentials.find(user => user.rol === 'ADMINISTRADOR');
  assert(admin, 'No existe un usuario local administrador para verificar la exportación.');
  const login = await fetch(`${base}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: admin.email, password: admin.password }),
  });
  assert(login.ok, `Autenticación local HTTP ${login.status}.`);
  const authentication = await login.json();
  assert(authentication.access_token, 'La autenticación no devolvió un token.');
  const token = authentication.access_token;

  await verifyCase({ name: 'Ingresos del mes actual de Ecuador', filters: { tipo: 'ingresos', desde: firstOfMonth, hasta: lastOfMonth }, filename: 'ingresos-mes-actual.xlsx', requireRows: false }, token);
  const incomes = await reportRows({ tipo: 'ingresos' }, token);
  assert(incomes.length > 0, 'No hay ingresos existentes para verificar un Excel con datos.');
  const tenantCounts = new Map();
  for (const row of incomes) tenantCounts.set(row.arrendatario_id, (tenantCounts.get(row.arrendatario_id) || 0) + 1);
  const tenantId = [...tenantCounts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  await verifyCase({ name: 'Ingresos filtrados por arrendatario con movimientos', filters: { tipo: 'ingresos', arrendatario_id: String(tenantId) }, filename: 'ingresos-verificado.xlsx', requireRows: true }, token);
} catch (error) {
  output.failed += 1;
  output.checks.push({ name: 'Ejecución de la verificación independiente', ok: false, error: error.message });
}
writeFileSync(resolve(root, 'docs/excel-results.json'), JSON.stringify(output, null, 2) + '\n');
console.log(JSON.stringify({ passed: output.passed, failed: output.failed, businessDate: output.businessDate, cases: output.cases.map(({ name, filters, rows, sourceTotalUsd, excelTotalUsd, filename, sha256 }) => ({ name, filters, rows, sourceTotalUsd, excelTotalUsd, filename, sha256 })) }, null, 2));
if (output.failed) process.exitCode = 1;
