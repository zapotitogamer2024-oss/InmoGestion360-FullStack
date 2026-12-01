import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { existsSync, mkdirSync, writeFileSync, unlinkSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { randomUUID } from 'node:crypto';
import { ResourcesService } from './resources.service';
import { SessionUser } from '../auth/auth';
export const UPLOADS=resolve(__dirname,'../../uploads');
@Injectable()
export class ImagesService {
  constructor(private readonly db:DataSource,private readonly records:ResourcesService) {mkdirSync(UPLOADS,{recursive:true});}
  async list(id:number,user:SessionUser){await this.records.detail('inmuebles',id,user);return this.db.query('SELECT * FROM inmueble_imagenes WHERE inmueble_id=$1 ORDER BY principal DESC,orden,id',[id]);}
  async upload(id:number,file:Express.Multer.File,user:SessionUser){
    this.records.authorize('inmuebles',user,true);await this.records.detail('inmuebles',id,user);
    if(!file)throw new BadRequestException('Seleccione una imagen JPG, PNG o WebP.');
    if(file.size>5*1024*1024)throw new BadRequestException('La imagen supera 5 MB.');
    const b=file.buffer;let extension='';
    if(b.length>3&&b[0]===0xff&&b[1]===0xd8&&b[2]===0xff)extension='jpg';
    if(b.length>8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))extension='png';
    if(b.length>12&&b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP')extension='webp';
    const expected=({jpg:'image/jpeg',png:'image/png',webp:'image/webp'} as any)[extension];
    if(!expected||file.mimetype!==expected)throw new BadRequestException('El contenido y el tipo de archivo deben ser JPG, PNG o WebP.');
    const filename=`${randomUUID()}.${extension}`;const path=resolve(UPLOADS,filename);writeFileSync(path,b);
    try{return await this.db.transaction(async manager=>{
      await manager.query('SELECT id FROM inmuebles WHERE id=$1 FOR UPDATE',[id]);
      const [count]=await manager.query('SELECT count(*)::int total FROM inmueble_imagenes WHERE inmueble_id=$1',[id]);
      return this.records.insert('inmueble_imagenes',{inmueble_id:id,url:'/uploads/'+filename,nombre:basename(file.originalname).slice(0,180),mime:expected,principal:count.total===0,orden:count.total},manager);
    });}catch(e){unlinkSync(path);throw e;}
  }
  async update(id:number,imageId:number,body:any,user:SessionUser){
    this.records.authorize('inmuebles',user,true);await this.records.detail('inmuebles',id,user);
    if(Object.keys(body).some(k=>!['principal','orden','nombre'].includes(k)))throw new BadRequestException('Solo puede actualizar principal, orden y nombre.');
    if(body.principal!==undefined&&typeof body.principal!=='boolean')throw new BadRequestException('Principal debe ser booleano.');
    if(body.orden!==undefined&&(!Number.isInteger(body.orden)||body.orden<0))throw new BadRequestException('Orden no válido.');
    if(body.nombre!==undefined&&(typeof body.nombre!=='string'||body.nombre.length>180))throw new BadRequestException('Nombre no válido.');
    return this.db.transaction(async manager=>{
      await manager.query('SELECT id FROM inmuebles WHERE id=$1 FOR UPDATE',[id]);
      const [img]=await manager.query('SELECT * FROM inmueble_imagenes WHERE inmueble_id=$1 AND id=$2',[id,imageId]);if(!img)throw new NotFoundException('Imagen inexistente.');
      if(body.principal)await manager.query('UPDATE inmueble_imagenes SET principal=false WHERE inmueble_id=$1',[id]);
      return this.records.update('inmueble_imagenes',imageId,body,manager);
    });
  }
  async remove(id:number,imageId:number,user:SessionUser){
    this.records.authorize('inmuebles',user,true);await this.records.detail('inmuebles',id,user);
    const img=await this.db.transaction(async manager=>{
      await manager.query('SELECT id FROM inmuebles WHERE id=$1 FOR UPDATE',[id]);
      const result=await manager.query('DELETE FROM inmueble_imagenes WHERE inmueble_id=$1 AND id=$2 RETURNING *',[id,imageId]);const rows=Array.isArray(result[0])?result[0]:result;const row=rows[0];if(!row)throw new NotFoundException('Imagen inexistente.');
      if(row.principal)await manager.query('UPDATE inmueble_imagenes SET principal=true WHERE id=(SELECT id FROM inmueble_imagenes WHERE inmueble_id=$1 ORDER BY orden,id LIMIT 1)',[id]);return row;
    });
    if(img.url.startsWith('/uploads/')){const file=resolve(UPLOADS,basename(img.url));if(existsSync(file))unlinkSync(file);}
    return {message:'Imagen eliminada.',id:imageId};
  }
}
