-- MEDICURIA V1644 (M11) - the hospital picks the jobs that may validate and release laboratory results (lab.validatorJobs).
-- 1. lab_settings_versions.validator_jobs: the codes of the picked jobs. NULL (the default, and every stored row) means nobody was picked: the rule is
--    exactly the one of before (the person's rights, lab.resultReleaseRoles, m08.manager.mayValidate).
-- 2. With a list, only a holder of a picked job validates: on lab_result_verifications (VERIFIED), lab_reports (first release and corrected report) and
--    lab_sendout_events (REVIEWED) the writer names the job the person used, and this database writes the list in force beside it and compares the two.
--    The list takes the place of lab.resultReleaseRoles. It never replaces the second person, the acceptance of an analyser value, the rule after a
--    failed control (V1643) or the LAB_RESULT_VERIFIER qualification: those triggers and constraints are unchanged.
--    Which jobs a person holds is known to the sign-in only (claim medicuria_jobs); this database cannot look it up, as with as_supervisor of V1178.
-- 3. Nobody gives themselves the validation: when the list changes, the row says which newly picked jobs the person who changes it holds and whether they could
--    validate before, and the constraint refuses a list that lets them in.
-- No new table and no new function that the service calls: the three tables and the settings have table-wide INSERT (R092, R093, R512, R620), so there is no
-- runtime-authority file for this migration. The service of before keeps working on it. Undo: db/undo/U1644.
BEGIN;
ALTER TABLE lab_settings_versions
 ADD COLUMN validator_jobs text[],
 ADD COLUMN validator_changer_jobs text[],
 ADD COLUMN validator_changer_could boolean;
ALTER TABLE lab_settings_versions ADD CONSTRAINT lab_settings_versions_validator_jobs CHECK (
 validator_jobs IS NULL OR (cardinality(validator_jobs) BETWEEN 1 AND 40 AND array_position(validator_jobs, NULL) IS NULL
  AND array_to_string(validator_jobs, ',') ~ '^[A-Z][A-Z0-9_]{2,47}(,[A-Z][A-Z0-9_]{2,47})*$'));
ALTER TABLE lab_settings_versions ADD CONSTRAINT lab_settings_versions_validator_self_grant CHECK (
 validator_changer_could IS NOT FALSE OR validator_jobs IS NULL OR NOT (validator_jobs && coalesce(validator_changer_jobs, '{}'::text[])));
COMMENT ON COLUMN lab_settings_versions.validator_jobs IS 'lab.validatorJobs: the jobs that may validate and release results; null = no job picked, the rights and result_release_roles decide';
COMMENT ON COLUMN lab_settings_versions.validator_changer_jobs IS 'The newly picked jobs that the person who changed the list holds; written only when the list changes';
COMMENT ON COLUMN lab_settings_versions.validator_changer_could IS 'Could the person who changed the list validate before the change; written only when the list changes';

CREATE FUNCTION lab_settings_validator_jobs_change() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $guard$
DECLARE before text[];
BEGIN
 SELECT validator_jobs INTO before FROM lab_settings_versions
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND version < NEW.version ORDER BY version DESC LIMIT 1;
 IF NEW.validator_jobs IS DISTINCT FROM before AND NEW.validator_changer_could IS NULL THEN
  RAISE EXCEPTION 'a change of the jobs that may validate says whether its author could validate before' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION lab_settings_validator_jobs_change() FROM PUBLIC;
CREATE TRIGGER lab_settings_validator_jobs_change BEFORE INSERT ON lab_settings_versions FOR EACH ROW EXECUTE FUNCTION lab_settings_validator_jobs_change();

-- validator_job: the picked job the person validated with. validator_jobs_in_force: the list at that moment, written by the database.
ALTER TABLE lab_result_verifications ADD COLUMN validator_job text, ADD COLUMN validator_jobs_in_force text[];
ALTER TABLE lab_reports ADD COLUMN validator_job text, ADD COLUMN validator_jobs_in_force text[];
ALTER TABLE lab_sendout_events ADD COLUMN validator_job text, ADD COLUMN validator_jobs_in_force text[];

CREATE FUNCTION lab_validator_jobs_stamp() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $stamp$
BEGIN
 NEW.validator_jobs_in_force := (SELECT validator_jobs FROM lab_settings_versions
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id ORDER BY version DESC LIMIT 1);
 IF NEW.validator_jobs_in_force IS NULL THEN NEW.validator_job := NULL; END IF;
 RETURN NEW;
END
$stamp$;
REVOKE ALL ON FUNCTION lab_validator_jobs_stamp() FROM PUBLIC;
-- Triggers run in the order of their names: "a_" stamps before the release rule reads the stamp.
CREATE TRIGGER a_lab_result_verifications_validator_jobs BEFORE INSERT ON lab_result_verifications FOR EACH ROW EXECUTE FUNCTION lab_validator_jobs_stamp();
CREATE TRIGGER a_lab_reports_validator_jobs BEFORE INSERT ON lab_reports FOR EACH ROW EXECUTE FUNCTION lab_validator_jobs_stamp();
CREATE TRIGGER a_lab_sendout_events_validator_jobs BEFORE INSERT ON lab_sendout_events FOR EACH ROW EXECUTE FUNCTION lab_validator_jobs_stamp();

-- The rule of V1178, with the picked jobs before it. Its three triggers (VERIFIED, every report, REVIEWED) stay as they are.
CREATE OR REPLACE FUNCTION lab_release_role_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE who text;
BEGIN
 IF NEW.validator_jobs_in_force IS NOT NULL THEN
  IF NEW.validator_job IS NULL OR NOT NEW.validator_job = ANY(NEW.validator_jobs_in_force) THEN
   RAISE EXCEPTION 'validator_job_required' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 IF NEW.as_supervisor THEN RETURN NEW; END IF;
 SELECT result_release_roles INTO who FROM lab_settings_versions
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id ORDER BY version DESC LIMIT 1;
 IF coalesce(who, 'SUPERVISOR_AND_TECHNICIANS') = 'SUPERVISOR_ONLY' THEN
  RAISE EXCEPTION 'supervisor_required' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;

-- The same, read from the stored row: a job that is not on the list cannot stand on a validation, whoever writes it.
ALTER TABLE lab_result_verifications ADD CONSTRAINT lab_result_verifications_validator_job CHECK (
 CASE WHEN validator_jobs_in_force IS NULL THEN validator_job IS NULL
  WHEN validator_job IS NULL THEN decision <> 'VERIFIED' ELSE validator_job = ANY(validator_jobs_in_force) END);
ALTER TABLE lab_reports ADD CONSTRAINT lab_reports_validator_job CHECK (
 CASE WHEN validator_jobs_in_force IS NULL THEN validator_job IS NULL
  WHEN validator_job IS NULL THEN false ELSE validator_job = ANY(validator_jobs_in_force) END);
ALTER TABLE lab_sendout_events ADD CONSTRAINT lab_sendout_events_validator_job CHECK (
 CASE WHEN validator_jobs_in_force IS NULL THEN validator_job IS NULL
  WHEN validator_job IS NULL THEN event_kind <> 'REVIEWED' ELSE validator_job = ANY(validator_jobs_in_force) END);
COMMENT ON COLUMN lab_result_verifications.validator_job IS 'The picked job the person decided with (lab.validatorJobs, V1644); null while no job is picked';
COMMENT ON COLUMN lab_reports.validator_job IS 'The picked job the person released with (lab.validatorJobs, V1644); null while no job is picked';
COMMENT ON COLUMN lab_sendout_events.validator_job IS 'The picked job the person attached the outside result with (lab.validatorJobs, V1644); null while no job is picked';
COMMIT;
