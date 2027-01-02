-- Undo of services/identity/db/picked_jobs_v1.sql. Put the earlier pharmacy-core back first: without any_pharmacy_job_held it refuses a pick of jobs (503).
-- Without audit_pick_held the audit service refuses a pick of jobs the same way (503); BY_RIGHT can still be saved.
-- The copy of the picks goes; the picks themselves stay with their services. Notices already written keep their kind and stay readable.
BEGIN;
DROP FUNCTION IF EXISTS medicuria_identity.picked_job_notices(uuid,date);
DROP FUNCTION IF EXISTS medicuria_identity.picks_left_without(uuid,uuid,uuid,text,text);
DROP FUNCTION IF EXISTS medicuria_identity.note_audit_pick(uuid,uuid,text[]);
DROP FUNCTION IF EXISTS medicuria_identity.audit_pick_held(uuid,uuid,text[]);
DROP FUNCTION IF EXISTS medicuria_identity.note_picked_jobs(uuid,uuid,text,jsonb);
DROP FUNCTION IF EXISTS medicuria_identity.any_pharmacy_job_held(uuid,uuid,text[]);
DROP FUNCTION IF EXISTS medicuria_identity.pick_held(uuid,uuid,text,text[],uuid);
DROP FUNCTION IF EXISTS medicuria_identity.pick_jobs_of(uuid,uuid,text,uuid);
DROP FUNCTION IF EXISTS medicuria_identity.picked_job_names();
DROP TABLE IF EXISTS medicuria_identity.picked_jobs;
COMMIT;
