-- Undo of V1320, by a person, after the insurance service of the earlier release runs again. It stops while a refused answer exists: an answer of an
-- insurer is never deleted, and the earlier schema has no place for a refused one.
BEGIN;
SET LOCAL lock_timeout='10s';
DO $c$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_insurance.adjudications WHERE status='REFUSED') THEN RAISE EXCEPTION 'U1320: refused answers exist and are kept';END IF;
END $c$;
CREATE OR REPLACE FUNCTION medicuria_insurance.adjudication_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF OLD.status<>'RECORDED' OR NEW.status<>'CONFIRMED' OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.claim_id,NEW.claim_version,
  NEW.outcome,NEW.approved_minor,NEW.denied_lines,NEW.remittance_ref,NEW.response_sha256,NEW.recorded_by,NEW.recorded_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.claim_id,OLD.claim_version,OLD.outcome,OLD.approved_minor,
  OLD.denied_lines,OLD.remittance_ref,OLD.response_sha256,OLD.recorded_by,OLD.recorded_at)
 THEN RAISE EXCEPTION 'm20_adjudication_is_immutable_once_recorded' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_insurance.adjudications DROP CONSTRAINT adjudications_refusal_is_whole;
ALTER TABLE medicuria_insurance.adjudications DROP CONSTRAINT adjudications_status_check;
ALTER TABLE medicuria_insurance.adjudications ADD CONSTRAINT adjudications_status_check CHECK(status IN('RECORDED','CONFIRMED'));
ALTER TABLE medicuria_insurance.adjudications DROP COLUMN refused_by,DROP COLUMN refused_at,DROP COLUMN refusal_reason;
COMMIT;
