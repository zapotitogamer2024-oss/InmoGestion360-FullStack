import { Module } from '@nestjs/common';
import { ResourcesModule } from './resources.module';
import { ImagesService } from './images.service';
import { ImagesController } from './controllers';
@Module({imports:[ResourcesModule],controllers:[ImagesController],providers:[ImagesService]})
export class ImagesModule {}
