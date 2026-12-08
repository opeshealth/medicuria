-- MEDICURIA V443 (M15, additive): the laboratory records a patient's blood grouping and a patient/unit crossmatch from the blood bank screen, and a
-- DIFFERENT person verifies it before it counts. Until now only an outside feed could write blood_patient_evidence, so reserve -> issue -> transfuse
-- could not complete. A recorded result does nothing by itself; verification writes the evidence row (approved_by = the verifier) in the same
-- transaction. The result row is the permanent record: its content is frozen, only the one decision and one later revocation can be added, and it can
-- never be deleted. Every value (group, crossmatch result, sample reference, validity end) is typed by staff; nothing is defaulted here.
-- Also: a reported transfusion reaction now carries a structured description (category, severity, signs, onset, whether the transfusion was stopped)
-- and a reaction review carries an imputability assessment. No clinical rule is added: the service only stores what staff record.
BEGIN;
CREATE TABLE medicuria_operations.blood_lab_results(
 result_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 kind varchar(12) NOT NULL CHECK(kind IN('GROUPING','CROSSMATCH')),
 patient_ref uuid NOT NULL,
 group_code varchar(40) CHECK(group_code IS NULL OR group_code ~ '^[A-Za-z0-9_.:/+-]{1,40}$'),
 unit_id uuid,
 result_code varchar(80) CHECK(result_code IS NULL OR result_code ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 sample_ref varchar(160) NOT NULL CHECK(sample_ref ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 valid_until timestamptz NOT NULL,
 recorded_by uuid NOT NULL,
 command_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 status varchar(10) NOT NULL DEFAULT 'RECORDED' CHECK(status IN('RECORDED','VERIFIED','REJECTED','REVOKED')),
 decided_by uuid,
 decided_at timestamptz,
 decision_note varchar(300),
 evidence_id uuid REFERENCES medicuria_operations.blood_patient_evidence(evidence_id),
 revoked_by uuid,
 revoked_at timestamptz,
 revoke_reason varchar(160) CHECK(revoke_reason IS NULL OR revoke_reason ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 row_version integer NOT NULL DEFAULT 1 CHECK(row_version>=1),
 FOREIGN KEY(cell_id,facility_id,unit_id) REFERENCES medicuria_operations.blood_units(cell_id,facility_id,unit_id),
 UNIQUE(cell_id,facility_id,recorded_by,command_id),
 CHECK((kind='GROUPING' AND group_code IS NOT NULL AND unit_id IS NULL AND result_code IS NULL)
    OR (kind='CROSSMATCH' AND group_code IS NULL AND unit_id IS NOT NULL AND result_code IS NOT NULL)),
 CHECK((status='RECORDED')=(decided_by IS NULL AND decided_at IS NULL)),
 CHECK((status IN('VERIFIED','REVOKED'))=(evidence_id IS NOT NULL)),
 CHECK((status='REVOKED')=(revoked_by IS NOT NULL AND revoked_at IS NOT NULL AND revoke_reason IS NOT NULL)),
 CONSTRAINT blood_lab_result_second_person CHECK(decided_by IS NULL OR decided_by<>recorded_by)
);
CREATE INDEX blood_lab_results_recent ON medicuria_operations.blood_lab_results(cell_id,facility_id,recorded_at DESC);
CREATE FUNCTION medicuria_operations.blood_lab_result_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF TG_OP IN('DELETE','TRUNCATE') THEN RAISE EXCEPTION 'blood lab results are permanent' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.row_version=OLD.row_version+1
    AND ROW(NEW.result_id,NEW.cell_id,NEW.facility_id,NEW.kind,NEW.patient_ref,NEW.group_code,NEW.unit_id,NEW.result_code,NEW.sample_ref,NEW.valid_until,NEW.recorded_by,NEW.command_id,NEW.recorded_at)
        IS NOT DISTINCT FROM
        ROW(OLD.result_id,OLD.cell_id,OLD.facility_id,OLD.kind,OLD.patient_ref,OLD.group_code,OLD.unit_id,OLD.result_code,OLD.sample_ref,OLD.valid_until,OLD.recorded_by,OLD.command_id,OLD.recorded_at)
    AND ((OLD.status='RECORDED' AND NEW.status IN('VERIFIED','REJECTED'))
      OR (OLD.status='VERIFIED' AND NEW.status='REVOKED' AND ROW(NEW.decided_by,NEW.decided_at,NEW.decision_note,NEW.evidence_id) IS NOT DISTINCT FROM ROW(OLD.decided_by,OLD.decided_at,OLD.decision_note,OLD.evidence_id))) THEN
  RETURN NEW;
 END IF;
 RAISE EXCEPTION 'blood lab result is frozen' USING ERRCODE='integrity_constraint_violation';
END $g$;
CREATE TRIGGER blood_lab_results_guard BEFORE UPDATE OR DELETE ON medicuria_operations.blood_lab_results FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_lab_result_guard();
CREATE TRIGGER blood_lab_results_no_truncate BEFORE TRUNCATE ON medicuria_operations.blood_lab_results FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.blood_lab_result_guard();
REVOKE ALL ON FUNCTION medicuria_operations.blood_lab_result_guard() FROM PUBLIC;
ALTER TABLE medicuria_operations.blood_lab_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.blood_lab_results FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.blood_lab_results FROM PUBLIC;
CREATE POLICY blood_cell_facility ON medicuria_operations.blood_lab_results FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.blood_lab_results TO medicuria_operations_runtime;
-- The runtime may now add a verified evidence row and withdraw one (revoked_at); nothing else. Rows stay scoped by the V090 RLS policy and the V091 fence.
GRANT INSERT ON medicuria_operations.blood_patient_evidence TO medicuria_operations_runtime;
GRANT UPDATE(revoked_at) ON medicuria_operations.blood_patient_evidence TO medicuria_operations_runtime;

-- Structured transfusion reaction (append-only table: columns are added, existing rows are untouched; NOT VALID checks apply to new rows only).
ALTER TABLE medicuria_operations.blood_transfusion_events
 ADD COLUMN reaction_category varchar(40) CHECK(reaction_category IS NULL OR reaction_category ~ '^[A-Z0-9_]{2,40}$'),
 ADD COLUMN reaction_severity varchar(20) CHECK(reaction_severity IS NULL OR reaction_severity ~ '^[A-Z0-9_]{2,20}$'),
 ADD COLUMN reaction_signs text[] CHECK(reaction_signs IS NULL OR cardinality(reaction_signs)<=24),
 ADD COLUMN reaction_onset_at timestamptz,
 ADD COLUMN transfusion_stopped boolean,
 ADD COLUMN imputability varchar(20) CHECK(imputability IS NULL OR imputability ~ '^[A-Z0-9_]{2,20}$'),
 ADD COLUMN event_note varchar(500),
 -- Volume transfused, recorded by the nurse when the transfusion is completed (audit AC-11). A technical bound only; no clinical rule is applied here.
 ADD COLUMN volume_ml integer CHECK(volume_ml IS NULL OR (volume_ml BETWEEN 1 AND 2000 AND kind='COMPLETE'));
ALTER TABLE medicuria_operations.blood_transfusion_events ADD CONSTRAINT blood_reaction_structured
 CHECK(kind<>'REACTION' OR (reaction_category IS NOT NULL AND reaction_severity IS NOT NULL AND reaction_onset_at IS NOT NULL AND transfusion_stopped IS NOT NULL)) NOT VALID;
ALTER TABLE medicuria_operations.blood_transfusion_events ADD CONSTRAINT blood_reaction_review_structured
 CHECK(kind<>'REACTION_REVIEW' OR imputability IS NOT NULL) NOT VALID;
DO $$ BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $$;
COMMIT;
