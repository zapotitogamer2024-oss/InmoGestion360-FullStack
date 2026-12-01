import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiExtraModels, ApiOperation, ApiQuery, ApiTags, getSchemaPath } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtGuard, Roles, RolesGuard } from '../auth/auth';
import { ResourcesService } from './resources.service';
import { FinanceService } from './finance.service';
import { AnalyticsService } from './analytics.service';
import { ImagesService } from './images.service';
import { ArrendatarioDto, ClienteDto, GarantiaDto, InmuebleDto, ObligacionDto, OficinaDto, PagoDto, ContratoDto, PropietarioDto, UsuarioDto, VisitaDto } from './dtos';
@ApiBearerAuth() @ApiTags('Contratos y finanzas') @UseGuards(JwtGuard,RolesGuard) @Controller()
export class FinanceController {
  constructor(private readonly finance:FinanceService){}
  @Post('contratos') @ApiBody({type:ContratoDto}) createContract(@Body() body:any,@Req() req:any){return this.finance.createContract(body,req.user);}
  @Patch('contratos/:id') @ApiBody({type:ContratoDto}) editContract(@Param('id',ParseIntPipe) id:number,@Body() body:any,@Req() req:any){return this.finance.editContract(id,body,req.user);}
  @Post('contratos/:id/:action') action(@Param('id',ParseIntPipe) id:number,@Param('action') action:string,@Body() body:any,@Req() req:any){return this.finance.action(id,action,body||{},req.user);}
  @Post('obligaciones') obligation(@Body() body:ObligacionDto,@Req() req:any){return this.finance.obligation(body,req.user);}
  @Post('pagos') payment(@Body() body:PagoDto,@Req() req:any){return this.finance.payment(body,req.user);}
  @Post('garantias') guarantee(@Body() body:GarantiaDto,@Req() req:any){return this.finance.guarantee(body,req.user);}
}
@ApiBearerAuth() @ApiTags('Indicadores y reportes') @UseGuards(JwtGuard,RolesGuard) @Roles('ADMINISTRADOR') @Controller()
export class AnalyticsController {
  constructor(private readonly analytics:AnalyticsService){}
  @Get('dashboard') dashboard(){return this.analytics.dashboard();}
  @Get('reportes') reports(@Query() query:any,@Req() req:any){return this.analytics.report(query,req.user);}
  @Get('consultas') queries(@Query() query:any,@Req() req:any){return this.analytics.report(query,req.user);}
  @Get('reportes/excel') async excel(@Query() query:any,@Req() req:any,@Res() res:any){
    const buffer=await this.analytics.excel(query,req.user);res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');res.setHeader('Content-Disposition',`attachment; filename="inmogestion-${String(query.tipo||'reporte').replace(/[^a-z_]/gi,'')}.xlsx"`);res.send(buffer);
  }
}
@ApiBearerAuth() @ApiTags('Imágenes') @UseGuards(JwtGuard,RolesGuard) @Controller('inmuebles/:id/imagenes')
export class ImagesController {
  constructor(private readonly images:ImagesService){}
  @Get() list(@Param('id',ParseIntPipe) id:number,@Req() req:any){return this.images.list(id,req.user);}
  @Post() @ApiConsumes('multipart/form-data') @ApiBody({schema:{type:'object',properties:{file:{type:'string',format:'binary'}}}}) @UseInterceptors(FileInterceptor('file',{limits:{fileSize:5*1024*1024,files:1}})) upload(@Param('id',ParseIntPipe) id:number,@UploadedFile() file:Express.Multer.File,@Req() req:any){return this.images.upload(id,file,req.user);}
  @Patch(':imageId') update(@Param('id',ParseIntPipe) id:number,@Param('imageId',ParseIntPipe) imageId:number,@Body() body:any,@Req() req:any){return this.images.update(id,imageId,body,req.user);}
  @Delete(':imageId') remove(@Param('id',ParseIntPipe) id:number,@Param('imageId',ParseIntPipe) imageId:number,@Req() req:any){return this.images.remove(id,imageId,req.user);}
}
const readRoutes=['inmuebles','propietarios','oficinas','clientes','visitas','arrendatarios','contratos','obligaciones','pagos','garantias','usuarios'];
const writeRoutes=['inmuebles','propietarios','oficinas','clientes','visitas','arrendatarios','usuarios'];
const resourceModels=[InmuebleDto,PropietarioDto,OficinaDto,ClienteDto,VisitaDto,ArrendatarioDto,UsuarioDto];
@ApiBearerAuth() @ApiExtraModels(...resourceModels) @ApiTags('Gestión de recursos') @UseGuards(JwtGuard,RolesGuard) @Controller()
export class ResourcesController {
  constructor(private readonly records:ResourcesService){}
  private resource(req:any){return String(req.path).split('/').filter(Boolean)[1];}
  @Get(readRoutes) @ApiOperation({summary:'Listar con búsqueda, filtros combinables, paginación y ordenamiento'})
  @ApiQuery({name:'q',required:false}) @ApiQuery({name:'page',required:false,type:Number}) @ApiQuery({name:'limit',required:false,type:Number}) @ApiQuery({name:'sort',required:false}) @ApiQuery({name:'order',required:false,enum:['ASC','DESC']}) @ApiQuery({name:'estado',required:false}) @ApiQuery({name:'ciudad',required:false}) @ApiQuery({name:'tipo',required:false}) @ApiQuery({name:'modalidad',required:false}) @ApiQuery({name:'precio_min',required:false,type:Number}) @ApiQuery({name:'precio_max',required:false,type:Number})
  list(@Query() query:any,@Req() req:any){return this.records.list(this.resource(req),query,req.user);}
  @Get(readRoutes.map(r=>r+'/:id')) detail(@Param('id',ParseIntPipe) id:number,@Req() req:any){return this.records.detail(this.resource(req),id,req.user);}
  @Post(writeRoutes) @ApiBody({schema:{oneOf:resourceModels.map(m=>({$ref:getSchemaPath(m)}))}}) create(@Body() body:any,@Req() req:any){return this.records.create(this.resource(req),body,req.user);}
  @Patch(writeRoutes.map(r=>r+'/:id')) @ApiBody({schema:{oneOf:resourceModels.map(m=>({$ref:getSchemaPath(m)}))}}) update(@Param('id',ParseIntPipe) id:number,@Body() body:any,@Req() req:any){return this.records.edit(this.resource(req),id,body,req.user);}
  @Delete([...writeRoutes,'contratos','obligaciones','pagos','garantias'].map(r=>r+'/:id')) delete(@Param('id',ParseIntPipe) id:number,@Req() req:any){return this.records.remove(this.resource(req),id,req.user);}
}
