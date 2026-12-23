-- The department of a job assignment, for staff who have no Human Resources record yet, and the assignments made as head of department.
BEGIN;
SET LOCAL lock_timeout='10s';
GRANT SELECT(assignment_id,cell_id,facility_id,actor_id,department,department_head,starts_at,ends_at,ended_at,status) ON medicuria_identity.staff_assignments TO medicuria_audit_relay_reader;
DROP POLICY IF EXISTS m34_relay_read ON medicuria_identity.staff_assignments;
CREATE POLICY m34_relay_read ON medicuria_identity.staff_assignments FOR SELECT TO medicuria_audit_relay_reader
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
COMMIT;
