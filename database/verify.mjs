import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { createHash } from 'node:crypto';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(resolve(projectRoot, 'backend/package.json'));
require('dotenv').config({path:resolve(projectRoot,'.env'),quiet:true});
const { Client, types } = require('pg');
types.setTypeParser(1082,v=>v);
const config={host:process.env.DB_HOST,port:Number(process.env.DB_PORT||5432),user:process.env.DB_USERNAME||process.env.DB_USER,password:process.env.DB_PASSWORD,database:process.env.DB_DATABASE||process.env.DB_NAME};
assert.equal(config.database,'inmogestion360','La verificación solo puede ejecutar fixtures en inmogestion360.');
const client=new Client(config);
const report={executed_at:new Date().toISOString(),database:'inmogestion360',env_sha256:createHash('sha256').update(readFileSync(resolve(projectRoot,'.env'))).digest('hex'),checks:[],counts:{},success:false};
const pass=(name,detail)=>report.checks.push({name,passed:true,...(detail?{detail}:{})});
const expectReject=async(name,sql,params,code)=>{
  await client.query('SAVEPOINT invariant_check');
  try { await client.query(sql,params); throw new Error(`${name}: la operación inválida fue aceptada`); }
  catch(e){assert.equal(e.code,code,`${name}: ${e.message}`);pass(name,`PostgreSQL ${code}`);}
  finally{await client.query('ROLLBACK TO SAVEPOINT invariant_check');}
};
const tag=`DB-VERIFY-${Date.now()}`;
const fixture={properties:[],contracts:[],obligations:[]};
await client.connect();
try {
  const tables=['oficinas','propietarios','inmuebles','inmueble_imagenes','clientes','visitas','arrendatarios','contratos','obligaciones_mensuales','pagos','movimientos_garantia','usuarios'];
  for(const table of tables) report.counts[table]=Number((await client.query(`SELECT count(*) AS n FROM ${table}`)).rows[0].n);
  const mins={oficinas:5,propietarios:10,inmuebles:25,arrendatarios:15,contratos:20,obligaciones_mensuales:60,pagos:60,visitas:20,usuarios:6};
  for(const [table,min] of Object.entries(mins))assert.ok(report.counts[table]>=min,`${table}: mínimo ${min}`);
  pass('Cantidades mínimas reales',report.counts);
  const mismatch=Number((await client.query('SELECT count(*) AS n FROM obligaciones_mensuales o JOIN contratos c ON c.id=o.contrato_id WHERE o.periodo < date_trunc(\'month\',c.fecha_inicio)::date OR o.periodo > date_trunc(\'month\',c.fecha_fin)::date')).rows[0].n);
  assert.equal(mismatch,0);pass('Obligaciones dentro de los meses contractuales');
  const negative=Number((await client.query('SELECT count(*) AS n FROM obligaciones_mensuales o WHERE o.valor_mensual < (SELECT COALESCE(sum(p.valor),0) FROM pagos p WHERE p.obligacion_id=o.id)')).rows[0].n);
  assert.equal(negative,0);pass('Saldos de obligaciones no negativos');
  const guaranteeNegative=Number((await client.query("SELECT count(*) AS n FROM (SELECT contrato_id,sum(CASE WHEN tipo='RECEPCION' THEN valor ELSE -valor END) AS saldo FROM movimientos_garantia GROUP BY contrato_id HAVING sum(CASE WHEN tipo='RECEPCION' THEN valor ELSE -valor END)<0) s")).rows[0].n);
  assert.equal(guaranteeNegative,0);pass('Saldos de garantías no negativos');
  assert.equal(typeof (await client.query('SELECT current_date AS fecha')).rows[0].fecha,'string');pass('DATE se interpreta como fecha de calendario sin zona horaria');
  const owner=(await client.query('SELECT id FROM propietarios ORDER BY id LIMIT 1')).rows[0];
  const office=(await client.query('SELECT id FROM oficinas ORDER BY id LIMIT 1')).rows[0];
  const tenant=(await client.query('SELECT id FROM arrendatarios ORDER BY id LIMIT 1')).rows[0];
  const customer=(await client.query('SELECT id FROM clientes ORDER BY id LIMIT 1')).rows[0];
  await client.query('BEGIN');
  for(let i=0;i<3;i++)fixture.properties.push((await client.query("INSERT INTO inmuebles(referencia,titulo,tipo,superficie,direccion,ciudad,canton,zona,descripcion,modalidad,precio_alquiler,propietario_id,oficina_id,oficina_llaves_id,estado,habitaciones,banos,cocinas) VALUES($1,$2,'CASA',120,'Dirección de prueba','Machala','Machala','Centro','Fixture transitorio de invariantes','ALQUILER',600,$3,$4,$4,$5,2,1,1) RETURNING id",[`${tag}-${i}`,tag,owner.id,office.id,i===2?'RESERVADO':'DISPONIBLE'])).rows[0].id);
  const insertContract=async(db,property,code,state='ACTIVO')=>(await db.query("INSERT INTO contratos(codigo,inmueble_id,propietario_id,arrendatario_id,oficina_id,fecha_inicio,fecha_fin,canon_mensual,garantia,dia_vencimiento,estado) VALUES($1,$2,$3,$4,$5,date_trunc('month',current_date)::date,(date_trunc('month',current_date)+interval '1 year -1 day')::date,600,1200,5,$6) RETURNING id",[code,property,owner.id,tenant.id,office.id,state])).rows[0].id;
  fixture.contracts.push(await insertContract(client,fixture.properties[0],`${tag}-C1`));
  fixture.contracts.push(await insertContract(client,fixture.properties[2],`${tag}-C3`,'PENDIENTE'));
  assert.equal((await client.query('SELECT estado FROM inmuebles WHERE id=$1',[fixture.properties[2]])).rows[0].estado,'RESERVADO');pass('Contrato pendiente conserva reserva manual');
  assert.equal((await client.query('SELECT estado FROM inmuebles WHERE id=$1',[fixture.properties[0]])).rows[0].estado,'ALQUILADO');pass('Activación actualiza disponibilidad');
  await client.query("UPDATE contratos SET estado='FINALIZADO' WHERE id=$1",[fixture.contracts[0]]);
  assert.equal((await client.query('SELECT estado FROM inmuebles WHERE id=$1',[fixture.properties[0]])).rows[0].estado,'DISPONIBLE');pass('Finalización libera inmueble al terminar último contrato activo');
  await client.query("UPDATE contratos SET estado='ACTIVO' WHERE id=$1",[fixture.contracts[0]]);
  fixture.obligations.push((await client.query("INSERT INTO obligaciones_mensuales(contrato_id,periodo,fecha_vencimiento,valor_mensual) VALUES($1,date_trunc('month',current_date)::date,current_date,600) RETURNING id",[fixture.contracts[0]])).rows[0].id);
  await client.query("INSERT INTO movimientos_garantia(contrato_id,fecha,tipo,valor,motivo) VALUES($1,current_date,'RECEPCION',1200,'Fixture de prueba')",[fixture.contracts[0]]);
  await expectReject('NOT NULL en datos obligatorios','UPDATE inmuebles SET titulo=NULL WHERE id=$1',[fixture.properties[0]],'23502');
  await expectReject('CHECK de precio negativo','UPDATE inmuebles SET precio_alquiler=-1 WHERE id=$1',[fixture.properties[0]],'23514');
  await expectReject('Referencia única','UPDATE inmuebles SET referencia=$1 WHERE id=$2',[`${tag}-0`,fixture.properties[1]],'23505');
  await expectReject('Integridad referencial propietario','UPDATE inmuebles SET propietario_id=2147483647 WHERE id=$1',[fixture.properties[0]],'23503');
  await expectReject('Obligación mensual duplicada',"INSERT INTO obligaciones_mensuales(contrato_id,periodo,fecha_vencimiento,valor_mensual) VALUES($1,date_trunc('month',current_date)::date,current_date,600)",[fixture.contracts[0]],'23505');
  await expectReject('Pago superior al saldo',"INSERT INTO pagos(obligacion_id,fecha_pago,valor,metodo) VALUES($1,current_date,601,'EFECTIVO')",[fixture.obligations[0]],'23514');
  await expectReject('Pago negativo',"INSERT INTO pagos(obligacion_id,fecha_pago,valor,metodo) VALUES($1,current_date,-1,'EFECTIVO')",[fixture.obligations[0]],'23514');
  await expectReject('Recepción superior a garantía pactada',"INSERT INTO movimientos_garantia(contrato_id,fecha,tipo,valor,motivo) VALUES($1,current_date,'RECEPCION',1,'Prueba inválida')",[fixture.contracts[0]],'23514');
  await expectReject('Devolución superior a garantía disponible',"INSERT INTO movimientos_garantia(contrato_id,fecha,tipo,valor,motivo) VALUES($1,current_date,'DEVOLUCION',1201,'Prueba inválida')",[fixture.contracts[0]],'23514');
  await client.query("INSERT INTO visitas(inmueble_id,cliente_id,fecha,hora,estado) VALUES($1,$2,current_date,'23:59','PROGRAMADA')",[fixture.properties[0],customer.id]);
  await expectReject('Visita duplicada',"INSERT INTO visitas(inmueble_id,cliente_id,fecha,hora,estado) VALUES($1,$2,current_date,'23:59','PROGRAMADA')",[fixture.properties[0],customer.id],'23505');
  await client.query('COMMIT');
  const concurrent=async(name,sql,params,expectedCode)=>{
    const a=new Client(config),b=new Client(config);await Promise.all([a.connect(),b.connect()]);
    try{
      await Promise.all([a.query('BEGIN'),b.query('BEGIN')]);
      await a.query(sql,params);
      const blocked=b.query(sql,params).then(()=>({accepted:true})).catch(error=>({accepted:false,code:error.code}));
      await new Promise(r=>setTimeout(r,100));
      await a.query('COMMIT');
      const result=await blocked;assert.equal(result.accepted,false,`${name}: segundo movimiento aceptado`);assert.equal(result.code,expectedCode);await b.query('ROLLBACK');pass(name,`Una operación confirmó y la segunda fue rechazada (${expectedCode})`);
    }finally{await Promise.all([a.query('ROLLBACK').catch(()=>{}),b.query('ROLLBACK').catch(()=>{})]);await Promise.all([a.end(),b.end()]);}
  };
  await concurrent('Pagos concurrentes no sobrepasan saldo',"INSERT INTO pagos(obligacion_id,fecha_pago,valor,metodo) VALUES($1,current_date,400,'EFECTIVO')",[fixture.obligations[0]],'23514');
  await concurrent('Devoluciones concurrentes no sobrepasan garantía',"INSERT INTO movimientos_garantia(contrato_id,fecha,tipo,valor,motivo) VALUES($1,current_date,'DEVOLUCION',800,'Fixture concurrente')",[fixture.contracts[0]],'23514');
  const a=new Client(config),b=new Client(config);await Promise.all([a.connect(),b.connect()]);
  try{
    await Promise.all([a.query('BEGIN'),b.query('BEGIN')]);
    fixture.contracts.push(await insertContract(a,fixture.properties[1],`${tag}-CA`));
    const blocked=insertContract(b,fixture.properties[1],`${tag}-CB`).then(()=>({accepted:true})).catch(error=>({accepted:false,code:error.code}));
    await new Promise(r=>setTimeout(r,100));await a.query('COMMIT');
    const result=await blocked;assert.equal(result.accepted,false);assert.equal(result.code,'23P01');await b.query('ROLLBACK');pass('Contratos concurrentes superpuestos excluidos','Una operación confirmó y la segunda fue rechazada (23P01)');
  }finally{await Promise.all([a.query('ROLLBACK').catch(()=>{}),b.query('ROLLBACK').catch(()=>{})]);await Promise.all([a.end(),b.end()]);}
  report.success=true;
} catch(error){report.checks.push({name:'Error de verificación',passed:false,detail:error.message});process.exitCode=1;}
finally{
  await client.query('ROLLBACK').catch(()=>{});
  try{
    await client.query('BEGIN');
    await client.query('DELETE FROM pagos WHERE obligacion_id IN(SELECT o.id FROM obligaciones_mensuales o JOIN contratos c ON c.id=o.contrato_id WHERE c.codigo LIKE $1)',[`${tag}%`]);
    await client.query('DELETE FROM obligaciones_mensuales WHERE contrato_id IN(SELECT id FROM contratos WHERE codigo LIKE $1)',[`${tag}%`]);
    await client.query('DELETE FROM movimientos_garantia WHERE contrato_id IN(SELECT id FROM contratos WHERE codigo LIKE $1)',[`${tag}%`]);
    await client.query('DELETE FROM contratos WHERE codigo LIKE $1',[`${tag}%`]);
    await client.query('DELETE FROM visitas WHERE inmueble_id IN(SELECT id FROM inmuebles WHERE referencia LIKE $1)',[`${tag}%`]);
    await client.query('DELETE FROM inmuebles WHERE referencia LIKE $1',[`${tag}%`]);
    await client.query('COMMIT');pass('Fixtures retirados sin alterar datos de demostración');
  }catch(error){await client.query('ROLLBACK').catch(()=>{});report.success=false;report.checks.push({name:'Limpieza',passed:false,detail:error.message});process.exitCode=1;}
  await client.end();
  writeFileSync(resolve(projectRoot,'database/verification-results.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
}
