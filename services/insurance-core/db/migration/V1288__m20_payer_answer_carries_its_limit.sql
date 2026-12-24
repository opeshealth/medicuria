-- MEDICURIA M20 V1288 (additive): the payer's answer on Authorisation tracking may carry the approved limit. The record opened by "Send to
-- payer" has none, so its amount is written once, with the answer, and is frozen from then on like every other part of a record.
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_insurance.register_case_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE limit_given boolean:=OLD.screen='tracking' AND OLD.status='PROGRESS' AND NEW.status='DONE' AND OLD.amount_minor IS NULL AND NEW.amount_minor IS NOT NULL;
BEGIN
 IF NEW.version<>OLD.version+1 OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.screen,NEW.fields,NEW.patient_ref,NEW.payer_id,
    NEW.created_by,NEW.command_id,NEW.created_at,NEW.source_case) IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.screen,OLD.fields,
    OLD.patient_ref,OLD.payer_id,OLD.created_by,OLD.command_id,OLD.created_at,OLD.source_case)
  OR (NOT limit_given AND ROW(NEW.amount_minor,NEW.currency) IS DISTINCT FROM ROW(OLD.amount_minor,OLD.currency))
  OR NOT EXISTS(SELECT 1 FROM medicuria_insurance.register_transitions t WHERE t.screen=OLD.screen AND t.from_status=OLD.status AND t.to_status=NEW.status)
 THEN RAISE EXCEPTION 'm20_invalid_register_transition' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
COMMIT;
