-- Takes emergency_access_settings_v1.sql back. The jobs and the hours stay as they were last set; only the installer changes them then.
BEGIN;
DROP FUNCTION IF EXISTS medicuria_identity.emergency_jobs_open_own(uuid,uuid,text),medicuria_identity.set_emergency_access(uuid,integer,text),medicuria_identity.emergency_access_in_force(uuid);
COMMIT;
