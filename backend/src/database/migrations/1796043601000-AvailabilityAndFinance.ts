import { MigrationInterface, QueryRunner } from 'typeorm';

export class AvailabilityAndFinance1796043601000 implements MigrationInterface {
  name = 'AvailabilityAndFinance1796043601000';
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION actualizar_disponibilidad() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE property_id integer; old_property_id integer; new_property_id integer;
      BEGIN
        IF TG_OP='INSERT' THEN
          IF NEW.estado<>'ACTIVO' THEN RETURN NEW; END IF;
          new_property_id := NEW.inmueble_id;
        ELSIF TG_OP='DELETE' THEN
          IF OLD.estado<>'ACTIVO' THEN RETURN OLD; END IF;
          old_property_id := OLD.inmueble_id;
        ELSE
          IF OLD.estado<>'ACTIVO' AND NEW.estado<>'ACTIVO' THEN RETURN NEW; END IF;
          old_property_id := OLD.inmueble_id; new_property_id := NEW.inmueble_id;
        END IF;
        FOR property_id IN SELECT DISTINCT unnest(ARRAY[old_property_id,new_property_id]) LOOP
          IF property_id IS NULL THEN CONTINUE; END IF;
          IF EXISTS(SELECT 1 FROM contratos WHERE inmueble_id=property_id AND estado='ACTIVO') THEN
            UPDATE inmuebles SET estado='ALQUILADO',updated_at=now() WHERE id=property_id;
          ELSE
            UPDATE inmuebles SET estado='DISPONIBLE',updated_at=now() WHERE id=property_id AND estado='ALQUILADO';
          END IF;
        END LOOP;
        RETURN COALESCE(NEW,OLD);
      END $$;
      CREATE OR REPLACE FUNCTION validar_garantia_saldo() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE pactado numeric(12,2); recibido numeric(12,2); saldo numeric(12,2);
      BEGIN
        SELECT garantia INTO pactado FROM contratos WHERE id=NEW.contrato_id FOR UPDATE;
        SELECT COALESCE(sum(CASE WHEN tipo='RECEPCION' THEN valor ELSE 0 END),0),
               COALESCE(sum(CASE WHEN tipo='RECEPCION' THEN valor ELSE -valor END),0)
          INTO recibido,saldo FROM movimientos_garantia WHERE contrato_id=NEW.contrato_id AND id<>COALESCE(NEW.id,-1);
        IF NEW.tipo='RECEPCION' AND recibido+NEW.valor>pactado THEN RAISE EXCEPTION 'La recepción supera la garantía pactada' USING ERRCODE='23514'; END IF;
        IF NEW.tipo='RECEPCION' AND saldo+NEW.valor<0 THEN RAISE EXCEPTION 'La recepción es insuficiente para los movimientos existentes' USING ERRCODE='23514'; END IF;
        IF NEW.tipo<>'RECEPCION' AND NEW.valor>saldo THEN RAISE EXCEPTION 'El movimiento supera la garantía disponible' USING ERRCODE='23514'; END IF;
        RETURN NEW;
      END $$;
    `);
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    // Keep the safer behavior when reverting this data-preserving fix.
    await queryRunner.query('SELECT 1');
  }
}
