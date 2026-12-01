import { EntitySchema, EntitySchemaColumnOptions } from 'typeorm';

const text = (nullable = false): EntitySchemaColumnOptions => ({ type: 'text', nullable });
const money = (nullable = false): EntitySchemaColumnOptions => ({ type: 'numeric', precision: 12, scale: 2, nullable });
const integer = (nullable = false): EntitySchemaColumnOptions => ({ type: 'integer', nullable });
const base: Record<string, EntitySchemaColumnOptions> = {
  id: { type: 'integer', primary: true, generated: 'increment' },
  created_at: { type: 'timestamptz', createDate: true },
  updated_at: { type: 'timestamptz', updateDate: true },
};
const person = { identificacion: { ...text(), unique: true }, nombres: text(), apellidos: text(), telefono: text(), correo: text(true), ciudad: text(), estado: { ...text(), default: 'ACTIVO' } };
const relation = (target: string, column: string, nullable = false) => ({ type: 'many-to-one' as const, target, joinColumn: { name: column }, nullable, onDelete: 'RESTRICT' as const });
const schema = (name: string, tableName: string, columns: Record<string, EntitySchemaColumnOptions>, relations: Record<string, any> = {}) => new EntitySchema({ name, tableName, columns: { ...base, ...columns }, relations });

export const Oficina = schema('Oficina', 'oficinas', { codigo: { ...text(), unique: true }, nombre: text(), direccion: text(), ciudad: text(), canton: text(), telefono: text(), correo: text(true), estado: { ...text(), default: 'ACTIVO' } });
export const Propietario = schema('Propietario', 'propietarios', { ...person, direccion: text() });
export const Inmueble = schema('Inmueble', 'inmuebles', {
  referencia: { ...text(), unique: true }, titulo: text(), tipo: text(), superficie: money(), direccion: text(), ciudad: text(), canton: text(), zona: text(), descripcion: text(), modalidad: text(), precio_venta: money(true), precio_alquiler: money(true), propietario_id: integer(), oficina_id: integer(), oficina_llaves_id: integer(), estado: { ...text(), default: 'DISPONIBLE' }, habitaciones: { ...integer(), default: 0 }, banos: { ...integer(), default: 0 }, cocinas: { ...integer(), default: 0 }, parcela: money(true), urbanizacion: text(true), equipamiento: text(true), numero_accesos: { ...integer(), default: 1 }, acondicionamiento: text(true),
}, { propietario: relation('Propietario', 'propietario_id'), oficina: relation('Oficina', 'oficina_id'), oficina_llaves: relation('Oficina', 'oficina_llaves_id') });
export const InmuebleImagen = schema('InmuebleImagen', 'inmueble_imagenes', { inmueble_id: integer(), url: text(), nombre: text(), mime: text(), principal: { type: 'boolean', default: false }, orden: { ...integer(), default: 0 } }, { inmueble: { ...relation('Inmueble', 'inmueble_id'), onDelete: 'CASCADE' } });
export const Cliente = schema('Cliente', 'clientes', { ...person, observaciones: text(true) });
export const Visita = schema('Visita', 'visitas', { inmueble_id: integer(), cliente_id: integer(), fecha: { type: 'date' }, hora: { type: 'time' }, estado: { ...text(), default: 'PROGRAMADA' }, observaciones: text(true) }, { inmueble: relation('Inmueble', 'inmueble_id'), cliente: relation('Cliente', 'cliente_id') });
export const Arrendatario = schema('Arrendatario', 'arrendatarios', { ...person, direccion: text(), ocupacion: text(), referencias: text(true) });
export const Contrato = schema('Contrato', 'contratos', { codigo: { ...text(), unique: true }, inmueble_id: integer(), propietario_id: integer(), arrendatario_id: integer(), oficina_id: integer(), fecha_inicio: { type: 'date' }, fecha_fin: { type: 'date' }, canon_mensual: money(), garantia: money(), dia_vencimiento: integer(), condiciones: text(true), observaciones: text(true), estado: { ...text(), default: 'PENDIENTE' }, contrato_origen_id: integer(true) }, { inmueble: relation('Inmueble', 'inmueble_id'), propietario: relation('Propietario', 'propietario_id'), arrendatario: relation('Arrendatario', 'arrendatario_id'), oficina: relation('Oficina', 'oficina_id'), contrato_origen: relation('Contrato', 'contrato_origen_id', true) });
export const ObligacionMensual = schema('ObligacionMensual', 'obligaciones_mensuales', { contrato_id: integer(), periodo: { type: 'date' }, fecha_vencimiento: { type: 'date' }, valor_mensual: money(), observaciones: text(true) }, { contrato: relation('Contrato', 'contrato_id') });
export const Pago = schema('Pago', 'pagos', { obligacion_id: integer(), fecha_pago: { type: 'date' }, valor: money(), metodo: text(), comprobante: text(true), observaciones: text(true) }, { obligacion: relation('ObligacionMensual', 'obligacion_id') });
export const MovimientoGarantia = schema('MovimientoGarantia', 'movimientos_garantia', { contrato_id: integer(), fecha: { type: 'date' }, tipo: text(), valor: money(), motivo: text() }, { contrato: relation('Contrato', 'contrato_id') });
export const Usuario = schema('Usuario', 'usuarios', { nombre: text(), email: { ...text(), unique: true }, password_hash: { ...text(), select: false }, rol: text(), arrendatario_id: { ...integer(true), unique: true }, activo: { type: 'boolean', default: true } }, { arrendatario: relation('Arrendatario', 'arrendatario_id', true) });
export const entities = [Oficina, Propietario, Inmueble, InmuebleImagen, Cliente, Visita, Arrendatario, Contrato, ObligacionMensual, Pago, MovimientoGarantia, Usuario];
