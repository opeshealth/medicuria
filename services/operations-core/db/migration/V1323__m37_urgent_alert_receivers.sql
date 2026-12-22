-- MEDICURIA V1323 (M37, additive): hospital management receives every urgent clinical alert (owner decision, 22 December 2026:
-- "director and hospital administrator receives alerts").
--  * notification_settings.urgent_alert_jobs: the jobs whose holders receive a copy, director first. Install default: hospital director and IT
--    administrator (the hospital administrator's job). Changes are audited by the existing V194 trigger.
--  * staff_job_holders: who holds which job now, copied from the identity service's job assignments by the M33 grant sync. This service only
--    reads it. A row is switched off, never deleted.
-- The previous version keeps running: the new column has a default and nothing else reads the new table.
BEGIN;
ALTER TABLE medicuria_operations.notification_settings
 ADD COLUMN urgent_alert_jobs text[] NOT NULL DEFAULT ARRAY['JOB_HOSPITAL_DIRECTOR','JOB_IT_ADMINISTRATOR']
  CHECK(cardinality(urgent_alert_jobs) BETWEEN 1 AND 10 AND array_position(urgent_alert_jobs,NULL) IS NULL
   AND array_to_string(urgent_alert_jobs,',') ~ '^[A-Z][A-Z0-9_]{2,47}(,[A-Z][A-Z0-9_]{2,47})*$');

CREATE TABLE medicuria_operations.staff_job_holders(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, actor_id uuid NOT NULL,
 profile_code varchar(48) NOT NULL CHECK(profile_code ~ '^[A-Z][A-Z0-9_]{2,47}$'),
 -- 'job-assignment' = the sync; 'setup-account' = the one-click demonstration accounts, written only by the set-up script when asked.
 source_ref varchar(40) NOT NULL CHECK(source_ref IN('job-assignment','setup-account')),
 ends_at timestamptz NOT NULL,
 active boolean NOT NULL DEFAULT true,
 synced_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,actor_id,profile_code,source_ref)
);
CREATE INDEX staff_job_holders_job ON medicuria_operations.staff_job_holders(cell_id,facility_id,profile_code) WHERE active;
ALTER TABLE medicuria_operations.staff_job_holders ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.staff_job_holders FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.staff_job_holders FROM PUBLIC;
CREATE POLICY m37_job_holders_read ON medicuria_operations.staff_job_holders FOR SELECT TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT ON medicuria_operations.staff_job_holders TO medicuria_operations_runtime;

-- One facility's holders as the identity service knows them now: [{"actor_id","profile_code","ends_at"}]. Writes only what changed; a person who is
-- no longer in the list is switched off. Runs with the caller's rights: only the sync role gets them (operations_staff_job_holders_sync_v1.sql).
CREATE FUNCTION medicuria_operations.apply_staff_job_holders(p_cell uuid,p_fac uuid,p_rows jsonb) RETURNS integer LANGUAGE plpgsql AS $f$
DECLARE n integer; m integer;
BEGIN
 INSERT INTO medicuria_operations.staff_job_holders AS h(cell_id,facility_id,actor_id,profile_code,source_ref,ends_at)
  SELECT p_cell,p_fac,r.actor_id,r.profile_code,'job-assignment',max(r.ends_at)
   FROM jsonb_to_recordset(p_rows) AS r(actor_id uuid,profile_code text,ends_at timestamptz) GROUP BY r.actor_id,r.profile_code
 ON CONFLICT(cell_id,facility_id,actor_id,profile_code,source_ref) DO UPDATE SET ends_at=EXCLUDED.ends_at,active=true,synced_at=clock_timestamp()
  WHERE h.ends_at IS DISTINCT FROM EXCLUDED.ends_at OR NOT h.active;
 GET DIAGNOSTICS n=ROW_COUNT;
 UPDATE medicuria_operations.staff_job_holders h SET active=false,synced_at=clock_timestamp()
  WHERE h.cell_id=p_cell AND h.facility_id=p_fac AND h.source_ref='job-assignment' AND h.active
   AND NOT EXISTS(SELECT 1 FROM jsonb_to_recordset(p_rows) AS r(actor_id uuid,profile_code text) WHERE r.actor_id=h.actor_id AND r.profile_code=h.profile_code);
 GET DIAGNOSTICS m=ROW_COUNT;
 RETURN n+m;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.apply_staff_job_holders(uuid,uuid,jsonb) FROM PUBLIC;

-- M39 cell write fence on the new table (as V1278): without it a fleet process refuses to start.
DO $$ BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $$;
COMMIT;
