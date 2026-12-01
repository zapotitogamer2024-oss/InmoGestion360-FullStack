import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { OBLIGATION_SELECT } from './resources.service';
import { SessionUser } from '../auth/auth';
import * as ExcelJS from 'exceljs';
@Injectable()
export class AnalyticsService {
  constructor(private readonly db:DataSource){}
  async dashboard(){
    const [properties,contracts,visits,income,debts,guarantees,charts,upcoming,activity]=await Promise.all([
      this.db.query("SELECT count(*)::int total_inmuebles,count(*) FILTER(WHERE estado='DISPONIBLE')::int disponibles,count(*) FILTER(WHERE modalidad IN('VENTA','AMBAS'))::int en_venta,count(*) FILTER(WHERE modalidad IN('ALQUILER','AMBAS'))::int en_alquiler,count(*) FILTER(WHERE estado='ALQUILADO')::int alquilados FROM inmuebles"),
      this.db.query("SELECT count(*) FILTER(WHERE estado='ACTIVO')::int contratos_activos,count(*) FILTER(WHERE estado='ACTIVO' AND fecha_fin BETWEEN CURRENT_DATE AND CURRENT_DATE+30)::int proximos_vencer FROM contratos"),
      this.db.query('SELECT count(*)::int total_visitas FROM visitas'),
      this.db.query("SELECT COALESCE(sum(valor),0)::numeric(12,2) ingresos_mensuales FROM pagos WHERE fecha_pago>=date_trunc('month',CURRENT_DATE) AND fecha_pago<date_trunc('month',CURRENT_DATE)+interval '1 month'"),
      this.db.query(`SELECT COALESCE(sum(saldo) FILTER(WHERE saldo>0),0)::numeric(12,2) pagos_pendientes,COALESCE(sum(saldo) FILTER(WHERE estado='VENCIDO'),0)::numeric(12,2) pagos_vencidos FROM (${OBLIGATION_SELECT}) x`),
      this.db.query("SELECT COALESCE(sum(CASE WHEN tipo='RECEPCION' THEN valor ELSE -valor END),0)::numeric(12,2) garantias_pendientes FROM movimientos_garantia"),
      this.chartData(),
      this.db.query("SELECT c.id,c.codigo,c.fecha_fin,c.canon_mensual,c.estado,a.nombres||' '||a.apellidos arrendatario_nombre,i.titulo inmueble_nombre,i.referencia FROM contratos c JOIN arrendatarios a ON a.id=c.arrendatario_id JOIN inmuebles i ON i.id=c.inmueble_id WHERE c.estado='ACTIVO' AND c.fecha_fin BETWEEN CURRENT_DATE AND CURRENT_DATE+30 ORDER BY c.fecha_fin LIMIT 5"),
      this.db.query("SELECT * FROM (SELECT 'PAGO' tipo,'Abono registrado en '||c.codigo descripcion,p.created_at fecha,p.valor FROM pagos p JOIN obligaciones_mensuales o ON o.id=p.obligacion_id JOIN contratos c ON c.id=o.contrato_id UNION ALL SELECT 'CONTRATO','Contrato '||codigo||' · '||estado,updated_at,canon_mensual FROM contratos UNION ALL SELECT 'VISITA','Visita '||lower(v.estado)||' · '||i.referencia,v.updated_at,NULL FROM visitas v JOIN inmuebles i ON i.id=v.inmueble_id) x ORDER BY fecha DESC LIMIT 6")
    ]);
    const indicators={...properties[0],...contracts[0],...visits[0],...income[0],...debts[0],...guarantees[0]};
    indicators.ocupacion=Number(indicators.en_alquiler)?Math.round(Number(indicators.alquilados)/Number(indicators.en_alquiler)*1000)/10:0;
    return {indicators,charts,proximos_contratos:upcoming,actividad:activity};
  }
  async chartData(){
    const defs:Record<string,string>={
      ingresos:"SELECT (ARRAY['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'])[extract(month from m)::int] label,COALESCE(sum(p.valor),0)::numeric(12,2) value FROM generate_series(date_trunc('month',CURRENT_DATE)-interval '5 months',date_trunc('month',CURRENT_DATE),interval '1 month') m LEFT JOIN pagos p ON date_trunc('month',p.fecha_pago)=m GROUP BY m ORDER BY m",
      estados:"SELECT estado label,count(*)::int value FROM inmuebles GROUP BY estado ORDER BY estado",
      contratos_ciudad:"SELECT i.ciudad label,count(*)::int value FROM contratos c JOIN inmuebles i ON i.id=c.inmueble_id GROUP BY i.ciudad ORDER BY value DESC",
      cobros:`SELECT 'Cobrado' label,COALESCE(sum(abono),0)::numeric(12,2) value FROM (${OBLIGATION_SELECT}) o UNION ALL SELECT 'Pendiente',COALESCE(sum(saldo),0)::numeric(12,2) FROM (${OBLIGATION_SELECT}) o`,
      alquilados_oficina:"SELECT o.nombre label,count(i.id)::int value FROM oficinas o LEFT JOIN inmuebles i ON i.oficina_id=o.id AND i.estado='ALQUILADO' GROUP BY o.id ORDER BY o.nombre",
      inmuebles_ciudad:"SELECT ciudad label,count(*)::int value FROM inmuebles GROUP BY ciudad ORDER BY value DESC",
      tipos:"SELECT tipo label,count(*)::int value FROM inmuebles GROUP BY tipo ORDER BY value DESC",
      visitas:"SELECT estado label,count(*)::int value FROM visitas GROUP BY estado ORDER BY estado"
    };
    return Object.fromEntries(await Promise.all(Object.entries(defs).map(async([key,sql])=>[key,await this.db.query(sql)])));
  }
  reportSql(type:string){
    const defs:Record<string,string>={
      contratos:"SELECT c.id,c.codigo,i.referencia,i.titulo,i.ciudad,c.inmueble_id,c.arrendatario_id,c.oficina_id,a.nombres||' '||a.apellidos arrendatario,c.fecha_inicio,c.fecha_fin,c.canon_mensual,c.garantia,c.estado FROM contratos c JOIN inmuebles i ON i.id=c.inmueble_id JOIN arrendatarios a ON a.id=c.arrendatario_id WHERE c.estado='ACTIVO'",
      vencimientos:"SELECT c.id,c.codigo,i.referencia,i.titulo,i.ciudad,c.inmueble_id,c.arrendatario_id,c.oficina_id,a.nombres||' '||a.apellidos arrendatario,c.fecha_inicio,c.fecha_fin,c.canon_mensual,c.estado FROM contratos c JOIN inmuebles i ON i.id=c.inmueble_id JOIN arrendatarios a ON a.id=c.arrendatario_id WHERE c.estado='ACTIVO' AND c.fecha_fin BETWEEN CURRENT_DATE AND CURRENT_DATE+30",
      ingresos:"SELECT p.id,p.fecha_pago fecha,p.valor,p.metodo,p.comprobante,o.periodo,c.codigo,c.inmueble_id,c.oficina_id,c.arrendatario_id,i.ciudad,a.nombres||' '||a.apellidos arrendatario FROM pagos p JOIN obligaciones_mensuales o ON o.id=p.obligacion_id JOIN contratos c ON c.id=o.contrato_id JOIN inmuebles i ON i.id=c.inmueble_id JOIN arrendatarios a ON a.id=c.arrendatario_id",
      pendientes:`SELECT x.*,i.ciudad,c.oficina_id,x.fecha_vencimiento fecha FROM (${OBLIGATION_SELECT}) x JOIN contratos c ON c.id=x.contrato_id JOIN inmuebles i ON i.id=c.inmueble_id WHERE x.saldo>0`,
      vencidos:`SELECT x.*,i.ciudad,c.oficina_id,x.fecha_vencimiento fecha FROM (${OBLIGATION_SELECT}) x JOIN contratos c ON c.id=x.contrato_id JOIN inmuebles i ON i.id=c.inmueble_id WHERE x.estado='VENCIDO'`,
      historial:"SELECT c.id,c.codigo,c.fecha_inicio,c.fecha_fin,c.canon_mensual,c.estado,c.inmueble_id,c.arrendatario_id,c.oficina_id,i.referencia,i.ciudad,a.nombres||' '||a.apellidos arrendatario FROM contratos c JOIN inmuebles i ON i.id=c.inmueble_id JOIN arrendatarios a ON a.id=c.arrendatario_id",
      estado_cuenta:`SELECT x.*,i.ciudad,c.oficina_id,x.fecha_vencimiento fecha FROM (${OBLIGATION_SELECT}) x JOIN contratos c ON c.id=x.contrato_id JOIN inmuebles i ON i.id=c.inmueble_id`,
      garantias:"SELECT c.id,c.codigo,c.inmueble_id,c.arrendatario_id,c.oficina_id,i.ciudad,a.nombres||' '||a.apellidos arrendatario,c.garantia pactada,COALESCE(sum(g.valor) FILTER(WHERE g.tipo='RECEPCION'),0) recibido,COALESCE(sum(g.valor) FILTER(WHERE g.tipo='DESCUENTO'),0) descuentos,COALESCE(sum(g.valor) FILTER(WHERE g.tipo='DEVOLUCION'),0) devuelto,COALESCE(sum(CASE WHEN g.tipo='RECEPCION' THEN g.valor ELSE -g.valor END),0) saldo FROM contratos c JOIN inmuebles i ON i.id=c.inmueble_id JOIN arrendatarios a ON a.id=c.arrendatario_id LEFT JOIN movimientos_garantia g ON g.contrato_id=c.id GROUP BY c.id,i.ciudad,a.nombres,a.apellidos",
      oficinas:"SELECT o.id,o.id oficina_id,o.codigo,o.nombre,o.ciudad,count(DISTINCT i.id)::int inmuebles,count(DISTINCT c.id) FILTER(WHERE c.estado='ACTIVO')::int contratos_activos FROM oficinas o LEFT JOIN inmuebles i ON i.oficina_id=o.id LEFT JOIN contratos c ON c.oficina_id=o.id GROUP BY o.id",
      inmuebles:"SELECT i.*,p.nombres||' '||p.apellidos propietario,o.nombre oficina_responsable,k.nombre custodia_llaves FROM inmuebles i JOIN propietarios p ON p.id=i.propietario_id JOIN oficinas o ON o.id=i.oficina_id JOIN oficinas k ON k.id=i.oficina_llaves_id",
      visitas:"SELECT v.*,i.ciudad,i.oficina_id,i.referencia,c.nombres||' '||c.apellidos cliente FROM visitas v JOIN inmuebles i ON i.id=v.inmueble_id JOIN clientes c ON c.id=v.cliente_id",
      ocupacion:"SELECT i.id,i.id inmueble_id,i.referencia,i.titulo,i.ciudad,i.oficina_id,COALESCE(sum(GREATEST(0,LEAST(c.fecha_fin,CURRENT_DATE)-GREATEST(c.fecha_inicio,CURRENT_DATE-365)+1)),0)::int dias_ocupados FROM inmuebles i LEFT JOIN contratos c ON c.inmueble_id=i.id AND c.estado IN('ACTIVO','FINALIZADO') AND c.fecha_fin>=CURRENT_DATE-365 AND c.fecha_inicio<=CURRENT_DATE GROUP BY i.id"
    };
    if(!defs[type])throw new BadRequestException('Seleccione un reporte válido.');return defs[type];
  }
  async report(query:any,user:SessionUser,all=false){
    const type=query.tipo||'contratos';
    if(user.rol!=='ADMINISTRADOR')throw new BadRequestException('Los reportes administrativos requieren el rol administrador.');
    let sql=this.reportSql(type);const where:string[]=[],values:any[]=[];
    if(type==='ocupacion'){
      const today=new Date(),prior=new Date(today);prior.setFullYear(today.getFullYear()-1);
      const from=query.desde||prior.toISOString().slice(0,10),to=query.hasta||today.toISOString().slice(0,10);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)throw new BadRequestException('Seleccione un período de ocupación válido.');
      values.push(from,to);
      sql="SELECT i.id,i.id inmueble_id,i.referencia,i.titulo,i.ciudad,i.oficina_id,COALESCE(sum(GREATEST(0,LEAST(c.fecha_fin,$2::date)-GREATEST(c.fecha_inicio,$1::date)+1)),0)::int dias_ocupados,($2::date-$1::date+1)::int dias_periodo,round(100.0*COALESCE(sum(GREATEST(0,LEAST(c.fecha_fin,$2::date)-GREATEST(c.fecha_inicio,$1::date)+1)),0)/($2::date-$1::date+1),2) porcentaje_ocupacion FROM inmuebles i LEFT JOIN contratos c ON c.inmueble_id=i.id AND c.estado IN('ACTIVO','FINALIZADO') AND c.fecha_fin>=$1::date AND c.fecha_inicio<=$2::date GROUP BY i.id";
    }
    const add=(field:string,op:string,value:any)=>{values.push(value);where.push(`r.${field} ${op} $${values.length}`);};
    const allowed:Record<string,string[]>={contratos:['ciudad','oficina_id','arrendatario_id','inmueble_id'],vencimientos:['ciudad','oficina_id','arrendatario_id','inmueble_id'],ingresos:['ciudad','oficina_id','arrendatario_id','inmueble_id','metodo'],pendientes:['ciudad','oficina_id','arrendatario_id','inmueble_id','estado'],vencidos:['ciudad','oficina_id','arrendatario_id','inmueble_id'],historial:['ciudad','oficina_id','arrendatario_id','inmueble_id','estado'],estado_cuenta:['ciudad','oficina_id','arrendatario_id','inmueble_id','estado'],garantias:['ciudad','oficina_id','arrendatario_id','inmueble_id'],oficinas:['ciudad','oficina_id'],inmuebles:['ciudad','oficina_id','propietario_id','estado','tipo','modalidad','oficina_llaves_id'],visitas:['ciudad','oficina_id','inmueble_id','cliente_id','estado'],ocupacion:['ciudad','oficina_id','inmueble_id']};
    for(const field of allowed[type]||[]){const value=type==='inmuebles'&&field==='tipo'?query.tipo_inmueble:query[field];if(value!==undefined&&value!=='')add(field,'=',value);}
    const dateField=['ingresos','pendientes','vencidos','estado_cuenta','visitas'].includes(type)?'fecha':['contratos','vencimientos','historial'].includes(type)?'fecha_inicio':null;
    if(dateField){if(query.desde)add(dateField,'>=',query.desde);if(query.hasta)add(dateField,'<=',query.hasta);}
    if(type==='garantias'&&query.solo_pendientes==='true')where.push('r.saldo>0');
    const clause=where.length?' WHERE '+where.join(' AND '):'';
    const [count]=await this.db.query(`SELECT count(*)::int total FROM (${sql}) r${clause}`,values);
    const page=Math.max(1,Math.trunc(Number(query.page)||1)),limit=all?100000:Math.min(100,Math.max(1,Math.trunc(Number(query.limit)||20)));
    const defaults=type==='ocupacion'?'dias_ocupados':type==='oficinas'?'contratos_activos':'id';
    const sortFields:Record<string,string[]>={contratos:['codigo','fecha_inicio','fecha_fin','canon_mensual','ciudad'],vencimientos:['codigo','fecha_fin','ciudad'],ingresos:['fecha','valor','periodo','ciudad'],pendientes:['fecha','saldo','abono','periodo'],vencidos:['fecha','saldo','periodo'],historial:['fecha_inicio','fecha_fin','canon_mensual','ciudad'],estado_cuenta:['fecha','saldo','periodo'],garantias:['saldo','recibido','devuelto','ciudad'],oficinas:['contratos_activos','inmuebles','ciudad','nombre'],inmuebles:['referencia','titulo','ciudad','precio_alquiler','precio_venta','superficie'],visitas:['fecha','hora','estado'],ocupacion:['dias_ocupados','porcentaje_ocupacion','ciudad']};
    const sort=['id',...(sortFields[type]||[])].includes(query.sort)?query.sort:defaults;
    const direction=String(query.order).toUpperCase()==='ASC'?'ASC':'DESC';
    const data=await this.db.query(`SELECT r.* FROM (${sql}) r${clause} ORDER BY r.${sort} ${direction} LIMIT $${values.length+1} OFFSET $${values.length+2}`,[...values,limit,all?0:(page-1)*limit]);
    return {data,total:Number(count.total),page,limit};
  }
  async excel(query:any,user:SessionUser){
    const result=await this.report(query,user,true);const workbook=new ExcelJS.Workbook();workbook.creator='InmoGestión 360';workbook.created=new Date();
    const sheet=workbook.addWorksheet('Reporte');
    if(result.data.length){
      const columns=Object.keys(result.data[0]);sheet.columns=columns.map(key=>({header:key.replace(/_/g,' ').toUpperCase(),key,width:Math.max(16,Math.min(34,key.length+6))}));
      const numeric=new Set(['superficie','precio_venta','precio_alquiler','canon_mensual','garantia','valor','valor_mensual','abono','saldo','pactada','recibido','descuentos','devuelto','inmuebles','contratos_activos','dias_ocupados','dias_periodo','porcentaje_ocupacion','habitaciones','banos','cocinas','parcela','numero_accesos']);
      for(const row of result.data)sheet.addRow(Object.fromEntries(Object.entries(row).map(([key,value])=>[key,numeric.has(key)&&value!==null?Number(value):value])));
      sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF143F68'}};sheet.views=[{state:'frozen',ySplit:1}];sheet.autoFilter={from:'A1',to:{row:1,column:columns.length}};
    }else sheet.addRow(['No se encontraron registros para los filtros seleccionados.']);
    return workbook.xlsx.writeBuffer();
  }
}
