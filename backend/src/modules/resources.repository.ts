import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
/** Persistence shared by the validated resource services; identifiers never come from request data. */
@Injectable()
export class ResourcesRepository {
  constructor(private readonly db:DataSource){}
  async insert(table:string,data:any,manager:EntityManager=this.db.manager){
    const entries=Object.entries(data).filter(([,v])=>v!==undefined),cols=entries.map(([k])=>k);
    if(!entries.length)throw new BadRequestException('No hay datos para guardar.');
    const [row]=await manager.query(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map((_,i)=>`$${i+1}`).join(',')}) RETURNING *`,entries.map(([,v])=>v));return row;
  }
  async update(table:string,id:number,data:any,manager:EntityManager=this.db.manager){
    const entries=Object.entries(data).filter(([,v])=>v!==undefined);if(!entries.length)throw new BadRequestException('No hay cambios para guardar.');
    const result=await manager.query(`UPDATE ${table} SET ${entries.map(([k],i)=>`${k}=$${i+1}`).join(',')},updated_at=now() WHERE id=$${entries.length+1} RETURNING *`,[...entries.map(([,v])=>v),id]);const rows=Array.isArray(result[0])?result[0]:result;const row=rows[0];if(!row)throw new NotFoundException('Registro no encontrado.');return row;
  }
}
