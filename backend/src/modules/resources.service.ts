import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import * as bcrypt from 'bcrypt';
import { ArrendatarioDto, ClienteDto, ContratoDto, InmuebleDto, OficinaDto, PropietarioDto, UsuarioDto, VisitaDto } from './dtos';
import { SessionUser } from '../auth/auth';
import { ResourcesRepository } from './resources.repository';
export const resources:Record<string,any> = {
  inmuebles:{table:'inmuebles',dto:InmuebleDto,required:['referencia','titulo','tipo','superficie','direccion','ciudad','canton','modalidad','propietario_id','oficina_id','oficina_llaves_id'],search:['referencia','titulo','direccion','ciudad','zona'],filters:['tipo','ciudad','canton','zona','modalidad','estado','propietario_id','oficina_id','oficina_llaves_id'],sort:['referencia','titulo','ciudad','tipo','superficie','precio_venta','precio_alquiler','estado']},
  propietarios:{table:'propietarios',dto:PropietarioDto,required:['identificacion','nombres','apellidos','telefono','correo','direccion','ciudad'],search:['identificacion','nombres','apellidos','ciudad'],filters:['ciudad','estado'],sort:['nombres','apellidos','ciudad']},
  oficinas:{table:'oficinas',dto:OficinaDto,required:['codigo','nombre','direccion','ciudad','canton','telefono','correo'],search:['codigo','nombre','ciudad'],filters:['ciudad','estado'],sort:['nombre','ciudad']},
  clientes:{table:'clientes',dto:ClienteDto,required:['identificacion','nombres','apellidos','telefono','correo','ciudad'],search:['identificacion','nombres','apellidos','ciudad'],filters:['ciudad','estado'],sort:['nombres','apellidos','ciudad']},
  arrendatarios:{table:'arrendatarios',dto:ArrendatarioDto,required:['identificacion','nombres','apellidos','telefono','correo','direccion','ciudad','ocupacion'],search:['identificacion','nombres','apellidos','ciudad'],filters:['ciudad','estado'],sort:['nombres','apellidos','ciudad']},
  visitas:{table:'visitas',dto:VisitaDto,required:['inmueble_id','cliente_id','fecha','hora'],search:['observaciones'],filters:['inmueble_id','cliente_id','estado','fecha'],sort:['fecha','hora','estado']},
  contratos:{table:'contratos',dto:ContratoDto,required:['codigo','inmueble_id','propietario_id','arrendatario_id','oficina_id','fecha_inicio','fecha_fin','canon_mensual','garantia','dia_vencimiento'],search:['codigo','observaciones'],filters:['inmueble_id','propietario_id','arrendatario_id','oficina_id','estado'],sort:['codigo','fecha_inicio','fecha_fin','canon_mensual','estado']},
  usuarios:{table:'usuarios',dto:UsuarioDto,required:['nombre','email','password','rol'],search:['nombre','email'],filters:['rol','activo'],sort:['nombre','email','rol']},
  obligaciones:{table:'obligaciones_mensuales',filters:['contrato_id'],search:[],sort:['periodo','fecha_vencimiento','valor_mensual']},
  pagos:{table:'pagos',filters:['obligacion_id','metodo'],search:['comprobante','observaciones'],sort:['fecha_pago','valor']},
  garantias:{table:'movimientos_garantia',filters:['contrato_id','tipo'],search:['motivo'],sort:['fecha','valor','tipo']},
};
export const OBLIGATION_SELECT = `SELECT o.*,c.codigo AS contrato_codigo,c.arrendatario_id,c.inmueble_id, a.nombres||' '||a.apellidos AS arrendatario_nombre,i.titulo AS inmueble_nombre,COALESCE(p.abono,0)::numeric(12,2) AS abono,(o.valor_mensual-COALESCE(p.abono,0))::numeric(12,2) AS saldo,CASE WHEN COALESCE(p.abono,0)>=o.valor_mensual THEN 'PAGADO' WHEN o.fecha_vencimiento<CURRENT_DATE THEN 'VENCIDO' WHEN COALESCE(p.abono,0)>0 THEN 'PARCIAL' ELSE 'PENDIENTE' END AS estado FROM obligaciones_mensuales o JOIN contratos c ON c.id=o.contrato_id JOIN arrendatarios a ON a.id=c.arrendatario_id JOIN inmuebles i ON i.id=c.inmueble_id LEFT JOIN (SELECT obligacion_id,sum(valor) abono FROM pagos GROUP BY obligacion_id) p ON p.obligacion_id=o.id`;
@Injectable()
export class ResourcesService {
  constructor(public readonly db:DataSource,private readonly repository:ResourcesRepository){}
  config(resource:string){const c=resources[resource];if(!c)throw new NotFoundException('Módulo inexistente.');return c;}
  authorize(resource:string,user:SessionUser,write=false){
    this.config(resource);
    if(user.rol==='ADMINISTRADOR')return;
    if(user.rol==='ARRENDATARIO' && !write && ['contratos','obligaciones','pagos','garantias'].includes(resource))return;
    if(user.rol==='AGENTE' && ['inmuebles','clientes','visitas','contratos'].includes(resource))return;
    if(user.rol==='AGENTE' && !write && ['oficinas','propietarios','arrendatarios'].includes(resource))return;
    throw new ForbiddenException('Su rol no tiene acceso a este módulo.');
  }
  base(resource:string){
    switch(resource){
      case 'inmuebles':return `SELECT t.*,p.nombres||' '||p.apellidos propietario_nombre,f.nombre oficina_nombre,k.nombre oficina_llaves_nombre,(SELECT url FROM inmueble_imagenes WHERE inmueble_id=t.id ORDER BY principal DESC,orden,id LIMIT 1) imagen_principal FROM inmuebles t JOIN propietarios p ON p.id=t.propietario_id JOIN oficinas f ON f.id=t.oficina_id JOIN oficinas k ON k.id=t.oficina_llaves_id`;
      case 'contratos':return `SELECT t.*,i.titulo inmueble_nombre,i.referencia inmueble_referencia,i.ciudad,a.nombres||' '||a.apellidos arrendatario_nombre,p.nombres||' '||p.apellidos propietario_nombre,f.nombre oficina_nombre FROM contratos t JOIN inmuebles i ON i.id=t.inmueble_id JOIN arrendatarios a ON a.id=t.arrendatario_id JOIN propietarios p ON p.id=t.propietario_id JOIN oficinas f ON f.id=t.oficina_id`;
      case 'visitas':return `SELECT t.*,i.titulo inmueble_nombre,i.referencia inmueble_referencia,c.nombres||' '||c.apellidos cliente_nombre FROM visitas t JOIN inmuebles i ON i.id=t.inmueble_id JOIN clientes c ON c.id=t.cliente_id`;
      case 'obligaciones':return OBLIGATION_SELECT;
      case 'pagos':return `SELECT t.*,o.contrato_id,o.periodo,c.codigo contrato_codigo,c.arrendatario_id,c.inmueble_id,a.nombres||' '||a.apellidos arrendatario_nombre FROM pagos t JOIN obligaciones_mensuales o ON o.id=t.obligacion_id JOIN contratos c ON c.id=o.contrato_id JOIN arrendatarios a ON a.id=c.arrendatario_id`;
      case 'garantias':return `SELECT t.*,c.codigo contrato_codigo,c.arrendatario_id,c.inmueble_id,a.nombres||' '||a.apellidos arrendatario_nombre,(SELECT COALESCE(sum(CASE WHEN g.tipo='RECEPCION' THEN g.valor ELSE -g.valor END),0) FROM movimientos_garantia g WHERE g.contrato_id=t.contrato_id) saldo_disponible FROM movimientos_garantia t JOIN contratos c ON c.id=t.contrato_id JOIN arrendatarios a ON a.id=c.arrendatario_id`;
      case 'usuarios':return 'SELECT id,nombre,email,rol,arrendatario_id,activo,created_at,updated_at FROM usuarios';
      default:return `SELECT * FROM ${this.config(resource).table}`;
    }
  }
  async list(resource:string,query:any,user:SessionUser){
    this.authorize(resource,user);
    const cfg=this.config(resource),params:any[]=[],where:string[]=[];
    const add=(sql:string,value:any)=>{params.push(value);where.push(sql.replace('?',`$${params.length}`));};
    if(user.rol==='ARRENDATARIO') add('r.arrendatario_id = ?',user.arrendatario_id);
    query.q=query.q||query.search;
    if(query.q && cfg.search.length) add(`(${cfg.search.map((s:string)=>`COALESCE(r.${s}::text,'') ILIKE ?`).join(' OR ')})`, `%${String(query.q).slice(0,200)}%`);
    // Reuse one placeholder in the search disjunction.
    if(query.q && cfg.search.length) where[where.length-1]=where[where.length-1].replace(/\?/g,`$${params.length}`);
    for(const field of cfg.filters||[])if(query[field]!==undefined && query[field]!=='')add(`r.${field} = ?`,query[field]);
    if(resource==='inmuebles'){
      const price=query.modalidad==='VENTA'?'precio_venta':'precio_alquiler';
      for(const [key,field,op]of [['precio_min',price,'>='],['precio_max',price,'<='],['superficie_min','superficie','>='],['superficie_max','superficie','<='],['habitaciones','habitaciones','>='],['banos','banos','>=']] as string[][])if(query[key]!==undefined&&query[key]!==''){if(!Number.isFinite(Number(query[key])))throw new BadRequestException('Filtro numérico no válido.');add(`r.${field} ${op} ?`,Number(query[key]));}
      if(query.equipamiento)add('r.equipamiento ILIKE ?',`%${query.equipamiento}%`);
      if(query.urbanizacion)add('r.urbanizacion ILIKE ?',`%${query.urbanizacion}%`);
    }
    if(['contratos','obligaciones','pagos','garantias'].includes(resource))for(const field of ['arrendatario_id','inmueble_id','contrato_id'])if(query[field]&&!cfg.filters.includes(field) && !(resource==='contratos'&&field==='contrato_id'))add(`r.${field} = ?`,query[field]);
    if(['obligaciones','pagos'].includes(resource)&&query.estado && resource==='obligaciones')add('r.estado = ?',query.estado);
    if(resource==='contratos'&&query.proximos==='true')where.push("r.estado='ACTIVO' AND r.fecha_fin BETWEEN CURRENT_DATE AND CURRENT_DATE+30");
    if(resource==='contratos'&&query.ciudad)add('r.ciudad = ?',query.ciudad);
    const dateField=resource==='contratos'?'fecha_inicio':resource==='obligaciones'?'periodo':resource==='pagos'?'fecha_pago':resource==='garantias'||resource==='visitas'?'fecha':null;
    if(dateField){if(query.desde)add(`r.${dateField} >= ?`,query.desde);if(query.hasta)add(`r.${dateField} <= ?`,query.hasta);}
    if(resource==='arrendatarios'&&query.vencidos==='true')where.push(`EXISTS(SELECT 1 FROM (${OBLIGATION_SELECT}) o WHERE o.arrendatario_id=r.id AND o.estado='VENCIDO')`);
    const source=`(${this.base(resource)}) r`,clause=where.length?` WHERE ${where.join(' AND ')}`:'';
    const [count]=await this.db.query(`SELECT COUNT(*)::int total FROM ${source}${clause}`,params);
    const page=Math.max(1,Math.trunc(Number(query.page)||1)),limit=Math.min(100,Math.max(1,Math.trunc(Number(query.limit)||12)));
    const sortable=['id','created_at',...(cfg.sort||[]),...(cfg.dto?Object.keys(new cfg.dto()).filter(s=>s!=='password'):[])];
    if(resource==='obligaciones')sortable.push('saldo','abono','estado','contrato_codigo','arrendatario_nombre','inmueble_nombre');
    if(resource==='pagos')sortable.push('metodo','comprobante','contrato_codigo','arrendatario_nombre','periodo');
    if(resource==='garantias')sortable.push('motivo','contrato_codigo','arrendatario_nombre','saldo_disponible');
    const sort=sortable.includes(query.sort)?query.sort:'id';
    const direction=String(query.order).toUpperCase()==='ASC'?'ASC':'DESC';
    const data=await this.db.query(`SELECT r.* FROM ${source}${clause} ORDER BY r.${sort} ${direction},r.id ${direction} LIMIT $${params.length+1} OFFSET $${params.length+2}`,[...params,limit,(page-1)*limit]);
    return {data,total:Number(count.total),page,limit};
  }
  async detail(resource:string,id:number,user:SessionUser){
    this.authorize(resource,user);const params:any[]=[id];let sql=`SELECT r.* FROM (${this.base(resource)}) r WHERE r.id=$1`;
    if(user.rol==='ARRENDATARIO'){params.push(user.arrendatario_id);sql+=' AND r.arrendatario_id=$2';}
    const [row]=await this.db.query(sql,params);if(!row)throw new NotFoundException('Registro no encontrado.');
    if(resource==='inmuebles'){
      row.imagenes=await this.db.query('SELECT * FROM inmueble_imagenes WHERE inmueble_id=$1 ORDER BY principal DESC,orden,id',[id]);
      row.visitas=await this.db.query(`SELECT v.*,c.nombres||' '||c.apellidos cliente_nombre FROM visitas v JOIN clientes c ON c.id=v.cliente_id WHERE inmueble_id=$1 ORDER BY fecha DESC,hora DESC`,[id]);
      row.contratos=await this.db.query('SELECT id,codigo,fecha_inicio,fecha_fin,canon_mensual,estado FROM contratos WHERE inmueble_id=$1 ORDER BY fecha_inicio DESC',[id]);
    }
    if(resource==='arrendatarios'){
      row.contratos=(await this.list('contratos',{arrendatario_id:id,limit:100},user)).data;
      if(user.rol==='ADMINISTRADOR')row.pagos=(await this.list('pagos',{arrendatario_id:id,limit:100},user)).data;
    }
    if(resource==='clientes')row.visitas=(await this.list('visitas',{cliente_id:id,limit:100},user)).data;
    if(resource==='oficinas'||resource==='propietarios')row.inmuebles=(await this.list('inmuebles',{[resource==='oficinas'?'oficina_id':'propietario_id']:id,limit:100},user)).data;
    if(resource==='contratos'&&user.rol!=='AGENTE'){
      row.obligaciones=(await this.list('obligaciones',{contrato_id:id,limit:100},user)).data;
      row.garantias=(await this.list('garantias',{contrato_id:id,limit:100},user)).data;
    }
    return row;
  }
  validate(resource:string,body:any,partial=false):any{
    const cfg=this.config(resource);if(!cfg.dto)throw new ForbiddenException('Utilice la operación financiera correspondiente.');
    if(!body||Array.isArray(body)||typeof body!=='object')throw new BadRequestException('El cuerpo debe ser un objeto JSON.');
    const data=plainToInstance(cfg.dto,body),errors=validateSync(data,{whitelist:true,forbidNonWhitelisted:true});
    if(errors.length)throw new BadRequestException(errors.map(e=>`${e.property}: ${Object.values(e.constraints||{}).join(', ')}`));
    for(const key of cfg.required)if((!partial||Object.prototype.hasOwnProperty.call(body,key))&&(body[key]===undefined||body[key]===null||body[key]===''))throw new BadRequestException(`El campo ${key} es obligatorio.`);
    return Object.fromEntries(Object.entries(data).filter(([,value])=>value!==undefined));
  }
  async insert(table:string,data:any,manager:EntityManager=this.db.manager){
    return this.repository.insert(table,data,manager);
  }
  async update(table:string,id:number,data:any,manager:EntityManager=this.db.manager){
    return this.repository.update(table,id,data,manager);
  }
  async domainValidation(resource:string,data:any){
    if(resource==='inmuebles'){
      if(['VENTA','AMBAS'].includes(data.modalidad)&&!(Number(data.precio_venta)>0))throw new BadRequestException('Indique un precio de venta mayor que cero.');
      if(['ALQUILER','AMBAS'].includes(data.modalidad)&&!(Number(data.precio_alquiler)>0))throw new BadRequestException('Indique un canon de alquiler mayor que cero.');
      if(['CASA','DEPARTAMENTO','VILLA'].includes(data.tipo)&&(!(Number(data.habitaciones)>0)||!(Number(data.banos)>0)||!(Number(data.cocinas)>0)))throw new BadRequestException('Una vivienda debe indicar habitaciones, baños y cocinas.');
      if(data.tipo==='VILLA'&&(!(Number(data.parcela)>0)||!data.urbanizacion))throw new BadRequestException('Una villa requiere parcela y urbanización.');
      if(['LOCAL_COMERCIAL','OFICINA'].includes(data.tipo)&&(!(Number(data.numero_accesos)>0)||!data.acondicionamiento))throw new BadRequestException('Un local u oficina requiere accesos y acondicionamiento.');
    }
    if(resource==='visitas'&&!/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(data.hora))throw new BadRequestException('La hora debe tener formato HH:mm.');
    if(resource==='usuarios'&&data.rol==='ARRENDATARIO'&&!data.arrendatario_id)throw new BadRequestException('Vincule el usuario con un arrendatario.');
    if(resource==='usuarios'&&data.rol!=='ARRENDATARIO')data.arrendatario_id=null;
  }
  async create(resource:string,body:any,user:SessionUser){
    this.authorize(resource,user,true);if(resource==='contratos')throw new BadRequestException('Utilice el servicio de contratos.');
    const data=this.validate(resource,body);await this.domainValidation(resource,data);
    if(resource==='usuarios'){data.password_hash=await bcrypt.hash(data.password,12);delete data.password;}
    const row=await this.insert(this.config(resource).table,data);delete row.password_hash;return row;
  }
  async edit(resource:string,id:number,body:any,user:SessionUser){
    this.authorize(resource,user,true);if(resource==='contratos')throw new BadRequestException('Utilice el servicio de contratos.');
    if(resource==='inmuebles')return this.db.transaction(async manager=>{
      const changes=this.validate(resource,body,true);
      const [before]=await manager.query('SELECT * FROM inmuebles WHERE id=$1 FOR UPDATE',[id]);if(!before)throw new NotFoundException('Inmueble no encontrado.');
      await this.domainValidation(resource,{...before,...changes});
      const [active]=await manager.query("SELECT count(*)::int total FROM contratos WHERE inmueble_id=$1 AND estado='ACTIVO'",[id]);
      if(active.total>0&&(changes.estado&&changes.estado!=='ALQUILADO'||changes.propietario_id&&changes.propietario_id!==before.propietario_id||changes.modalidad==='VENTA'))throw new ConflictException('El inmueble tiene un contrato activo. Finalícelo antes de cambiar disponibilidad, propietario o modalidad.');
      return this.update('inmuebles',id,changes,manager);
    });
    const changes=this.validate(resource,body,true),before=await this.detail(resource,id,user),data={...before,...changes};await this.domainValidation(resource,data);
    if(resource==='usuarios'){
      if(id===user.id&&(changes.activo===false||changes.rol&&changes.rol!=='ADMINISTRADOR'))throw new ConflictException('No puede quitarse su propio acceso administrativo.');
      if(changes.password){changes.password_hash=await bcrypt.hash(changes.password,12);delete changes.password;}
      if(changes.rol&&changes.rol!=='ARRENDATARIO')changes.arrendatario_id=null;
    }
    const row=await this.update(this.config(resource).table,id,changes);delete row.password_hash;return row;
  }
  async remove(resource:string,id:number,user:SessionUser){
    this.authorize(resource,user,true);if(['contratos','obligaciones','pagos','garantias'].includes(resource))throw new ConflictException('Los documentos económicos se conservan para auditoría.');
    if(resource==='usuarios'&&id===user.id)throw new ConflictException('No puede eliminar su propio usuario.');
    const references:Record<string,string>={
      propietarios:'EXISTS(SELECT 1 FROM inmuebles WHERE propietario_id=$1) OR EXISTS(SELECT 1 FROM contratos WHERE propietario_id=$1)',
      oficinas:'EXISTS(SELECT 1 FROM inmuebles WHERE oficina_id=$1 OR oficina_llaves_id=$1) OR EXISTS(SELECT 1 FROM contratos WHERE oficina_id=$1)',
      arrendatarios:'EXISTS(SELECT 1 FROM contratos WHERE arrendatario_id=$1) OR EXISTS(SELECT 1 FROM usuarios WHERE arrendatario_id=$1)',
      clientes:'EXISTS(SELECT 1 FROM visitas WHERE cliente_id=$1)',
      inmuebles:'EXISTS(SELECT 1 FROM contratos WHERE inmueble_id=$1) OR EXISTS(SELECT 1 FROM visitas WHERE inmueble_id=$1)',
    };
    if(references[resource]){const [related]=await this.db.query(`SELECT (${references[resource]}) AS tiene`,[id]);if(related.tiene)throw new ConflictException('El registro tiene relaciones y debe conservarse.');}
    const result=await this.db.query(`DELETE FROM ${this.config(resource).table} WHERE id=$1 RETURNING id`,[id]);
    const rows=Array.isArray(result[0])?result[0]:result;if(!rows.length)throw new NotFoundException('Registro no encontrado.');return {message:'Registro eliminado.',id};
  }
}
