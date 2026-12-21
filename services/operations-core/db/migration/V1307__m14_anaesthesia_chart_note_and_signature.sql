-- MEDICURIA V1307 (M14, additive): the anaesthesia chart of drawing 13 has two more actions, "Add a note" and "Sign the chart".
-- Both are new rows in the existing append-only m14_anaesthesia_entries table (no edit, no delete; FORCE RLS, grants and the
-- append-only trigger of V083 still apply unchanged):
--  * NOTE: free text with its reason, field code 'NOTE'. It is not a monitoring reading, so it does not need a configured field.
--  * SIGNATURE: the anaesthetist signs the chart once, field code 'CHART'. A second signature on the same case is refused.
-- Readings and assessments keep every rule they had: their field must be an active configured monitoring field.
BEGIN;
ALTER TABLE medicuria_operations.m14_anaesthesia_entries DROP CONSTRAINT IF EXISTS m14_anaesthesia_entries_entry_kind_check;
ALTER TABLE medicuria_operations.m14_anaesthesia_entries ADD CONSTRAINT m14_anaesthesia_entries_entry_kind_check
 CHECK(entry_kind IN('ASSESSMENT','RECORD','NOTE','SIGNATURE'));
ALTER TABLE medicuria_operations.m14_anaesthesia_entries ADD CONSTRAINT m14_anaesthesia_entries_note_sign_field
 CHECK((entry_kind<>'NOTE' OR field_code='NOTE') AND (entry_kind<>'SIGNATURE' OR field_code='CHART'));

CREATE OR REPLACE FUNCTION medicuria_operations.m14_anaes_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE st varchar;
BEGIN
 SELECT state INTO st FROM medicuria_operations.m14_cases WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id;
 IF st NOT IN('BOOKED','PRE_OP_VERIFIED','IN_PROCEDURE','RECOVERY') THEN RAISE EXCEPTION 'm14_anaesthesia_wrong_case_state'; END IF;
 IF NEW.entry_kind='RECORD' AND st NOT IN('IN_PROCEDURE','RECOVERY') THEN RAISE EXCEPTION 'm14_anaesthesia_record_needs_procedure'; END IF;
 -- Readings and assessments: only a configured, active monitoring field (unchanged from V083, fail closed).
 IF NEW.entry_kind IN('ASSESSMENT','RECORD') AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_config_entries e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.kind='MONITORING_FIELD' AND e.code=NEW.field_code AND e.status='ACTIVE') THEN
  RAISE EXCEPTION 'm14_monitoring_field_not_configured'; END IF;
 -- The chart is signed once per case; a later signature is refused.
 IF NEW.entry_kind='SIGNATURE' AND EXISTS(SELECT 1 FROM medicuria_operations.m14_anaesthesia_entries o WHERE o.case_id=NEW.case_id AND o.cell_id=NEW.cell_id AND o.facility_id=NEW.facility_id AND o.entry_kind='SIGNATURE') THEN
  RAISE EXCEPTION 'm14_anaesthesia_chart_already_signed'; END IF;
 IF NEW.observed_at>clock_timestamp()+interval '2 minutes' THEN RAISE EXCEPTION 'm14_observed_in_future'; END IF;
 IF NEW.corrects_entry_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_anaesthesia_entries o WHERE o.entry_id=NEW.corrects_entry_id AND o.case_id=NEW.case_id AND o.cell_id=NEW.cell_id AND o.facility_id=NEW.facility_id) THEN
  RAISE EXCEPTION 'm14_correction_target_invalid'; END IF;
 RETURN NEW;
END $f$;
COMMIT;
