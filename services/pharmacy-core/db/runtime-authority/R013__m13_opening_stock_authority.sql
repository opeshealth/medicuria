-- M13 runtime authority for the two tables of V1583 (opening stock from Excel). Same scope policy as R002; FORCE RLS; rows are added, never deleted.
-- Only the decision of a file is updated; its lines are never changed.
BEGIN;
ALTER TABLE medicuria_pharmacy.opening_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_pharmacy.opening_imports FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_pharmacy.opening_imports FROM PUBLIC;
DROP POLICY IF EXISTS opening_imports_scope ON medicuria_pharmacy.opening_imports;
CREATE POLICY opening_imports_scope ON medicuria_pharmacy.opening_imports TO medicuria_pharmacy_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT, INSERT ON medicuria_pharmacy.opening_imports TO medicuria_pharmacy_runtime;
GRANT UPDATE(state,decided_by,decided_at,decided_as,decision_note) ON medicuria_pharmacy.opening_imports TO medicuria_pharmacy_runtime;
ALTER TABLE medicuria_pharmacy.opening_import_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_pharmacy.opening_import_lines FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_pharmacy.opening_import_lines FROM PUBLIC;
DROP POLICY IF EXISTS opening_import_lines_scope ON medicuria_pharmacy.opening_import_lines;
CREATE POLICY opening_import_lines_scope ON medicuria_pharmacy.opening_import_lines TO medicuria_pharmacy_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT, INSERT ON medicuria_pharmacy.opening_import_lines TO medicuria_pharmacy_runtime;
GRANT EXECUTE ON FUNCTION medicuria_pharmacy.opening_stock_count_again(text) TO medicuria_pharmacy_runtime;
COMMIT;
