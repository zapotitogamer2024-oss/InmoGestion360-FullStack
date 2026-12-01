import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const test = (expression, name = 'Validar respuesta') => [{ listen: 'test', script: { type: 'text/javascript', exec: [
  `pm.test(${JSON.stringify(name)}, function () {`,
  ...expression.split('\n').map(line => '  ' + line),
  '});',
] } }];
function item(name, method, path, body, expected = 'pm.expect(pm.response.code).to.be.oneOf([200,201]);') {
  return { name, request: { method, header: body ? [{ key: 'Content-Type', value: 'application/json' }] : [],
    auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}', type: 'string' }] },
    url: '{{baseUrl}}' + path, ...(body ? { body: { mode: 'raw', raw: JSON.stringify(body, null, 2), options: { raw: { language: 'json' } } } } : {}) }, event: test(expected, name) };
}
function numericVariables(body) {
  return body.replace(/"\{\{(oficinaId|propietarioId|clienteId|arrendatarioId|inmuebleId|contratoId|obligacionId)\}\}"/g, '{{$1}}');
}
const group = (name, items) => ({ name, item: items });
const fixtures = {
  oficinas: { codigo: 'QA-OFICINA', nombre: 'Oficina ficticia', direccion: 'Calle de pruebas', ciudad: 'Machala', canton: 'Machala', telefono: '0990000000', correo: 'oficina@example.test', estado: 'ACTIVO' },
  propietarios: { identificacion: 'QA-PROPIETARIO', nombres: 'Ana', apellidos: 'Ficticia', telefono: '0990000000', correo: 'propietario@example.test', direccion: 'Calle de pruebas', ciudad: 'Machala', estado: 'ACTIVO' },
  clientes: { identificacion: 'QA-CLIENTE', nombres: 'Luis', apellidos: 'Ficticio', telefono: '0990000000', correo: 'cliente@example.test', ciudad: 'Machala', estado: 'ACTIVO' },
  arrendatarios: { identificacion: 'QA-ARRENDATARIO', nombres: 'Rosa', apellidos: 'Ficticia', telefono: '0990000000', correo: 'arrendatario@example.test', direccion: 'Calle de pruebas', ciudad: 'Machala', ocupacion: 'Docente', referencias: 'Referencia ficticia', estado: 'ACTIVO' },
  inmuebles: { referencia: 'QA-INMUEBLE', titulo: 'Casa de pruebas', tipo: 'CASA', superficie: 120, direccion: 'Calle de pruebas', ciudad: 'Machala', canton: 'Machala', zona: 'Centro', descripcion: 'Ejemplo ficticio', modalidad: 'ALQUILER', precio_alquiler: 500, propietario_id: '{{propietarioId}}', oficina_id: '{{oficinaId}}', oficina_llaves_id: '{{oficinaId}}', habitaciones: 3, banos: 2, cocinas: 1, parcela: 150, estado: 'DISPONIBLE' },
};
const variables = { oficinas: 'oficinaId', propietarios: 'propietarioId', clientes: 'clienteId', arrendatarios: 'arrendatarioId', inmuebles: 'inmuebleId' };
const crud = Object.entries(fixtures).map(([resource, fixture]) => group(resource, [
  item('Listar, filtrar y paginar', 'GET', `/${resource}?page=1&limit=10&sort=id&order=DESC`),
  item('Crear registro ficticio', 'POST', `/${resource}`, fixture, `pm.expect(pm.response.code).to.be.oneOf([200,201]);\nif(pm.response.code<300) pm.collectionVariables.set('${variables[resource]}',pm.response.json().id);`),
  item('Consultar detalle', 'GET', `/${resource}/{{${variables[resource]}}}`),
  item('Editar registro', 'PATCH', `/${resource}/{{${variables[resource]}}}`, resource === 'inmuebles' ? { descripcion: 'Ejemplo actualizado por Postman' } : { telefono: '0990000001' }),
]));
const login = item('Iniciar sesión (configurar email y password localmente)', 'POST', '/auth/login', { email: '{{email}}', password: '{{password}}' }, 'pm.expect(pm.response.code).to.be.oneOf([200,201]);\npm.collectionVariables.set("token",pm.response.json().access_token);\npm.expect(JSON.stringify(pm.response.json())).not.to.include("password_hash");');
login.request.auth = { type: 'noauth' };
const unauthorized = item('Acceso sin JWT rechazado', 'GET', '/inmuebles', null, 'pm.response.to.have.status(401);'); unauthorized.request.auth = { type: 'noauth' };
const collection = {
  info: { name: 'InmoGestión 360 — API y validaciones', description: 'Ejecutar contra la instalación local con seed. Configurar email/password sin guardar credenciales reales en la colección. Crear fixtures en orden. Las pruebas negativas deben devolver 4xx. Para pertenencia, sustituir token por el del arrendatario y contratoAjenoId por el ID de otro arrendatario.', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
  variable: ['baseUrl', 'token', 'email', 'password', 'oficinaId', 'propietarioId', 'clienteId', 'arrendatarioId', 'inmuebleId', 'contratoId', 'contratoRenovadoId', 'clienteEliminarId', 'obligacionId', 'visitaId', 'contratoAjenoId'].map(key => ({ key, value: key === 'baseUrl' ? 'http://localhost:3000/api' : '', type: 'string' })),
  item: [
    group('Autenticación y salud', [login, item('Usuario autenticado', 'GET', '/auth/me'), item('Salud', 'GET', '/health'), unauthorized]),
    ...crud,
    group('Visitas', [item('Listar historial', 'GET', '/visitas?inmueble_id={{inmuebleId}}'), item('Programar', 'POST', '/visitas', { inmueble_id: '{{inmuebleId}}', cliente_id: '{{clienteId}}', fecha: '{{$isoTimestamp}}', hora: '10:30', estado: 'PROGRAMADA' }), item('Reprogramar (usar fecha YYYY-MM-DD)', 'PATCH', '/visitas/{{visitaId}}', { hora: '11:30' }), item('Cancelar', 'PATCH', '/visitas/{{visitaId}}', { estado: 'CANCELADA' })]),
    group('Contratos', [item('Listar', 'GET', '/contratos'), item('Crear (ajustar fechas)', 'POST', '/contratos', { codigo: 'QA-CONTRATO', inmueble_id: '{{inmuebleId}}', propietario_id: '{{propietarioId}}', arrendatario_id: '{{arrendatarioId}}', oficina_id: '{{oficinaId}}', fecha_inicio: '2026-11-01', fecha_fin: '2027-11-01', canon_mensual: 500, garantia: 1000, dia_vencimiento: 5, estado: 'PENDIENTE' }, 'pm.expect(pm.response.code).to.be.oneOf([200,201]);\nif(pm.response.code<300) pm.collectionVariables.set("contratoId",pm.response.json().id);'), item('Activar', 'POST', '/contratos/{{contratoId}}/activar', {}), item('Renovar (ajustar fechas)', 'POST', '/contratos/{{contratoId}}/renovar', { codigo: 'QA-RENOVACION', fecha_inicio: '2027-11-02', fecha_fin: '2028-11-01', canon_mensual: 550 }), item('Finalizar', 'POST', '/contratos/{{contratoId}}/finalizar', {}), item('Cancelar', 'POST', '/contratos/{{contratoId}}/cancelar', {})]),
    group('Obligaciones y pagos', [item('Listar obligaciones', 'GET', '/obligaciones?contrato_id={{contratoId}}'), item('Crear período (ajustar fecha)', 'POST', '/obligaciones', { contrato_id: '{{contratoId}}', periodo: '2026-11-01', fecha_vencimiento: '2026-11-05', valor_mensual: 500 }, 'pm.expect(pm.response.code).to.be.oneOf([200,201]);\nif(pm.response.code<300) pm.collectionVariables.set("obligacionId",pm.response.json().id);'), item('Pago parcial', 'POST', '/pagos', { obligacion_id: '{{obligacionId}}', valor: 200, metodo: 'TRANSFERENCIA', comprobante: 'QA-ABONO' }), item('Pago restante', 'POST', '/pagos', { obligacion_id: '{{obligacionId}}', valor: 300, metodo: 'EFECTIVO' }), item('Listar pagos', 'GET', '/pagos?contrato_id={{contratoId}}')]),
    group('Garantías', [item('Resumen', 'GET', '/garantias?contrato_id={{contratoId}}'), item('Recepción', 'POST', '/garantias', { contrato_id: '{{contratoId}}', tipo: 'RECEPCION', valor: 1000, motivo: 'Recepción de garantía' }), item('Descuento justificado', 'POST', '/garantias', { contrato_id: '{{contratoId}}', tipo: 'DESCUENTO', valor: 100, motivo: 'Reparación documentada' }), item('Devolución parcial', 'POST', '/garantias', { contrato_id: '{{contratoId}}', tipo: 'DEVOLUCION', valor: 400, motivo: 'Devolución parcial' })]),
    group('Dashboard y reportes', [item('Indicadores y gráficos', 'GET', '/dashboard'), item('Reporte de contratos', 'GET', '/reportes?tipo=contratos'), item('Excel', 'GET', '/reportes/excel?tipo=contratos', null, 'pm.response.to.have.status(200);\npm.expect(pm.response.headers.get("Content-Type")).to.include("spreadsheetml");')]),
    group('Pruebas inválidas', [item('Sobrepago rechazado', 'POST', '/pagos', { obligacion_id: '{{obligacionId}}', valor: 9999999, metodo: 'EFECTIVO' }, 'pm.expect(pm.response.code).to.be.within(400,499);'), item('Importe negativo rechazado', 'POST', '/pagos', { obligacion_id: '{{obligacionId}}', valor: -1, metodo: 'EFECTIVO' }, 'pm.expect(pm.response.code).to.be.within(400,499);'), item('Período duplicado rechazado', 'POST', '/obligaciones', { contrato_id: '{{contratoId}}', periodo: '2026-11-01', fecha_vencimiento: '2026-11-05', valor_mensual: 500 }, 'pm.expect(pm.response.code).to.be.within(400,499);'), item('Descuento excesivo rechazado', 'POST', '/garantias', { contrato_id: '{{contratoId}}', tipo: 'DESCUENTO', valor: 9999999, motivo: 'No debe aceptarse' }, 'pm.expect(pm.response.code).to.be.within(400,499);'), item('Datos ajenos (usar JWT de arrendatario)', 'GET', '/contratos/{{contratoAjenoId}}', null, 'pm.expect(pm.response.code).to.be.oneOf([403,404]);'), item('Eliminar propietario relacionado rechazado', 'DELETE', '/propietarios/{{propietarioId}}', null, 'pm.expect(pm.response.code).to.be.within(400,499);')]),
  ],
};
// Postman substitutes variables before parsing JSON: numeric FK placeholders must stay unquoted.
function finalize(items) {
  for (const entry of items) {
    if (entry.item) finalize(entry.item);
    if (entry.request?.body?.raw) {
      const body = JSON.parse(entry.request.body.raw);
      if (entry.request.url.endsWith('/contratos') && entry.request.method === 'POST') delete body.estado;
      if (body.fecha === '{{$isoTimestamp}}') body.fecha = '{{qaVisitDate}}';
      const renewal = entry.request.url.endsWith('/renovar');
      if (body.fecha_inicio) body.fecha_inicio = renewal ? '{{qaRenewalStart}}' : '{{qaContractStart}}';
      if (body.fecha_fin) body.fecha_fin = renewal ? '{{qaRenewalEnd}}' : '{{qaContractEnd}}';
      if (body.periodo) body.periodo = '{{qaPeriod}}';
      if (body.fecha_vencimiento) body.fecha_vencimiento = '{{qaDueDate}}';
      for (const field of ['codigo','identificacion','referencia']) if (typeof body[field] === 'string' && body[field].startsWith('QA-')) body[field] += '-{{qaRunId}}';
      entry.request.body.raw = numericVariables(JSON.stringify(body, null, 2));
    }
    if (entry.request?.url.endsWith('/visitas') && entry.request.method === 'POST') entry.event = test('pm.response.to.have.status(201);\npm.expect(pm.response.json().id).to.be.a("number").above(0);\npm.collectionVariables.set("visitaId",pm.response.json().id);', entry.name);
    if (entry.request?.url.endsWith('/renovar')) entry.event = test('pm.response.to.have.status(201);\npm.expect(pm.response.json().contrato_origen_id).to.equal(Number(pm.collectionVariables.get("contratoId")));\npm.collectionVariables.set("contratoRenovadoId",pm.response.json().id);', entry.name);
    if (entry.request?.url.endsWith('/cancelar')) entry.request.url = '{{baseUrl}}/contratos/{{contratoRenovadoId}}/cancelar';
  }
}
collection.item.push(group('Eliminar registro sin relaciones (CRUD)', [
  item('Crear cliente independiente para eliminación', 'POST', '/clientes', { ...fixtures.clientes, identificacion: 'QA-ELIMINAR' }, 'pm.expect(pm.response.code).to.be.oneOf([200,201]);\nif(pm.response.code<300) pm.collectionVariables.set("clienteEliminarId",pm.response.json().id);'),
  item('Eliminar cliente independiente', 'DELETE', '/clientes/{{clienteEliminarId}}'),
]));
const contractGroup = collection.item.find(group => group.name === 'Contratos');
contractGroup.item.splice(3, 0,
  item('Crear contrato pendiente con período superpuesto', 'POST', '/contratos', { codigo: 'QA-SOLAPADO', inmueble_id:'{{inmuebleId}}', propietario_id:'{{propietarioId}}', arrendatario_id:'{{arrendatarioId}}', oficina_id:'{{oficinaId}}', fecha_inicio:'relative', fecha_fin:'relative', canon_mensual:500, garantia:1000, dia_vencimiento:5 }, 'pm.response.to.have.status(201);\npm.collectionVariables.set("contratoSuperpuestoId",pm.response.json().id);'),
  item('Activación superpuesta rechazada con 409', 'POST', '/contratos/{{contratoSuperpuestoId}}/activar', {}, 'pm.response.to.have.status(409);')
);
const tenantLogin = item('Autenticar arrendatario para verificar aislamiento', 'POST', '/auth/login', { email:'{{tenantEmail}}', password:'{{tenantPassword}}' }, 'pm.response.to.have.status(201);\nconst data=pm.response.json();\npm.expect(data.user.rol).to.equal("ARRENDATARIO");\npm.expect(data.user.arrendatario_id).to.equal(Number(pm.environment.get("tenantId")));\npm.collectionVariables.set("tenantToken",data.access_token);');
tenantLogin.request.auth={type:'noauth'};
const agentLogin = item('Autenticar agente para verificar permisos', 'POST', '/auth/login', { email:'{{agentEmail}}', password:'{{agentPassword}}' }, 'pm.response.to.have.status(201);\nconst data=pm.response.json();\npm.expect(data.user.rol).to.equal("AGENTE");\npm.collectionVariables.set("agentToken",data.access_token);');
agentLogin.request.auth={type:'noauth'};
const mine = item('Arrendatario consulta exclusivamente sus contratos', 'GET', '/contratos?limit=100', null, 'pm.response.to.have.status(200);\nconst data=pm.response.json().data;\npm.expect(data).to.be.an("array").that.is.not.empty;\ndata.forEach(c=>pm.expect(c.arrendatario_id).to.equal(Number(pm.environment.get("tenantId"))));');
mine.request.auth.bearer[0].value='{{tenantToken}}';
const forged = item('Identificador ajeno no amplía el acceso del arrendatario', 'GET', '/contratos?arrendatario_id={{arrendatarioId}}', null, 'pm.response.to.have.status(200);\npm.expect(pm.response.json().data).to.be.an("array").that.is.empty;');
forged.request.auth.bearer[0].value='{{tenantToken}}';
const agentUsers = item('Agente no puede consultar usuarios', 'GET', '/usuarios', null, 'pm.response.to.have.status(403);');
agentUsers.request.auth.bearer[0].value='{{agentToken}}';
const agentPay = item('Agente no puede registrar pagos', 'POST', '/pagos', {obligacion_id:'{{obligacionId}}',valor:1,metodo:'EFECTIVO'}, 'pm.response.to.have.status(403);');
agentPay.request.auth.bearer[0].value='{{agentToken}}';
const invalidGroup = collection.item.find(group=>group.name==='Pruebas inválidas');
const exactCodes=[409,400,409,409,404,409];
invalidGroup.item.forEach((entry,index)=>{entry.event=test(`pm.response.to.have.status(${exactCodes[index]});`,entry.name);});
const foreignRequest=invalidGroup.item.find(entry=>entry.name.startsWith('Datos ajenos'));
foreignRequest.name='Arrendatario no puede consultar contrato ajeno';
foreignRequest.request.auth.bearer[0].value='{{tenantToken}}';
foreignRequest.event=test('pm.response.to.have.status(404);',foreignRequest.name);
collection.item.splice(collection.item.indexOf(invalidGroup),0,group('Autorización de agente y arrendatario',[tenantLogin,mine,forged,agentLogin,agentUsers,agentPay]));
for(const key of ['tenantEmail','tenantPassword','tenantId','tenantToken','agentEmail','agentPassword','agentToken','contratoSuperpuestoId','qaRunId','qaContractStart','qaContractEnd','qaRenewalStart','qaRenewalEnd','qaPeriod','qaDueDate','qaVisitDate'])collection.variable.push({key,value:'',type:'string'});
collection.info.description='Colección ejecutable completa contra localhost:3000. Usa scripts/run-newman.mjs para inyectar las credenciales locales de los tres roles solo en memoria. Fechas relativas a Ecuador y referencias únicas por ejecución. Solo se elimina el cliente ficticio creado por esta misma ejecución; no se eliminan datos preexistentes. Pruebas con nombre y códigos de rechazo precisos.';
collection.event=[{listen:'prerequest',script:{type:'text/javascript',exec:[
  'if (!pm.collectionVariables.get("qaRunId")) {',
  '  const local=new Date(Date.now()-5*60*60*1000); const y=local.getUTCFullYear(), m=local.getUTCMonth();',
  '  const date=(year,month,day)=>new Date(Date.UTC(year,month,day)).toISOString().slice(0,10);',
  '  pm.collectionVariables.set("qaRunId",Date.now().toString(36).toUpperCase());',
  '  pm.collectionVariables.set("qaContractStart",date(y,m,1));',
  '  pm.collectionVariables.set("qaContractEnd",date(y+1,m,0));',
  '  pm.collectionVariables.set("qaRenewalStart",date(y+1,m,1));',
  '  pm.collectionVariables.set("qaRenewalEnd",date(y+2,m,0));',
  '  pm.collectionVariables.set("qaPeriod",date(y,m,1));',
  '  pm.collectionVariables.set("qaDueDate",date(y,m,5));',
  '  pm.collectionVariables.set("qaVisitDate",new Date(local.getTime()+7*86400000).toISOString().slice(0,10));',
  '}',
]}}];
finalize(collection.item);
writeFileSync(resolve(import.meta.dirname, '../docs/InmoGestion360.postman_collection.json'), JSON.stringify(collection, null, 2));
console.log('Colección Postman generada sin credenciales.');
