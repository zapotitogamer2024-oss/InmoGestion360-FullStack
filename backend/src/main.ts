import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { ApiExceptionFilter } from './common/errors';
import { UPLOADS } from './modules/images.service';
async function bootstrap(){
  const app=await NestFactory.create<NestExpressApplication>(AppModule,{logger:['error','warn','log']});
  app.use(helmet({crossOriginResourcePolicy:{policy:'cross-origin'}}));
  app.enableCors({origin:['http://localhost:4200','http://127.0.0.1:4200'],methods:['GET','POST','PATCH','DELETE','OPTIONS'],allowedHeaders:['Content-Type','Authorization'],exposedHeaders:['Content-Disposition']});
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({whitelist:true,forbidNonWhitelisted:true,transform:true}));
  app.useGlobalFilters(new ApiExceptionFilter());
  app.useStaticAssets(UPLOADS,{prefix:'/uploads/',index:false});
  const document=SwaggerModule.createDocument(app,new DocumentBuilder().setTitle('InmoGestión 360').setDescription('API REST de gestión inmobiliaria. Importes en USD; fechas ISO. Consulte database/schema-contract.md para los campos de cada recurso.').setVersion('1.0').addBearerAuth().build());
  SwaggerModule.setup('api/docs',app,document);
  const port=Number(process.env.PORT)||3000;await app.listen(port,'127.0.0.1');
  console.log(`InmoGestión 360 API: http://localhost:${port}/api · Swagger: http://localhost:${port}/api/docs`);
}
bootstrap().catch(()=>{console.error('No se pudo iniciar la API. Revise la conexión PostgreSQL, las migraciones y la configuración local.');process.exitCode=1;});
