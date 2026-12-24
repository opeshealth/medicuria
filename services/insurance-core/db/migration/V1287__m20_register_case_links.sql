-- MEDICURIA M20 V1287 (additive): a drawn insurance record remembers the record it follows. tracking.source_case = the authorisation request
-- it follows, so the payer's approved limit is read from the tracking record and never from the hospital's own estimate. Written once with the
-- record and frozen like the rest of it. The table keeps its row-level security, grants and write fence.
BEGIN;
ALTER TABLE medicuria_insurance.register_cases ADD COLUMN source_case uuid;
ALTER TABLE medicuria_insurance.register_cases ADD CONSTRAINT m20_register_case_source
 FOREIGN KEY(cell_id,facility_id,source_case) REFERENCES medicuria_insurance.register_cases(cell_id,facility_id,id);
CREATE INDEX m20_register_cases_source ON medicuria_insurance.register_cases(cell_id,facility_id,source_case) WHERE source_case IS NOT NULL;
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
