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
-- It also reads which jobs the hospital picked for a decision (V1940, V1941), and no other setting: the identity database warns when a pick has no holder
-- left (picked_jobs_v1.sql). tests/picked_jobs.test.mjs compares this list with DecisionJobs.java.
GRANT SELECT(cell_id,facility_id,setting_key,value) ON medicuria_operations.facility_settings TO medicuria_operations_grant_sync;
DROP POLICY IF EXISTS picked_jobs_read ON medicuria_operations.facility_settings;
CREATE POLICY picked_jobs_read ON medicuria_operations.facility_settings FOR SELECT TO medicuria_operations_grant_sync
 USING(cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid
  AND setting_key IN('money_back_decision_jobs','discount_decision_jobs','credit_decision_jobs','transfer_check_jobs','price_and_setup_decision_jobs','shift_approval_jobs','purchase_decision_jobs',
   'stock_request_decision_jobs','maintenance_plan_decision_jobs','emergency_exception_decision_jobs','blood_policy_decision_jobs','document_approval_jobs','message_route_decision_jobs','transport_exception_decision_jobs'));
COMMIT;
