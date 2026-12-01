import { Module } from '@nestjs/common';
import { ResourcesService } from './resources.service';
import { ResourcesRepository } from './resources.repository';
import { ResourcesController } from './controllers';
@Module({controllers:[ResourcesController],providers:[ResourcesService,ResourcesRepository],exports:[ResourcesService]})
export class ResourcesModule {}
