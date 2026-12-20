-- M13 runtime authority for V012 (admin requests). Same scope policy as R001; FORCE RLS; explicit grants only (no DELETE).
BEGIN;
ALTER TABLE medicuria_pharmacy.admin_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_pharmacy.admin_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_pharmacy.admin_requests FROM PUBLIC;
DROP POLICY IF EXISTS admin_requests_scope ON medicuria_pharmacy.admin_requests;
CREATE POLICY admin_requests_scope ON medicuria_pharmacy.admin_requests TO medicuria_pharmacy_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT, INSERT ON medicuria_pharmacy.admin_requests TO medicuria_pharmacy_runtime;
COMMIT;
