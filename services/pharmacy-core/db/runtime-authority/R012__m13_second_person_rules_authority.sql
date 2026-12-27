-- M13 runtime authority for the four tables of V1582. Same scope policy as R002; FORCE RLS; added only, never deleted. Only the answer to a request is updated.
BEGIN;
ALTER TABLE medicuria_pharmacy.second_person_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_pharmacy.second_person_rules FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_pharmacy.second_person_rules FROM PUBLIC;
DROP POLICY IF EXISTS second_person_rules_scope ON medicuria_pharmacy.second_person_rules;
CREATE POLICY second_person_rules_scope ON medicuria_pharmacy.second_person_rules TO medicuria_pharmacy_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT, INSERT ON medicuria_pharmacy.second_person_rules TO medicuria_pharmacy_runtime;
ALTER TABLE medicuria_pharmacy.second_person_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_pharmacy.second_person_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_pharmacy.second_person_requests FROM PUBLIC;
DROP POLICY IF EXISTS second_person_requests_scope ON medicuria_pharmacy.second_person_requests;
CREATE POLICY second_person_requests_scope ON medicuria_pharmacy.second_person_requests TO medicuria_pharmacy_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT, INSERT ON medicuria_pharmacy.second_person_requests TO medicuria_pharmacy_runtime;
ALTER TABLE medicuria_pharmacy.control_rule_retirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_pharmacy.control_rule_retirements FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_pharmacy.control_rule_retirements FROM PUBLIC;
DROP POLICY IF EXISTS control_rule_retirements_scope ON medicuria_pharmacy.control_rule_retirements;
CREATE POLICY control_rule_retirements_scope ON medicuria_pharmacy.control_rule_retirements TO medicuria_pharmacy_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT, INSERT ON medicuria_pharmacy.control_rule_retirements TO medicuria_pharmacy_runtime;
ALTER TABLE medicuria_pharmacy.medicine_code_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_pharmacy.medicine_code_checks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_pharmacy.medicine_code_checks FROM PUBLIC;
DROP POLICY IF EXISTS medicine_code_checks_scope ON medicuria_pharmacy.medicine_code_checks;
CREATE POLICY medicine_code_checks_scope ON medicuria_pharmacy.medicine_code_checks TO medicuria_pharmacy_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT, INSERT ON medicuria_pharmacy.medicine_code_checks TO medicuria_pharmacy_runtime;
GRANT UPDATE(approved,decided_by,decided_at) ON medicuria_pharmacy.second_person_requests TO medicuria_pharmacy_runtime;
COMMIT;
