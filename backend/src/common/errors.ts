import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(error: any, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse();
    let status = error instanceof HttpException ? error.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = error instanceof HttpException ? ((error.getResponse() as any)?.message || error.message) : 'No se pudo completar la operación.';
    const code=String(error?.code||error?.driverError?.code||'');
    if (['23505','23P01','23503','23514','23502','22P02','22007','22008'].includes(code)) {
      status = ['23505','23P01','23503'].includes(code) ? 409 : 400;
      message = ({'23505':'Ya existe un registro con los mismos datos únicos.','23P01':'El período se superpone con otro contrato activo.','23503':'El registro está relacionado con otros datos y no puede eliminarse o la relación no existe.','23514':'Los datos incumplen una restricción de integridad.','23502':'Falta un campo obligatorio.','22P02':'Uno de los valores no tiene el formato esperado.','22007':'La fecha no es válida.','22008':'La fecha no es válida.'} as any)[code];
    }
    response.status(status).json({statusCode:status,message,error:status >= 500 ? 'Error interno' : 'Solicitud rechazada',timestamp:new Date().toISOString()});
  }
}
