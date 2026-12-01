import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { DatabaseModule } from '../database/database.module';
import { AuthController, AuthService, JwtGuard, jwtSecret, RolesGuard } from './auth';
@Global()
@Module({imports:[DatabaseModule,JwtModule.register({global:true,secret:jwtSecret(),signOptions:{expiresIn:'8h'}})],controllers:[AuthController],providers:[AuthService,JwtGuard,RolesGuard],exports:[AuthService,JwtGuard,RolesGuard,JwtModule]})
export class AuthModule {}
