-- M13 runtime authority for department_supplies (V1588). Same scope policy as R002; FORCE RLS; rows are added, never deleted.
-- What the department said is never updated: only the steps of the settlement.
BEGIN;
ALTER TABLE medicuria_pharmacy.department_supplies ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_pharmacy.department_supplies FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_pharmacy.department_supplies FROM PUBLIC;
DROP POLICY IF EXISTS department_supplies_scope ON medicuria_pharmacy.department_supplies;
CREATE POLICY department_supplies_scope ON medicuria_pharmacy.department_supplies TO medicuria_pharmacy_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT, INSERT ON medicuria_pharmacy.department_supplies TO medicuria_pharmacy_runtime;
GRANT UPDATE(state,wait_reason,proposal,note,proposed_by,proposed_at,settled_by,settled_at,settled_quantity,row_version) ON medicuria_pharmacy.department_supplies TO medicuria_pharmacy_runtime;
COMMIT;
