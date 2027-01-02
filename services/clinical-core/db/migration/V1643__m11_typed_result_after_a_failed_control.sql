-- MEDICURIA V1643 (M11) - a result typed by hand while the control of an analyser has failed is the hospital's choice.
-- Until now a person who chose "Manual" passed every control stop: the stop was only looked at when an analyser was named.
-- 1. lab_settings_versions.manual_entry_when_qc_failed (lab.manualEntryWhenQcFailed): ALLOWED (as before), REASON_AND_SECOND_PERSON (a written reason,
--    and another person validates whatever lab.ownResultValidationAllowed says), REFUSED. Default REASON_AND_SECOND_PERSON: it protects patients.
--    manual_entry_qc_free says the same as a yes or no (true = ALLOWED), so that going to ALLOWED is held by the two-person guard of V1590.
-- 2. lab_results.analyzer_code: the analyser a person named at the entry, kept from now on. Nothing linked a test to an analyser before, so the link is
--    what the laboratory itself did: an analyser "runs" a test when a result of that test was entered on it or a message of that test came from it.
--    An analyser with a failed control and no such history at all counts for every test, so a new installation is protected from its first day.
-- 3. lab_results.manual_qc_analyzer_code, manual_qc_setting, manual_qc_reason: written by the database at the entry (never what a writer sent, except the
--    reason), so the checks below read the rule that was in force then. REFUSED raises; REASON_AND_SECOND_PERSON needs the reason and a validator who is
--    not the person who entered the value.
-- No stored row changes its meaning: rows so far get no rule (null), hospitals so far get the default.
-- Apply R1643 straight after this file: it holds the right to call the two new functions, which the entry of every result needs. Undo: db/undo/U1643.
BEGIN;
ALTER TABLE lab_settings_versions
 ADD COLUMN manual_entry_when_qc_failed text NOT NULL DEFAULT 'REASON_AND_SECOND_PERSON'
  CHECK (manual_entry_when_qc_failed IN ('ALLOWED','REASON_AND_SECOND_PERSON','REFUSED')),
 ADD COLUMN manual_entry_qc_free boolean NOT NULL DEFAULT false;
ALTER TABLE lab_settings_versions ADD CONSTRAINT lab_settings_versions_manual_entry_qc_free
 CHECK (manual_entry_qc_free = (manual_entry_when_qc_failed = 'ALLOWED'));
COMMENT ON COLUMN lab_settings_versions.manual_entry_when_qc_failed IS 'lab.manualEntryWhenQcFailed: a result typed by hand for a test whose analyser has a failed control is ALLOWED, needs a REASON_AND_SECOND_PERSON, or is REFUSED';
COMMENT ON COLUMN lab_settings_versions.manual_entry_qc_free IS 'true = manual_entry_when_qc_failed is ALLOWED; the two-person guard of V1590 reads it';

CREATE FUNCTION lab_manual_entry_when_qc_failed(t uuid, f uuid) RETURNS text LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
 SELECT coalesce((SELECT s.manual_entry_when_qc_failed FROM lab_settings_versions s
  WHERE s.tenant_id = t AND s.facility_id = f ORDER BY s.version DESC LIMIT 1), 'REASON_AND_SECOND_PERSON')
$$;
REVOKE ALL ON FUNCTION lab_manual_entry_when_qc_failed(uuid,uuid) FROM PUBLIC;

ALTER TABLE lab_results
 ADD COLUMN analyzer_code text CHECK (analyzer_code IS NULL OR analyzer_code ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 ADD COLUMN manual_qc_analyzer_code text,
 ADD COLUMN manual_qc_setting text,
 ADD COLUMN manual_qc_reason text;
COMMENT ON COLUMN lab_results.analyzer_code IS 'The analyser named at the entry, null for a value typed by hand (V1643)';
COMMENT ON COLUMN lab_results.manual_qc_analyzer_code IS 'The analyser with a failed control that runs this test, when the value was typed by hand; written by the database';
COMMENT ON COLUMN lab_results.manual_qc_setting IS 'lab.manualEntryWhenQcFailed as it was at that entry (ALLOWED or REASON_AND_SECOND_PERSON), null when no control had failed; written by the database';
COMMENT ON COLUMN lab_results.manual_qc_reason IS 'Why the value was typed by hand although the control had failed; shown to the validator';
CREATE INDEX lab_results_analyzer_test_idx ON lab_results(tenant_id, facility_id, analyzer_code, test_code) WHERE analyzer_code IS NOT NULL;
CREATE INDEX lab_analyser_messages_analyzer_test_idx ON lab_analyser_messages(tenant_id, facility_id, analyzer_code, test_code) WHERE analyzer_code IS NOT NULL;

-- The analyser with a failed control that runs this test (the first by code), null when none. The service asks the same function before it writes.
CREATE FUNCTION lab_failed_control_analyzer(t uuid, f uuid, test text) RETURNS text LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
 SELECT a.analyzer_code FROM lab_analyzers a
  WHERE a.tenant_id = t AND a.facility_id = f AND a.qc_failed
   AND (EXISTS (SELECT 1 FROM lab_results r WHERE r.tenant_id = t AND r.facility_id = f AND r.analyzer_code = a.analyzer_code AND r.test_code = test)
     OR EXISTS (SELECT 1 FROM lab_analyser_messages m WHERE m.tenant_id = t AND m.facility_id = f AND m.analyzer_code = a.analyzer_code AND m.test_code = test)
     OR NOT (EXISTS (SELECT 1 FROM lab_results r WHERE r.tenant_id = t AND r.facility_id = f AND r.analyzer_code = a.analyzer_code)
          OR EXISTS (SELECT 1 FROM lab_analyser_messages m WHERE m.tenant_id = t AND m.facility_id = f AND m.analyzer_code = a.analyzer_code)))
  ORDER BY a.analyzer_code LIMIT 1
$$;
REVOKE ALL ON FUNCTION lab_failed_control_analyzer(uuid,uuid,text) FROM PUBLIC;

CREATE FUNCTION lab_results_manual_qc_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
DECLARE failed text; rule text;
BEGIN
 IF TG_OP = 'UPDATE' THEN
  IF ROW(NEW.analyzer_code, NEW.manual_qc_analyzer_code, NEW.manual_qc_setting, NEW.manual_qc_reason)
     IS DISTINCT FROM ROW(OLD.analyzer_code, OLD.manual_qc_analyzer_code, OLD.manual_qc_setting, OLD.manual_qc_reason) THEN
   RAISE EXCEPTION 'the analyser and the failed-control facts of a result never change' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 NEW.manual_qc_analyzer_code := NULL;
 NEW.manual_qc_setting := NULL;
 IF NEW.source = 'MANUAL_ENTRY' AND NEW.analyzer_code IS NULL THEN
  failed := lab_failed_control_analyzer(NEW.tenant_id, NEW.facility_id, NEW.test_code);
  IF failed IS NOT NULL THEN
   rule := lab_manual_entry_when_qc_failed(NEW.tenant_id, NEW.facility_id);
   IF rule = 'REFUSED' THEN RAISE EXCEPTION 'manual_entry_qc_refused' USING ERRCODE = '23514'; END IF;
   NEW.manual_qc_analyzer_code := failed;
   NEW.manual_qc_setting := rule;
  END IF;
 END IF;
 IF NEW.manual_qc_setting IS NULL THEN NEW.manual_qc_reason := NULL; END IF;
 RETURN NEW;
END
$stamp$;
REVOKE ALL ON FUNCTION lab_results_manual_qc_stamp() FROM PUBLIC;
CREATE TRIGGER lab_results_manual_qc_stamp BEFORE INSERT OR UPDATE ON lab_results FOR EACH ROW EXECUTE FUNCTION lab_results_manual_qc_stamp();

ALTER TABLE lab_results ADD CONSTRAINT lab_results_manual_qc_shape CHECK (
 (manual_qc_setting IS NULL) = (manual_qc_analyzer_code IS NULL)
 AND (manual_qc_setting IS NULL OR manual_qc_setting IN ('ALLOWED','REASON_AND_SECOND_PERSON'))
 AND (manual_qc_reason IS NULL OR (manual_qc_setting IS NOT NULL AND length(btrim(manual_qc_reason)) BETWEEN 3 AND 300)));
ALTER TABLE lab_results ADD CONSTRAINT lab_results_manual_qc_reason
 CHECK (manual_qc_setting IS DISTINCT FROM 'REASON_AND_SECOND_PERSON' OR manual_qc_reason IS NOT NULL);
-- The second person, read from the rule stamped on the row: lab.ownResultValidationAllowed does not lift it.
ALTER TABLE lab_results ADD CONSTRAINT lab_results_manual_qc_second_person
 CHECK (manual_qc_setting IS DISTINCT FROM 'REASON_AND_SECOND_PERSON' OR verified_by IS NULL OR verified_by <> entered_by);

-- The same refusal at the decision itself, in words a person understands.
CREATE FUNCTION lab_result_verifications_manual_qc() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE enterer uuid; rule text;
BEGIN
 SELECT entered_by, manual_qc_setting INTO enterer, rule FROM lab_results
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND result_id = NEW.result_id;
 IF rule = 'REASON_AND_SECOND_PERSON' AND enterer = NEW.verifier_id THEN
  RAISE EXCEPTION 'a result typed by hand after a failed control is validated by another person' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION lab_result_verifications_manual_qc() FROM PUBLIC;
CREATE TRIGGER lab_result_verifications_manual_qc BEFORE INSERT ON lab_result_verifications FOR EACH ROW WHEN (NEW.decision = 'VERIFIED')
 EXECUTE FUNCTION lab_result_verifications_manual_qc();

-- Going to ALLOWED takes a check away: two people (V1590). The list of V1590, line for line, with one line more; the guard trigger is already on the table.
CREATE TEMP TABLE flags_before_v1643 ON COMMIT DROP AS SELECT * FROM clinical_second_person_flags();
CREATE OR REPLACE FUNCTION clinical_second_person_flags() RETURNS TABLE (flag_key text, table_name text, column_name text, loose boolean, default_value boolean) LANGUAGE sql STABLE AS $p$
 VALUES ('orderFlow.triageSecondCheck'::text, 'clinical_order_flow_settings'::text, 'triage_priority_second_check'::text, false, false),
  ('observation.device_verification.second_person', 'observation_device_verification_approval_mode', 'second_person', false, false),
  ('m10.carePlan.secondPerson', 'nursing_care_plan_settings', 'second_person', false, false),
  ('m12.workflow.riskyScreeningSecondPerson', 'imaging_settings', 'risky_screening_second_person', false, false),
  ('maternity.newborn.confirm_single_person_allowed', 'maternity_newborn_settings', 'single_person_allowed', true, maternity_default_newborn_single_person()),
  ('m01.identityProof.registrarMayProve', 'patient_identity_proof_settings', 'registrar_may_prove', true, true),
  ('lab.analyserSecondPerson', 'lab_settings_versions', 'analyser_second_person', false, true),
  ('lab.outsideLabSecondPerson', 'lab_settings_versions', 'outside_lab_second_person', false, true),
  ('lab.paperRequestCallSecondPerson', 'lab_settings_versions', 'paper_call_second_person', false, false),
  ('lab.ownResultValidationAllowed', 'lab_settings_versions', 'own_result_validation_allowed', true, false),
  ('lab.managerMayApproveOwnProposal', 'lab_settings_versions', 'self_review_allowed', true, true),
  ('lab.retireSecondPerson', 'lab_settings_versions', 'retire_second_person', false, true),
  ('lab.samePersonMayReceive', 'lab_settings_versions', 'same_person_receipt_allowed', true, true),
  ('lab.qcStopOnFail', 'lab_settings_versions', 'qc_stop_on_fail', false, true),
  ('lab.emptyResultLinesAllowed', 'lab_settings_versions', 'empty_lines_allowed', true, true),
  ('lab.criticalPhoneAcknowledgement', 'lab_settings_versions', 'phone_acknowledgement', true, true),
  ('m08.manager.mayValidate', 'lab_settings_versions', 'manager_may_validate', true, true),
  ('lab.manualEntryWhenQcFailed', 'lab_settings_versions', 'manual_entry_qc_free', true, false)
$p$;
ALTER FUNCTION clinical_second_person_flags() SET search_path = public, pg_temp;
DO $same$
BEGIN
 IF EXISTS (SELECT * FROM flags_before_v1643 EXCEPT SELECT * FROM clinical_second_person_flags()) THEN
  RAISE EXCEPTION 'V1643 would drop or change a guarded choice';
 END IF;
END
$same$;
COMMIT;
