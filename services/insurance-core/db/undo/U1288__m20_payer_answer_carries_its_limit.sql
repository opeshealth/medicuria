-- Undo of V1288: every part of a record is frozen again. Limits already written with an answer stay.
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_insurance.register_case_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.version<>OLD.version+1 OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.screen,NEW.fields,NEW.patient_ref,NEW.payer_id,NEW.amount_minor,
    NEW.currency,NEW.created_by,NEW.command_id,NEW.created_at,NEW.source_case) IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.screen,OLD.fields,
    OLD.patient_ref,OLD.payer_id,OLD.amount_minor,OLD.currency,OLD.created_by,OLD.command_id,OLD.created_at,OLD.source_case)
  OR NOT EXISTS(SELECT 1 FROM medicuria_insurance.register_transitions t WHERE t.screen=OLD.screen AND t.from_status=OLD.status AND t.to_status=NEW.status)
 THEN RAISE EXCEPTION 'm20_invalid_register_transition' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
COMMIT;
