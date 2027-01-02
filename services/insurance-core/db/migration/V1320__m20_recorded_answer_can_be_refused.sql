-- MEDICURIA M20 V1320 (additive): a wrongly recorded insurer's answer can be refused (certification reading of 2 January 2027).
-- Until now a recorded answer could only be confirmed. An answer typed with the wrong amount therefore blocked its claim for good: it could not be
-- confirmed honestly, and no second answer could be recorded beside it. It is now refused with a reason, by the person who confirms answers or by the
-- person who recorded it. A refused answer is kept as it was written, changes nothing on the claim and counts for nothing; a new one is then recorded.
-- Confirming is unchanged: the second person, or the hospital's setting claim_payment_answer_second_person stamped on the row (V1301).
-- Apply before the insurance service of the same release; the earlier service keeps working (it never refuses an answer).
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_insurance.adjudications
 ADD COLUMN refused_by uuid,ADD COLUMN refused_at timestamptz,ADD COLUMN refusal_reason varchar(240);
ALTER TABLE medicuria_insurance.adjudications DROP CONSTRAINT adjudications_status_check;
ALTER TABLE medicuria_insurance.adjudications
 ADD CONSTRAINT adjudications_status_check CHECK(status IN('RECORDED','CONFIRMED','REFUSED')),
 ADD CONSTRAINT adjudications_refusal_is_whole CHECK(CASE WHEN status='REFUSED'
  THEN refused_by IS NOT NULL AND refused_at IS NOT NULL AND refusal_reason IS NOT NULL AND length(btrim(refusal_reason))>=1
  ELSE refused_by IS NULL AND refused_at IS NULL AND refusal_reason IS NULL END);
CREATE OR REPLACE FUNCTION medicuria_insurance.adjudication_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF OLD.status<>'RECORDED' OR NEW.status NOT IN('CONFIRMED','REFUSED') OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.claim_id,NEW.claim_version,
  NEW.outcome,NEW.approved_minor,NEW.denied_lines,NEW.remittance_ref,NEW.response_sha256,NEW.recorded_by,NEW.recorded_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.claim_id,OLD.claim_version,OLD.outcome,OLD.approved_minor,
  OLD.denied_lines,OLD.remittance_ref,OLD.response_sha256,OLD.recorded_by,OLD.recorded_at)
 THEN RAISE EXCEPTION 'm20_adjudication_is_immutable_once_recorded' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
COMMIT;
