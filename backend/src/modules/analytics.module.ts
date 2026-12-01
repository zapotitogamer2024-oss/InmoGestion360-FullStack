import { Module } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import { AnalyticsController } from './controllers';
@Module({controllers:[AnalyticsController],providers:[AnalyticsService]})
export class AnalyticsModule {}
