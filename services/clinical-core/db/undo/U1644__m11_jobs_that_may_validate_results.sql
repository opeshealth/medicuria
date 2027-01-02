-- MEDICURIA U1644 - takes V1644 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when the hospital ever picked a job: the job a result was validated with is part of the record of that result.
-- The migrator's list (medicuria_migrator.applied) still names V1644 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE lab_settings_versions, lab_result_verifications, lab_reports, lab_sendout_events IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM lab_settings_versions WHERE validator_jobs IS NOT NULL) THEN
  RAISE EXCEPTION 'the hospital uses the choice of V1644: keep V1644';
 END IF;
END $u$;
ALTER TABLE lab_result_verifications DROP CONSTRAINT lab_result_verifications_validator_job;
ALTER TABLE lab_reports DROP CONSTRAINT lab_reports_validator_job;
ALTER TABLE lab_sendout_events DROP CONSTRAINT lab_sendout_events_validator_job;
-- The rule of V1178 again.
CREATE OR REPLACE FUNCTION lab_release_role_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE who text;
BEGIN
 IF NEW.as_supervisor THEN RETURN NEW; END IF;
 SELECT result_release_roles INTO who FROM lab_settings_versions
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id ORDER BY version DESC LIMIT 1;
 IF coalesce(who, 'SUPERVISOR_AND_TECHNICIANS') = 'SUPERVISOR_ONLY' THEN
  RAISE EXCEPTION 'supervisor_required' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
DROP TRIGGER a_lab_result_verifications_validator_jobs ON lab_result_verifications;
DROP TRIGGER a_lab_reports_validator_jobs ON lab_reports;
DROP TRIGGER a_lab_sendout_events_validator_jobs ON lab_sendout_events;
DROP FUNCTION lab_validator_jobs_stamp();
DROP TRIGGER lab_settings_validator_jobs_change ON lab_settings_versions;
DROP FUNCTION lab_settings_validator_jobs_change();
ALTER TABLE lab_result_verifications DROP COLUMN validator_job, DROP COLUMN validator_jobs_in_force;
ALTER TABLE lab_reports DROP COLUMN validator_job, DROP COLUMN validator_jobs_in_force;
ALTER TABLE lab_sendout_events DROP COLUMN validator_job, DROP COLUMN validator_jobs_in_force;
ALTER TABLE lab_settings_versions DROP CONSTRAINT lab_settings_versions_validator_self_grant, DROP CONSTRAINT lab_settings_versions_validator_jobs;
ALTER TABLE lab_settings_versions DROP COLUMN validator_jobs, DROP COLUMN validator_changer_jobs, DROP COLUMN validator_changer_could;
COMMIT;
