import { AppDataSource } from './data-source';
import { hash } from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const month = (offset: number, day = 1): string => {
  const d = new Date();
  return `${d.getFullYear() + Math.floor((d.getMonth() + offset) / 12)}-${String(((d.getMonth() + offset) % 12 + 12) % 12 + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guayaquil' });
const datePlus = (days: number) => { const d = new Date(`${today()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
const cities = ['Machala', 'Pasaje', 'Santa Rosa', 'Cuenca', 'Loja'];
const firstNames = ['Valentina', 'Mateo', 'Isabella', 'Sebastián', 'Camila', 'Nicolás', 'Sofía', 'Daniel', 'Luciana', 'Emilio', 'Victoria', 'Gabriel', 'Martina', 'Alejandro', 'Renata'];
const lastNames = ['Zambrano', 'Vera', 'Córdova', 'Mendoza', 'Jaramillo', 'Torres', 'Paredes', 'Castillo', 'Romero', 'Aguilar', 'Espinoza', 'Maldonado', 'Salazar', 'Cabrera', 'Reyes'];
const photos = [
  'photo-1600596542815-ffad4c1539a9', 'photo-1600607687920-4e2a09cf159d',
  'photo-1600585154340-be6161a56a0c', 'photo-1600047509807-ba8f99d2cdde',
  'photo-1600566753190-17f0baa2a6c3', 'photo-1512917774080-9991f1c4c750',
  'photo-1600210492486-724fe5c67fb0', 'photo-1564013799919-ab600027ffc6',
];

async function seed() {
  await AppDataSource.initialize();
  try {
    await AppDataSource.runMigrations({ transaction: 'all' });
    const credentialsPath = resolve(__dirname, '../../.demo-credentials.json');
    const savedCredentials: any = existsSync(credentialsPath) ? JSON.parse(readFileSync(credentialsPath, 'utf8')) : {};
    const credentials: Record<string, string> = Array.isArray(savedCredentials.users)
      ? Object.fromEntries(savedCredentials.users.map((u: any) => [u.email, u.password]))
      : savedCredentials;
    const accounts = [
      { email: 'admin@inmogestion360.local', nombre: 'Administración 360', rol: 'ADMINISTRADOR', tenant: null },
      { email: 'agente@inmogestion360.local', nombre: 'Carolina Asesoría', rol: 'AGENTE', tenant: null },
      { email: 'agente.cuenca@inmogestion360.local', nombre: 'Diego Asesoría Cuenca', rol: 'AGENTE', tenant: null },
      { email: 'arrendatario@inmogestion360.local', nombre: 'Valentina Zambrano', rol: 'ARRENDATARIO', tenant: 0 },
      { email: 'arrendatario2@inmogestion360.local', nombre: 'Mateo Vera', rol: 'ARRENDATARIO', tenant: 1 },
      { email: 'arrendatario3@inmogestion360.local', nombre: 'Isabella Córdova', rol: 'ARRENDATARIO', tenant: 2 },
    ];
    for (const account of accounts) credentials[account.email] ||= process.env.DEMO_PASSWORD || `Demo!${randomBytes(12).toString('base64url')}9a`;
    // Only local development accounts: this file is excluded from Git, never logged.
    writeFileSync(credentialsPath, JSON.stringify({ users: accounts.map(a => ({ email: a.email, password: credentials[a.email], rol: a.rol, arrendatario_id: a.tenant === null ? null : a.tenant + 1 })) }, null, 2), { mode: 0o600 });
    const hashes = await Promise.all(accounts.map(a => hash(credentials[a.email], 12)));
    let seededTenantIds: number[] = [];
    await AppDataSource.transaction(async manager => {
      // One lock makes concurrent seed invocations idempotent as well.
      await manager.query('SELECT pg_advisory_xact_lock(3602026)');
      const upsert = async (table: string, columns: string[], values: unknown[], unique: string): Promise<number> => {
        const rows = await manager.query(`INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(',')}) ON CONFLICT (${unique}) DO NOTHING RETURNING id`, values);
        if (rows.length) return rows[0].id;
        return (await manager.query(`SELECT id FROM ${table} WHERE ${unique}=$1`, [values[columns.indexOf(unique)]]))[0].id;
      };
      const offices: number[] = [];
      for (let i = 0; i < 5; i++) offices.push(await upsert('oficinas', ['codigo','nombre','direccion','ciudad','canton','telefono','correo'], [`OF-${String(i+1).padStart(3,'0')}`,`InmoGestión ${cities[i]}`,`Av. Central ${120+i*20} y calle Los Cedros`,cities[i],cities[i],`07290${String(1000+i).padStart(4,'0')}`,`${cities[i].toLowerCase().replace(' ','')}@inmogestion360.example`], 'codigo'));
      const owners: number[] = [];
      for (let i = 0; i < 10; i++) owners.push(await upsert('propietarios', ['identificacion','nombres','apellidos','telefono','correo','direccion','ciudad'], [`DEMO-P-${String(i+1).padStart(4,'0')}`,firstNames[(i+5)%15],lastNames[(i+5)%15],`099800${String(i+1).padStart(4,'0')}`,`propietario${i+1}@example.com`,`Calle de las Acacias ${100+i}`,cities[i%5]], 'identificacion'));
      const tenants: number[] = [];
      for (let i=0;i<15;i++) tenants.push(await upsert('arrendatarios',['identificacion','nombres','apellidos','telefono','correo','direccion','ciudad','ocupacion','referencias'],[`DEMO-A-${String(i+1).padStart(4,'0')}`,firstNames[i],lastNames[i],`099700${String(i+1).padStart(4,'0')}`,`arrendatario${i+1}@example.com`,`Av. Los Almendros ${200+i}`,cities[i%5],['Docente','Ingeniería','Comercio','Medicina','Diseño'][i%5],`Referencia ficticia: contacto familiar ${lastNames[(i+1)%15]}`],'identificacion'));
      seededTenantIds = tenants;
      const clients: number[] = [];
      for (let i=0;i<12;i++) clients.push(await upsert('clientes',['identificacion','nombres','apellidos','telefono','correo','ciudad','observaciones'],[`DEMO-C-${String(i+1).padStart(4,'0')}`,firstNames[(i+2)%15],lastNames[(i+4)%15],`099600${String(i+1).padStart(4,'0')}`,`cliente${i+1}@example.com`,cities[i%5],'Busca un inmueble con buena iluminación y acceso a servicios.'],'identificacion'));
      const properties: number[] = [];
      const titles = ['Casa Jardines del Sol','Departamento Vista Verde','Villa Los Olivos','Local Paseo Central','Oficina Torre del Río','Casa Bosques de Machala','Suite Altos del Parque','Villa Puertas del Cielo','Local Las Palmeras','Oficina Centro Ejecutivo','Casa Mirador del Valle','Departamento El Vergel','Villa Jardines de Loja','Local Plaza Mayor','Oficina Los Cedros','Casa Santa Clara','Departamento Río Amarillo','Villa Brisas del Sur','Local Avenida del Comercio','Oficina Horizonte','Casa Portal del Bosque','Departamento La Alameda','Villa Cumbres del Este','Local Parque Central','Oficina Centro Empresarial'];
      const types = ['CASA','DEPARTAMENTO','VILLA','LOCAL_COMERCIAL','OFICINA'];
      for (let i=0;i<25;i++) {
        const residential = i%5<3;
        const modality = i>=20 ? ['VENTA','AMBAS','ALQUILER','VENTA','AMBAS'][i%5] : 'ALQUILER';
        const id = await upsert('inmuebles',['referencia','titulo','tipo','superficie','direccion','ciudad','canton','zona','descripcion','modalidad','precio_venta','precio_alquiler','propietario_id','oficina_id','oficina_llaves_id','habitaciones','banos','cocinas','parcela','urbanizacion','equipamiento','numero_accesos','acondicionamiento'],[
          `INM-${String(i+1).padStart(4,'0')}`, titles[i],types[i%5],85+i*7,`Av. ${['Las Palmeras','25 de Junio','El Oro','Loja','Los Cedros'][i%5]} ${150+i*12}`,cities[i%5],cities[i%5],['Norte','Centro','Sur','Este','Oeste'][Math.floor(i/5)],
          'Espacios luminosos, distribución funcional y una ubicación privilegiada cerca de comercios, parques y servicios. Propiedad de demostración con datos completamente ficticios.',modality,modality!=='ALQUILER'?95000+i*7500:null,modality!=='VENTA'?350+i*25:null,owners[i%10],offices[i%5],offices[(i+1)%5],residential?2+i%3:0,residential?2:1,residential?1:0,i%5===2?240+i*10:null,residential?'Urbanización Los Jardines':null,'Agua potable, electricidad, internet y estacionamiento',1+i%2,residential?'Área social y ventilación natural':'Aire acondicionado, red de datos y acceso independiente'
        ],'referencia');
        properties.push(id);
        const imageCount = Number((await manager.query('SELECT count(*) AS n FROM inmueble_imagenes WHERE inmueble_id=$1',[id]))[0].n);
        if(!imageCount) for(let j=0;j<3;j++) await manager.query('INSERT INTO inmueble_imagenes(inmueble_id,url,nombre,mime,principal,orden) VALUES($1,$2,$3,$4,$5,$6)',[id,`https://images.unsplash.com/${photos[(i+j)%photos.length]}?auto=format&fit=crop&w=1200&q=85`,`${titles[i]} - vista ${j+1}`,'image/jpeg',j===0,j]);
      }
      // Preserve user changes on subsequent runs: only new natural demo keys are inserted.
      const contracts: number[] = [];
      for(let i=0;i<20;i++) {
        const state = i<10?'ACTIVO':i<15?'FINALIZADO':i<18?'PENDIENTE':'CANCELADO';
        const start = i<10?month(-5):i<15?month(-12):i<18?month(1):month(-4);
        const end = i<2?datePlus(15+i*10):i<10?month(7,28):i<15?month(-5,28):i<18?month(13,28):month(8,28);
        const canon = 350+i*25;
        const id = await upsert('contratos',['codigo','inmueble_id','propietario_id','arrendatario_id','oficina_id','fecha_inicio','fecha_fin','canon_mensual','garantia','dia_vencimiento','condiciones','observaciones','estado'],[`CT-DEM-${String(i+1).padStart(4,'0')}`,properties[i],owners[i%10],tenants[i%15],offices[i%5],start,end,canon,canon*2,5,'Uso conforme al tipo del inmueble. Servicios básicos a cargo del arrendatario.','Contrato ficticio para evaluación universitaria.',state],'codigo');
        contracts.push(id);
        for(let j=0;j<6;j++) {
          const period = i<10?month(-4+j):i<15?month(-12+j):i<18?month(1+j):month(-4+j);
          const due = `${period.slice(0,8)}05`;
          const inserted = await manager.query('INSERT INTO obligaciones_mensuales(contrato_id,periodo,fecha_vencimiento,valor_mensual,observaciones) VALUES($1,$2,$3,$4,$5) ON CONFLICT(contrato_id,periodo) DO NOTHING RETURNING id',[id,period,due,canon,'Canon pactado; independiente del precio publicado.']);
          if (!inserted.length) continue;
          const obligation=inserted[0].id;
          if(i<15 && j<4 || i>=10 && i<15) await manager.query('INSERT INTO pagos(obligacion_id,fecha_pago,valor,metodo,comprobante,observaciones) VALUES($1,$2,$3,$4,$5,$6)',[obligation,`${period.slice(0,8)}04`,canon,j%2?'EFECTIVO':'TRANSFERENCIA',`DEMO-REC-${i+1}-${j+1}`,'Pago completo de demostración.']);
          else if(i<10 && j===4) {
            for(let a=0;a<2;a++) await manager.query('INSERT INTO pagos(obligacion_id,fecha_pago,valor,metodo,comprobante,observaciones) VALUES($1,$2,$3,$4,$5,$6)',[obligation,today(),canon*.25,'TRANSFERENCIA',`DEMO-AB-${i+1}-${a+1}`,'Abono parcial: saldo pendiente del 50%.']);
          }
        }
        const movementCount=Number((await manager.query('SELECT count(*) AS n FROM movimientos_garantia WHERE contrato_id=$1',[id]))[0].n);
        if(i<15 && !movementCount) {
          await manager.query('INSERT INTO movimientos_garantia(contrato_id,fecha,tipo,valor,motivo) VALUES($1,$2,$3,$4,$5)',[id,start,'RECEPCION',canon*2,'Recepción de la garantía al inicio del contrato.']);
          if(i>=10) {
            await manager.query('INSERT INTO movimientos_garantia(contrato_id,fecha,tipo,valor,motivo) VALUES($1,$2,$3,$4,$5)',[id,end,'DESCUENTO',canon*.2,'Reparación justificada de pintura con acta de entrega ficticia.']);
            await manager.query('INSERT INTO movimientos_garantia(contrato_id,fecha,tipo,valor,motivo) VALUES($1,$2,$3,$4,$5)',[id,end,'DEVOLUCION',i%2===0?canon*1.8:canon,'Devolución documentada al cierre del contrato.']);
          }
        }
      }
      // No artificial maintenance change is reapplied during reruns.
      await manager.query("UPDATE inmuebles SET estado='MANTENIMIENTO' WHERE referencia='INM-0024' AND estado='DISPONIBLE' AND NOT EXISTS(SELECT 1 FROM contratos WHERE inmueble_id=inmuebles.id)");
      for(let i=0;i<20;i++) {
        const date=datePlus(i-10), hour=`${String(9+i%8).padStart(2,'0')}:00`;
        const observation=`DEMO-VIS-${String(i+1).padStart(3,'0')}: confirmar disponibilidad por teléfono.`;
        if (!(await manager.query('SELECT id FROM visitas WHERE observaciones=$1',[observation])).length) await manager.query('INSERT INTO visitas(inmueble_id,cliente_id,fecha,hora,estado,observaciones) VALUES($1,$2,$3,$4,$5,$6)',[properties[i%25],clients[i%12],date,hour,i<9?'REALIZADA':i===9?'CANCELADA':'PROGRAMADA',observation]);
      }
      for(let i=0;i<accounts.length;i++) {
        const a=accounts[i];
        await upsert('usuarios',['nombre','email','password_hash','rol','arrendatario_id'],[a.nombre,a.email,hashes[i],a.rol,a.tenant===null?null:tenants[a.tenant]],'email');
      }
    });
    writeFileSync(credentialsPath, JSON.stringify({ users: accounts.map(a => ({ email: a.email, password: credentials[a.email], rol: a.rol, arrendatario_id: a.tenant === null ? null : seededTenantIds[a.tenant] })) }, null, 2), { mode: 0o600 });
    const tables=['oficinas','propietarios','inmuebles','inmueble_imagenes','clientes','visitas','arrendatarios','contratos','obligaciones_mensuales','pagos','movimientos_garantia','usuarios'];
    const counts: Record<string,number>={};
    for(const table of tables) counts[table]=Number((await AppDataSource.query(`SELECT count(*) AS total FROM ${table}`))[0].total);
    console.log(JSON.stringify({ seed:'completado',counts,credenciales:'Archivo local backend/.demo-credentials.json (ignorado por Git)' },null,2));
  } finally { await AppDataSource.destroy(); }
}
seed().catch(error=>{ console.error('Falló la carga inicial:',error.message); process.exitCode=1; });
