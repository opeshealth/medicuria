-- Undo of services/identity/db/staff_current_jobs_v1.sql. The sign-in service keeps working without it: tokens then name no jobs.
-- Without any_job_held clinical-core refuses a change of lab.validatorJobs (503): put the earlier clinical-core back first.
BEGIN;
DROP FUNCTION IF EXISTS medicuria_identity.any_job_held(uuid,uuid,text[]);
DROP FUNCTION IF EXISTS medicuria_identity.staff_current_jobs(uuid,uuid,uuid);
COMMIT;
