import { Module } from '@nestjs/common';
import { ResourcesModule } from './resources.module';
import { FinanceService } from './finance.service';
import { FinanceController } from './controllers';
@Module({imports:[ResourcesModule],controllers:[FinanceController],providers:[FinanceService]})
export class FinanceModule {}
