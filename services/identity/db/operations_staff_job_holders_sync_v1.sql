-- MEDICURIA job holders feed, OPERATIONS side. Apply to the operations database as the schema owner AFTER operations-core V1323 and
-- operations_workforce_grants_sync_authority_v1.sql. Repeatable. The sync role may add and switch off job holders; it never deletes one and
-- never touches the demonstration rows (source_ref setup-account).
BEGIN;
DO $r$ BEGIN
 IF to_regclass('medicuria_operations.staff_job_holders') IS NULL THEN RAISE EXCEPTION 'apply operations-core V1323 first'; END IF;
END $r$;
GRANT SELECT,INSERT ON medicuria_operations.staff_job_holders TO medicuria_operations_grant_sync;
GRANT UPDATE(ends_at,active,synced_at) ON medicuria_operations.staff_job_holders TO medicuria_operations_grant_sync;
DROP POLICY IF EXISTS job_holder_sync ON medicuria_operations.staff_job_holders;
CREATE POLICY job_holder_sync ON medicuria_operations.staff_job_holders FOR ALL TO medicuria_operations_grant_sync
 USING(source_ref='job-assignment' AND cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK(source_ref='job-assignment' AND cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT EXECUTE ON FUNCTION medicuria_operations.apply_staff_job_holders(uuid,uuid,jsonb) TO medicuria_operations_grant_sync;
COMMIT;
