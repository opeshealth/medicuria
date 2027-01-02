-- MEDICURIA V1990 (operations-core) - a medicine given in theatre can still be corrected when the operation is over.
-- V1076 refused every line once the operation was completed, so a wrong dose or name noticed on the ward stayed in the record for good. A new
-- medicine is still refused then; only a line that names the line it corrects, with its reason, is accepted. Rows stay add-only.
-- The function is the one of V1076 with that single change. No stored row changes.
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_operations.m14_periop_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE st varchar;
BEGIN
 SELECT state INTO st FROM medicuria_operations.m14_cases WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id;
 IF TG_TABLE_NAME='m14_preop_assessments' AND st NOT IN('PROPOSED','BOOKED','PRE_OP_VERIFIED','IN_PROCEDURE') THEN RAISE EXCEPTION 'm14_periop_wrong_case_state'; END IF;
 IF TG_TABLE_NAME='m14_operative_notes' AND st NOT IN('IN_PROCEDURE','RECOVERY','COMPLETED') THEN RAISE EXCEPTION 'm14_periop_wrong_case_state'; END IF;
 IF TG_TABLE_NAME='m14_medication_entries' THEN
  IF st NOT IN('PRE_OP_VERIFIED','IN_PROCEDURE','RECOVERY') AND NOT (st='COMPLETED' AND NEW.corrects_entry_id IS NOT NULL) THEN RAISE EXCEPTION 'm14_periop_wrong_case_state'; END IF;
 END IF;
 -- A correction stays on the same case.
 IF TG_TABLE_NAME='m14_preop_assessments' THEN
  IF NEW.corrects_assessment_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_preop_assessments p
    WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id AND p.assessment_id=NEW.corrects_assessment_id AND p.case_id=NEW.case_id) THEN RAISE EXCEPTION 'm14_periop_correction_mismatch'; END IF;
 END IF;
 IF TG_TABLE_NAME='m14_operative_notes' THEN
  IF NEW.corrects_note_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_operative_notes p
    WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id AND p.note_id=NEW.corrects_note_id AND p.case_id=NEW.case_id) THEN RAISE EXCEPTION 'm14_periop_correction_mismatch'; END IF;
 END IF;
 IF TG_TABLE_NAME='m14_medication_entries' THEN
  IF NEW.corrects_entry_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_medication_entries p
    WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id AND p.entry_id=NEW.corrects_entry_id AND p.case_id=NEW.case_id) THEN RAISE EXCEPTION 'm14_periop_correction_mismatch'; END IF;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m14_periop_guard() FROM PUBLIC;
COMMIT;
