import { IsString, IsOptional, IsNumber, IsInt, IsEmail, IsIn, IsDateString, Min, Max, MaxLength, MinLength, IsBoolean } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
export class ContactDto {
  @IsOptional() @IsString() @MaxLength(30) identificacion?:string;
  @IsOptional() @IsString() @MaxLength(100) nombres?:string;
  @IsOptional() @IsString() @MaxLength(100) apellidos?:string;
  @IsOptional() @IsString() @MaxLength(30) telefono?:string;
  @IsOptional() @IsEmail() correo?:string;
  @IsOptional() @IsString() @MaxLength(100) ciudad?:string;
  @IsOptional() @IsIn(['ACTIVO','INACTIVO']) estado?:string;
}
export class PropietarioDto extends ContactDto { @IsOptional() @IsString() @MaxLength(300) direccion?:string; }
export class ClienteDto extends ContactDto { @IsOptional() @IsString() @MaxLength(3000) observaciones?:string; }
export class ArrendatarioDto extends ContactDto {
  @IsOptional() @IsString() @MaxLength(300) direccion?:string;
  @IsOptional() @IsString() @MaxLength(120) ocupacion?:string;
  @IsOptional() @IsString() @MaxLength(3000) referencias?:string;
}
export class OficinaDto {
  @IsOptional() @IsString() @MaxLength(30) codigo?:string;
  @IsOptional() @IsString() @MaxLength(120) nombre?:string;
  @IsOptional() @IsString() @MaxLength(300) direccion?:string;
  @IsOptional() @IsString() @MaxLength(100) ciudad?:string;
  @IsOptional() @IsString() @MaxLength(100) canton?:string;
  @IsOptional() @IsString() @MaxLength(30) telefono?:string;
  @IsOptional() @IsEmail() correo?:string;
  @IsOptional() @IsIn(['ACTIVO','INACTIVO']) estado?:string;
}
export class InmuebleDto {
  @IsOptional() @IsString() @MaxLength(40) referencia?:string;
  @IsOptional() @IsString() @MaxLength(180) titulo?:string;
  @IsOptional() @IsIn(['CASA','DEPARTAMENTO','VILLA','LOCAL_COMERCIAL','OFICINA']) tipo?:string;
  @IsOptional() @IsNumber() @Min(1) superficie?:number;
  @IsOptional() @IsString() @MaxLength(300) direccion?:string;
  @IsOptional() @IsString() @MaxLength(100) ciudad?:string;
  @IsOptional() @IsString() @MaxLength(100) canton?:string;
  @IsOptional() @IsString() @MaxLength(100) zona?:string;
  @IsOptional() @IsString() @MaxLength(6000) descripcion?:string;
  @IsOptional() @IsIn(['VENTA','ALQUILER','AMBAS']) modalidad?:string;
  @IsOptional() @IsNumber() @Min(0.01) precio_venta?:number;
  @IsOptional() @IsNumber() @Min(0.01) precio_alquiler?:number;
  @IsOptional() @IsInt() @Min(1) propietario_id?:number;
  @IsOptional() @IsInt() @Min(1) oficina_id?:number;
  @IsOptional() @IsInt() @Min(1) oficina_llaves_id?:number;
  @IsOptional() @IsIn(['DISPONIBLE','RESERVADO','ALQUILADO','VENDIDO','MANTENIMIENTO']) estado?:string;
  @IsOptional() @IsInt() @Min(0) habitaciones?:number;
  @IsOptional() @IsInt() @Min(0) banos?:number;
  @IsOptional() @IsInt() @Min(0) cocinas?:number;
  @IsOptional() @IsNumber() @Min(0) parcela?:number;
  @IsOptional() @IsString() @MaxLength(160) urbanizacion?:string;
  @IsOptional() @IsString() @MaxLength(3000) equipamiento?:string;
  @IsOptional() @IsInt() @Min(1) numero_accesos?:number;
  @IsOptional() @IsString() @MaxLength(3000) acondicionamiento?:string;
}
export class VisitaDto {
  @IsOptional() @IsInt() @Min(1) inmueble_id?:number;
  @IsOptional() @IsInt() @Min(1) cliente_id?:number;
  @IsOptional() @IsDateString() fecha?:string;
  @IsOptional() @IsString() @MaxLength(8) hora?:string;
  @IsOptional() @IsIn(['PROGRAMADA','REALIZADA','CANCELADA']) estado?:string;
  @IsOptional() @IsString() @MaxLength(3000) observaciones?:string;
}
export class ContratoDto {
  @IsOptional() @IsString() @MaxLength(50) codigo?:string;
  @IsOptional() @IsInt() @Min(1) inmueble_id?:number;
  @IsOptional() @IsInt() @Min(1) propietario_id?:number;
  @IsOptional() @IsInt() @Min(1) arrendatario_id?:number;
  @IsOptional() @IsInt() @Min(1) oficina_id?:number;
  @IsOptional() @IsDateString() fecha_inicio?:string;
  @IsOptional() @IsDateString() fecha_fin?:string;
  @IsOptional() @IsNumber() @Min(0.01) canon_mensual?:number;
  @IsOptional() @IsNumber() @Min(0) garantia?:number;
  @IsOptional() @IsInt() @Min(1) @Max(28) dia_vencimiento?:number;
  @IsOptional() @IsString() @MaxLength(6000) condiciones?:string;
  @IsOptional() @IsString() @MaxLength(3000) observaciones?:string;
}
export class ObligacionDto {
  @IsInt() @Min(1) contrato_id!:number;
  @IsDateString() periodo!:string;
  @IsDateString() fecha_vencimiento!:string;
  @IsOptional() @IsNumber() @Min(0.01) valor_mensual?:number;
  @IsOptional() @IsString() @MaxLength(3000) observaciones?:string;
}
export class PagoDto {
  @IsInt() @Min(1) obligacion_id!:number;
  @IsNumber() @Min(0.01) valor!:number;
  @IsOptional() @IsDateString() fecha_pago?:string;
  @IsIn(['TRANSFERENCIA','EFECTIVO','TARJETA','DEPOSITO']) metodo!:string;
  @IsOptional() @IsString() @MaxLength(200) comprobante?:string;
  @IsOptional() @IsString() @MaxLength(3000) observaciones?:string;
}
export class GarantiaDto {
  @IsInt() @Min(1) contrato_id!:number;
  @IsIn(['RECEPCION','DESCUENTO','DEVOLUCION']) tipo!:string;
  @IsNumber() @Min(0.01) valor!:number;
  @IsOptional() @IsDateString() fecha?:string;
  @IsString() @MinLength(3) @MaxLength(3000) motivo!:string;
}
export class UsuarioDto {
  @IsOptional() @IsString() @MaxLength(120) nombre?:string;
  @IsOptional() @IsEmail() email?:string;
  @IsOptional() @IsString() @MinLength(10) @MaxLength(72) password?:string;
  @IsOptional() @IsIn(['ADMINISTRADOR','AGENTE','ARRENDATARIO']) rol?:string;
  @IsOptional() @IsInt() @Min(1) arrendatario_id?:number;
  @IsOptional() @IsBoolean() activo?:boolean;
}
// Register the complete DTO field descriptions without requiring the Swagger CLI plugin.
const numericFields=['superficie','precio_venta','precio_alquiler','propietario_id','oficina_id','oficina_llaves_id','habitaciones','banos','cocinas','parcela','numero_accesos','inmueble_id','cliente_id','arrendatario_id','canon_mensual','garantia','dia_vencimiento','contrato_id','valor_mensual','obligacion_id','valor'];
const enums:Record<string,string[]>={rol:['ADMINISTRADOR','AGENTE','ARRENDATARIO'],modalidad:['VENTA','ALQUILER','AMBAS'],metodo:['TRANSFERENCIA','EFECTIVO','TARJETA','DEPOSITO']};
for(const dto of [PropietarioDto,ClienteDto,ArrendatarioDto,OficinaDto,InmuebleDto,VisitaDto,ContratoDto,ObligacionDto,PagoDto,GarantiaDto,UsuarioDto]){
  for(const key of Object.keys(new dto())){
    const options:any={type:numericFields.includes(key)?Number:key==='activo'?Boolean:String};
    if(enums[key])options.enum=enums[key];
    if(key.startsWith('fecha')||key==='periodo'){options.format='date';options.example=key==='periodo'?'2026-11-01':'2026-11-30';}
    if(key==='hora')options.example='10:30';
    if(key==='password'){options.writeOnly=true;options.minLength=10;}
    ApiPropertyOptional(options)(dto.prototype,key);
  }
}
