import { Controller, Get, Module } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './auth/auth.module';
import { ResourcesModule } from './modules/resources.module';
import { FinanceModule } from './modules/finance.module';
import { AnalyticsModule } from './modules/analytics.module';
import { ImagesModule } from './modules/images.module';
import { ApiTags } from '@nestjs/swagger';
@ApiTags('Salud') @Controller('health')
class HealthController {
  constructor(private readonly db:DataSource){}
  @Get() async health(){await this.db.query('SELECT 1');return {status:'ok',database:'PostgreSQL',timestamp:new Date().toISOString()};}
}
@Module({
  imports:[DatabaseModule,AuthModule,FinanceModule,AnalyticsModule,ImagesModule,ResourcesModule],
  controllers:[HealthController]
})
export class AppModule {}
