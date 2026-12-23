-- The department of each member of staff and the heads of department, so that a head sees the log of their own department (audit-core V009).
-- References, codes and dates only: no name, contact, pay or reason can be read.
BEGIN;
SET LOCAL lock_timeout='10s';
GRANT SELECT(id,cell_id,facility_id,code) ON medicuria_hr.departments TO medicuria_audit_relay_reader;
GRANT SELECT(id,cell_id,facility_id,user_ref,department_id,status) ON medicuria_hr.staff TO medicuria_audit_relay_reader;
GRANT SELECT(id,cell_id,facility_id,staff_id,kind,to_department_id,status,applied_at) ON medicuria_hr.staff_changes TO medicuria_audit_relay_reader;
GRANT SELECT(id,cell_id,facility_id,department_id,head_staff_id,status,applied_at) ON medicuria_hr.department_head_changes TO medicuria_audit_relay_reader;
DO $p$ DECLARE rel text; BEGIN
 FOREACH rel IN ARRAY ARRAY['departments','staff','staff_changes','department_head_changes'] LOOP
  EXECUTE format('DROP POLICY IF EXISTS m34_relay_read ON medicuria_hr.%I',rel);
  EXECUTE format('CREATE POLICY m34_relay_read ON medicuria_hr.%I FOR SELECT TO medicuria_audit_relay_reader USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid '||
   'AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $p$;
COMMIT;
