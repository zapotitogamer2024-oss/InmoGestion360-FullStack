import { Body, CanActivate, Controller, ExecutionContext, ForbiddenException, Get, Injectable, Post, Req, SetMetadata, UnauthorizedException, UseGuards } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import { IsEmail, IsString, MinLength, MaxLength } from 'class-validator';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import * as bcrypt from 'bcrypt';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
export type Role = 'ADMINISTRADOR' | 'AGENTE' | 'ARRENDATARIO';
export interface SessionUser {id:number;email:string;nombre:string;rol:Role;arrendatario_id:number|null;}
export const Roles = (...roles:Role[]) => SetMetadata('roles',roles);
export function jwtSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32) return process.env.JWT_SECRET;
  const path = resolve(__dirname,'../../.jwt-secret');
  if (!existsSync(path)) writeFileSync(path, randomBytes(64).toString('hex'),{mode:0o600,flag:'wx'});
  return readFileSync(path,'utf8').trim();
}
export class LoginDto {
  @ApiProperty() @IsEmail() @MaxLength(160) email!:string;
  @ApiProperty() @IsString() @MinLength(8) @MaxLength(100) password!:string;
}
@Injectable()
export class AuthService {
  constructor(private readonly db:DataSource,private readonly jwt:JwtService) {}
  async login(dto:LoginDto) {
    const [user] = await this.db.query('SELECT id,email,nombre,rol,arrendatario_id,password_hash,activo FROM usuarios WHERE lower(email)=lower($1)',[dto.email]);
    if (!user?.activo || !await bcrypt.compare(dto.password,user.password_hash)) throw new UnauthorizedException('Correo o contraseña incorrectos.');
    const {password_hash,activo,...safe} = user;
    return {access_token:await this.jwt.signAsync({sub:user.id}),user:safe};
  }
  async user(id:number):Promise<SessionUser> {
    const [user] = await this.db.query('SELECT id,email,nombre,rol,arrendatario_id FROM usuarios WHERE id=$1 AND activo=true',[id]);
    if (!user) throw new UnauthorizedException('Sesión no válida.');
    return user;
  }
}
@Injectable()
export class JwtGuard implements CanActivate {
  constructor(private readonly jwt:JwtService,private readonly auth:AuthService){}
  async canActivate(context:ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token) throw new UnauthorizedException('Inicie sesión para continuar.');
    try {const data = await this.jwt.verifyAsync(token); req.user = await this.auth.user(Number(data.sub)); return true;} catch {throw new UnauthorizedException('Su sesión ha expirado o no es válida.');}
  }
}
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector:Reflector){}
  canActivate(context:ExecutionContext) {
    const roles = this.reflector.getAllAndOverride<Role[]>('roles',[context.getHandler(),context.getClass()]);
    if (roles && !roles.includes(context.switchToHttp().getRequest().user?.rol)) throw new ForbiddenException('Su rol no tiene permisos para esta operación.');
    return true;
  }
}
@ApiTags('Autenticación')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth:AuthService){}
  @Post('login') login(@Body() dto:LoginDto) {return this.auth.login(dto);}
  @ApiBearerAuth() @UseGuards(JwtGuard) @Get('me') me(@Req() req:any){return req.user;}
}
