import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(resolve(root,'backend/package.json'));
require('dotenv').config({path:resolve(root,'.env'),quiet:true});
const {Client,types}=require('pg');
types.setTypeParser(1082,value=>value);
const mode=process.argv[2]||'before';
if(!['before','compare'].includes(mode))throw new Error('Use before o compare.');
const tables=['oficinas','propietarios','inmuebles','inmueble_imagenes','clientes','visitas','arrendatarios','contratos','obligaciones_mensuales','pagos','movimientos_garantia','usuarios'];
const client=new Client({host:process.env.DB_HOST,port:Number(process.env.DB_PORT||5432),user:process.env.DB_USERNAME||process.env.DB_USER,password:process.env.DB_PASSWORD,database:process.env.DB_DATABASE||process.env.DB_NAME,options:'-c timezone=America/Guayaquil'});
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const hash=row=>createHash('sha256').update(JSON.stringify(canonical(row))).digest('hex');
const folder=resolve(root,'.local');
mkdirSync(folder,{recursive:true});
const beforePath=resolve(folder,'qa-before-database.json');
await client.connect();
try{
  await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const snapshot={captured_at:new Date().toISOString(),database:process.env.DB_DATABASE||process.env.DB_NAME,excluded_columns:['password_hash'],tables:{}};
  for(const table of tables){
    const rows=(await client.query(`SELECT id,to_jsonb(t)-'password_hash' AS redacted_row FROM ${table} t ORDER BY id`)).rows;
    snapshot.tables[table]=rows.map(row=>({id:row.id,sha256:hash(row.redacted_row)}));
  }
  await client.query('COMMIT');
  if(mode==='before'){
    if(existsSync(beforePath))throw new Error('El snapshot inicial ya existe; no se sobrescribe.');
    writeFileSync(beforePath,JSON.stringify(snapshot,null,2));
    console.log(JSON.stringify({snapshot:'.local/qa-before-database.json',counts:Object.fromEntries(tables.map(table=>[table,snapshot.tables[table].length])),password_hash_excluded:true}));
  }else{
    if(!existsSync(beforePath))throw new Error('No existe snapshot inicial.');
    const before=JSON.parse(readFileSync(beforePath,'utf8'));
    const result={compared_at:new Date().toISOString(),preexisting_rows_preserved:true,preexisting_rows_unchanged:true,tables:{}};
    for(const table of tables){
      const current=new Map(snapshot.tables[table].map(row=>[row.id,row.sha256]));
      const missing=before.tables[table].filter(row=>!current.has(row.id)).map(row=>row.id);
      const changed=before.tables[table].filter(row=>current.has(row.id)&&current.get(row.id)!==row.sha256).map(row=>row.id);
      result.tables[table]={before_count:before.tables[table].length,current_count:current.size,missing_ids:missing,changed_ids:changed,new_rows:current.size-before.tables[table].length+missing.length};
      if(missing.length)result.preexisting_rows_preserved=false;
      if(changed.length)result.preexisting_rows_unchanged=false;
    }
    writeFileSync(resolve(folder,'qa-after-database-comparison.json'),JSON.stringify(result,null,2));
    console.log(JSON.stringify(result,null,2));
    if(!result.preexisting_rows_preserved)process.exitCode=1;
  }
}finally{await client.query('ROLLBACK').catch(()=>{});await client.end();}
