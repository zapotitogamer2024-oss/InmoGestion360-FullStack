import { Global, Module } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppDataSource } from './data-source';
@Global()
@Module({providers:[{provide:DataSource,useFactory:async()=>AppDataSource.isInitialized?AppDataSource:AppDataSource.initialize()}],exports:[DataSource]})
export class DatabaseModule {}
