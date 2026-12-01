import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { ResourcesService } from './resources.service';
import { SessionUser } from '../auth/auth';
import { GarantiaDto, ObligacionDto, PagoDto } from './dtos';
const cents=(n:any)=>Math.round(Number(n)*100);
@Injectable()
export class FinanceService {
  constructor(private readonly db:DataSource,private readonly records:ResourcesService){}
  async validateContract(data:any,manager:EntityManager,exclude?:number){
    if(!data.fecha_inicio||!data.fecha_fin||data.fecha_inicio>data.fecha_fin)throw new BadRequestException('La fecha final debe ser igual o posterior a la inicial.');
    if(!(Number(data.canon_mensual)>0)||Number(data.garantia)<0)throw new BadRequestException('Revise el canon y la garantía.');
    const [property]=await manager.query('SELECT * FROM inmuebles WHERE id=$1 FOR UPDATE',[data.inmueble_id]);
    if(!property)throw new NotFoundException('Inmueble inexistente.');
    if(Number(property.propietario_id)!==Number(data.propietario_id))throw new BadRequestException('El propietario debe corresponder al inmueble seleccionado.');
    if(!['ALQUILER','AMBAS'].includes(property.modalidad))throw new ConflictException('El inmueble no está publicado para alquiler.');
    if(['VENDIDO','MANTENIMIENTO'].includes(property.estado))throw new ConflictException('El inmueble no está disponible para contratar.');
    if(data.estado==='ACTIVO'){
      const [overlap]=await manager.query("SELECT id FROM contratos WHERE inmueble_id=$1 AND estado='ACTIVO' AND fecha_inicio<=$3 AND fecha_fin>=$2 AND id<>$4 LIMIT 1",[data.inmueble_id,data.fecha_inicio,data.fecha_fin,exclude||0]);
      if(overlap)throw new ConflictException('El inmueble ya tiene un contrato activo durante ese período.');
      // A property can have subsequent future contracts. The period lock and exclusion protect both requests.
      if(property.estado==='RESERVADO')throw new ConflictException('El inmueble está reservado. Libere la reserva antes de activar el contrato.');
    }
  }
  async createContract(body:any,user:SessionUser){
    this.records.authorize('contratos',user,true);const data=this.records.validate('contratos',body);data.estado='PENDIENTE';
    return this.db.transaction(async manager=>{await this.validateContract(data,manager);return this.records.insert('contratos',data,manager);});
  }
  async editContract(id:number,body:any,user:SessionUser){
    this.records.authorize('contratos',user,true);const changes=this.records.validate('contratos',body,true);
    return this.db.transaction(async manager=>{
      const [before]=await manager.query('SELECT * FROM contratos WHERE id=$1 FOR UPDATE',[id]);if(!before)throw new NotFoundException('Contrato inexistente.');
      if(['FINALIZADO','CANCELADO'].includes(before.estado))throw new ConflictException('El contrato ya está cerrado. Puede renovarlo con un nuevo documento.');
      const [financial]=await manager.query('SELECT EXISTS(SELECT 1 FROM obligaciones_mensuales WHERE contrato_id=$1) OR EXISTS(SELECT 1 FROM movimientos_garantia WHERE contrato_id=$1) AS tiene',[id]);
      if(before.estado==='ACTIVO'||financial.tiene){for(const key of ['inmueble_id','propietario_id','arrendatario_id','canon_mensual','garantia'])if(changes[key]!==undefined&&String(changes[key])!==String(before[key])&&Number(changes[key])!==Number(before[key]))throw new ConflictException('Los participantes y valores pactados se conservan. Finalice y renueve el contrato para cambiarlos.');}
      await this.validateContract({...before,...changes},manager,id);return this.records.update('contratos',id,changes,manager);
    });
  }
  async action(id:number,action:string,body:any,user:SessionUser){
    this.records.authorize('contratos',user,true);
    if(!['activar','renovar','finalizar','cancelar'].includes(action))throw new BadRequestException('Acción de contrato no válida.');
    return this.db.transaction(async manager=>{
      const [contract]=await manager.query('SELECT * FROM contratos WHERE id=$1 FOR UPDATE',[id]);if(!contract)throw new NotFoundException('Contrato inexistente.');
      if(action==='renovar'){
        if(contract.estado==='CANCELADO')throw new ConflictException('Un contrato cancelado no puede renovarse.');
        const updates=this.records.validate('contratos',body,true);
        if(!updates.codigo||!updates.fecha_inicio||!updates.fecha_fin)throw new BadRequestException('La renovación requiere código nuevo y fechas de inicio y fin.');
        if(updates.fecha_inicio<=contract.fecha_fin)throw new BadRequestException('La renovación debe iniciar después del contrato original.');
        const {id:oldId,created_at,updated_at,...base}=contract;const renewal={...base,...updates,contrato_origen_id:id,estado:'PENDIENTE'};
        await this.validateContract(renewal,manager);return this.records.insert('contratos',renewal,manager);
      }
      const state={activar:'ACTIVO',finalizar:'FINALIZADO',cancelar:'CANCELADO'}[action]!;
      if(action==='activar'&&contract.estado!=='PENDIENTE')throw new ConflictException('Solo se pueden activar contratos pendientes.');
      if(action==='finalizar'&&contract.estado!=='ACTIVO')throw new ConflictException('Solo se pueden finalizar contratos activos.');
      if(action==='cancelar'&&!['PENDIENTE','ACTIVO'].includes(contract.estado))throw new ConflictException('Este contrato ya está cerrado.');
      if(action==='activar')await this.validateContract({...contract,estado:state},manager,id);
      const result=await this.records.update('contratos',id,{estado:state},manager);
      if(action==='activar')await manager.query("UPDATE inmuebles SET estado='ALQUILADO',updated_at=now() WHERE id=$1",[contract.inmueble_id]);
      else await manager.query("UPDATE inmuebles SET estado='DISPONIBLE',updated_at=now() WHERE id=$1 AND estado='ALQUILADO' AND NOT EXISTS(SELECT 1 FROM contratos WHERE inmueble_id=$1 AND estado='ACTIVO')",[contract.inmueble_id]);
      return result;
    });
  }
  async obligation(dto:ObligacionDto,user:SessionUser){
    this.records.authorize('obligaciones',user,true);
    return this.db.transaction(async manager=>{
      const [contract]=await manager.query('SELECT * FROM contratos WHERE id=$1 FOR UPDATE',[dto.contrato_id]);if(!contract)throw new NotFoundException('Contrato inexistente.');
      if(!['ACTIVO','FINALIZADO'].includes(contract.estado))throw new ConflictException('Solo se generan obligaciones para contratos activados.');
      if(!/^\d{4}-\d{2}-01$/.test(dto.periodo))throw new BadRequestException('El período debe ser el primer día del mes.');
      if(dto.periodo.slice(0,7)<String(contract.fecha_inicio).slice(0,7)||dto.periodo.slice(0,7)>String(contract.fecha_fin).slice(0,7))throw new BadRequestException('El período no corresponde a la vigencia del contrato.');
      if(dto.valor_mensual!==undefined&&cents(dto.valor_mensual)!==cents(contract.canon_mensual))throw new BadRequestException('La obligación debe respetar el canon pactado en el contrato.');
      return this.records.insert('obligaciones_mensuales',{...dto,valor_mensual:Number(contract.canon_mensual)},manager);
    });
  }
  async payment(dto:PagoDto,user:SessionUser){
    this.records.authorize('pagos',user,true);
    return this.db.transaction(async manager=>{
      const [obligation]=await manager.query('SELECT * FROM obligaciones_mensuales WHERE id=$1 FOR UPDATE',[dto.obligacion_id]);if(!obligation)throw new NotFoundException('Obligación inexistente.');
      const [paid]=await manager.query('SELECT COALESCE(sum(valor),0) total FROM pagos WHERE obligacion_id=$1',[dto.obligacion_id]);
      if(cents(dto.valor)>cents(obligation.valor_mensual)-cents(paid.total))throw new ConflictException('El abono supera el saldo pendiente.');
      if(cents(dto.valor)!==Number(dto.valor)*100 && Math.abs(cents(dto.valor)-Number(dto.valor)*100)>0.00001)throw new BadRequestException('Use como máximo dos decimales.');
      const [today]=await manager.query('SELECT CURRENT_DATE::text fecha');
      return this.records.insert('pagos',{...dto,fecha_pago:dto.fecha_pago||today.fecha},manager);
    });
  }
  async guarantee(dto:GarantiaDto,user:SessionUser){
    this.records.authorize('garantias',user,true);
    return this.db.transaction(async manager=>{
      const [contract]=await manager.query('SELECT * FROM contratos WHERE id=$1 FOR UPDATE',[dto.contrato_id]);if(!contract)throw new NotFoundException('Contrato inexistente.');
      const [sums]=await manager.query("SELECT COALESCE(sum(CASE WHEN tipo='RECEPCION' THEN valor ELSE -valor END),0) saldo,COALESCE(sum(CASE WHEN tipo='RECEPCION' THEN valor ELSE 0 END),0) recibido FROM movimientos_garantia WHERE contrato_id=$1",[dto.contrato_id]);
      if(dto.tipo==='RECEPCION'&&cents(sums.recibido)+cents(dto.valor)>cents(contract.garantia))throw new ConflictException('La recepción supera la garantía pactada.');
      if(dto.tipo!=='RECEPCION'&&cents(dto.valor)>cents(sums.saldo))throw new ConflictException('El movimiento supera el saldo de garantía disponible.');
      const [today]=await manager.query('SELECT CURRENT_DATE::text fecha');
      return this.records.insert('movimientos_garantia',{...dto,fecha:dto.fecha||today.fecha},manager);
    });
  }
}
