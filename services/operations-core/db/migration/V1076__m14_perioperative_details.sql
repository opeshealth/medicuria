-- MEDICURIA V1076 (M14): drawn perioperative records of 13-theatre.html, add-only (a correction is a new row naming the one it corrects).
--  * m14_preop_assessments: Anaesthesia assessment card (ASA, Airway, Last food, Planned anaesthesia, Blood reserved, Results seen).
--  * m14_operative_notes: Operation record (Procedure done, Findings, Blood loss (mL), Orders after the operation, Counted at closing).
--  * m14_medication_entries: Anaesthesia record "Medicine or fluid given" (Medicine or fluid, Dose and route, Given by, time).
-- Audit and outbox through m14_audit_events / m14_outbox in the same transaction (M14PeriopService). FORCE RLS, runtime role SELECT, INSERT.
BEGIN;
CREATE TABLE medicuria_operations.m14_preop_assessments(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, assessment_id uuid NOT NULL, case_id uuid NOT NULL,
 asa_class smallint NOT NULL CHECK(asa_class BETWEEN 1 AND 6), emergency_suffix boolean NOT NULL DEFAULT false,
 airway varchar(300) NOT NULL CHECK(length(btrim(airway))>=1),
 last_food_at timestamptz,
 planned_anaesthesia varchar(20) NOT NULL CHECK(planned_anaesthesia IN('GENERAL','SPINAL','EPIDURAL','REGIONAL_BLOCK','LOCAL','SEDATION')),
 blood_reserved boolean NOT NULL, results_seen boolean NOT NULL,
 corrects_assessment_id uuid,
 recorded_by uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,assessment_id),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id),
 FOREIGN KEY(cell_id,facility_id,corrects_assessment_id) REFERENCES medicuria_operations.m14_preop_assessments(cell_id,facility_id,assessment_id),
 CONSTRAINT m14_preop_food_not_future CHECK(last_food_at IS NULL OR last_food_at<=recorded_at+interval '5 minutes')
);
CREATE INDEX m14_preop_assessments_case ON medicuria_operations.m14_preop_assessments(cell_id,facility_id,case_id,recorded_at);

CREATE TABLE medicuria_operations.m14_operative_notes(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, note_id uuid NOT NULL, case_id uuid NOT NULL,
 procedure_done varchar(500) NOT NULL CHECK(length(btrim(procedure_done))>=3),
 findings varchar(4000) NOT NULL CHECK(length(btrim(findings))>=3),
 blood_loss_ml integer NOT NULL CHECK(blood_loss_ml BETWEEN 0 AND 20000),
 post_op_orders varchar(4000) NOT NULL CHECK(length(btrim(post_op_orders))>=3),
 counted_at_closing boolean NOT NULL,
 corrects_note_id uuid, correction_reason varchar(500),
 recorded_by uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,note_id),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id),
 FOREIGN KEY(cell_id,facility_id,corrects_note_id) REFERENCES medicuria_operations.m14_operative_notes(cell_id,facility_id,note_id),
 CONSTRAINT m14_opnote_correction CHECK((corrects_note_id IS NULL)=(correction_reason IS NULL) AND (correction_reason IS NULL OR length(btrim(correction_reason))>=8))
);
CREATE INDEX m14_operative_notes_case ON medicuria_operations.m14_operative_notes(cell_id,facility_id,case_id,recorded_at);

CREATE TABLE medicuria_operations.m14_medication_entries(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, entry_id uuid NOT NULL, case_id uuid NOT NULL,
 kind varchar(8) NOT NULL CHECK(kind IN('MEDICINE','FLUID')),
 name varchar(200) NOT NULL CHECK(length(btrim(name))>=2),
 dose varchar(60) NOT NULL CHECK(length(btrim(dose))>=1),
 route varchar(12) NOT NULL CHECK(route IN('IV','IM','SC','PO','INHALED','EPIDURAL','SPINAL','INFILTRATION','OTHER')),
 given_at timestamptz NOT NULL, given_by uuid NOT NULL,
 corrects_entry_id uuid, correction_reason varchar(500),
 recorded_by uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,entry_id),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id),
 FOREIGN KEY(cell_id,facility_id,corrects_entry_id) REFERENCES medicuria_operations.m14_medication_entries(cell_id,facility_id,entry_id),
 CONSTRAINT m14_med_not_future CHECK(given_at<=recorded_at+interval '5 minutes'),
 CONSTRAINT m14_med_correction CHECK((corrects_entry_id IS NULL)=(correction_reason IS NULL) AND (correction_reason IS NULL OR length(btrim(correction_reason))>=8))
);
CREATE INDEX m14_medication_entries_case ON medicuria_operations.m14_medication_entries(cell_id,facility_id,case_id,given_at);

-- Case state rules (Java checks first): assessment before the operation ends; operative note and medicines once it has started.
CREATE FUNCTION medicuria_operations.m14_periop_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE st varchar;
BEGIN
 SELECT state INTO st FROM medicuria_operations.m14_cases WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id;
 IF TG_TABLE_NAME='m14_preop_assessments' AND st NOT IN('PROPOSED','BOOKED','PRE_OP_VERIFIED','IN_PROCEDURE') THEN RAISE EXCEPTION 'm14_periop_wrong_case_state'; END IF;
 IF TG_TABLE_NAME='m14_operative_notes' AND st NOT IN('IN_PROCEDURE','RECOVERY','COMPLETED') THEN RAISE EXCEPTION 'm14_periop_wrong_case_state'; END IF;
 IF TG_TABLE_NAME='m14_medication_entries' AND st NOT IN('PRE_OP_VERIFIED','IN_PROCEDURE','RECOVERY') THEN RAISE EXCEPTION 'm14_periop_wrong_case_state'; END IF;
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
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['m14_preop_assessments','m14_operative_notes','m14_medication_entries'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON medicuria_operations.%I FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_periop_guard()',t||'_guard',t);
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON medicuria_operations.%I FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation()',t||'_append_only',t);
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON medicuria_operations.%I FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation()',t||'_no_truncate',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format('CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',t);
  EXECUTE format('GRANT SELECT,INSERT ON medicuria_operations.%I TO medicuria_operations_runtime',t);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION medicuria_operations.m14_periop_guard() FROM PUBLIC;
SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
