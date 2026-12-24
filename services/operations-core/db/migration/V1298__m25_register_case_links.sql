-- MEDICURIA V1298 (M25, additive): a drawn transport record remembers the record it follows, so a hand-off reaches the next page.
--   assign.source_case = the transport request it answers; trips.source_case = the assignment that was dispatched;
--   exceptions.source_case = the assignment or trip whose vehicle was reported faulty.
-- The link is written once, by the service, in the same transaction as the record; it is frozen like the rest of the record. One trip per
-- dispatched assignment. The table keeps its row-level security, grants and write fence: a column adds none of its own.
BEGIN;
ALTER TABLE medicuria_operations.transport_register_cases ADD COLUMN source_case uuid;
ALTER TABLE medicuria_operations.transport_register_cases ADD CONSTRAINT m25_register_case_source
 FOREIGN KEY(cell_id,facility_id,source_case) REFERENCES medicuria_operations.transport_register_cases(cell_id,facility_id,id);
CREATE INDEX m25_register_cases_source ON medicuria_operations.transport_register_cases(cell_id,facility_id,source_case) WHERE source_case IS NOT NULL;
CREATE UNIQUE INDEX m25_register_one_trip_per_assignment ON medicuria_operations.transport_register_cases(cell_id,facility_id,source_case)
 WHERE screen='trips' AND source_case IS NOT NULL;
-- Same guard as V920, with the link added to what may never change.
CREATE OR REPLACE FUNCTION medicuria_operations.transport_register_case_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.version<>OLD.version+1 OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.screen,NEW.fields,NEW.patient_ref,NEW.payer_id,NEW.amount_minor,
    NEW.currency,NEW.created_by,NEW.command_id,NEW.created_at,NEW.source_case) IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.screen,OLD.fields,
    OLD.patient_ref,OLD.payer_id,OLD.amount_minor,OLD.currency,OLD.created_by,OLD.command_id,OLD.created_at,OLD.source_case)
  OR NOT EXISTS(SELECT 1 FROM medicuria_operations.transport_register_transitions t WHERE t.screen=OLD.screen AND t.from_status=OLD.status AND t.to_status=NEW.status)
 THEN RAISE EXCEPTION 'm25_invalid_register_transition' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
COMMIT;
