-- M13 runtime authority for V575 (not_supplied_notices). Same scope policy as R002; FORCE RLS; added only: SELECT and INSERT, never UPDATE or DELETE.
BEGIN;
ALTER TABLE medicuria_pharmacy.not_supplied_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_pharmacy.not_supplied_notices FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_pharmacy.not_supplied_notices FROM PUBLIC;
DROP POLICY IF EXISTS not_supplied_notices_scope ON medicuria_pharmacy.not_supplied_notices;
CREATE POLICY not_supplied_notices_scope ON medicuria_pharmacy.not_supplied_notices TO medicuria_pharmacy_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT, INSERT ON medicuria_pharmacy.not_supplied_notices TO medicuria_pharmacy_runtime;
COMMIT;
