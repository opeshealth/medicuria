-- M13 runtime authority for the four tables of V1586 (sale without a prescription). Same scope policy as R002; FORCE RLS; rows are added, never deleted.
-- Of a mark only its decision is updated, of a sale only its state and what billing answered; the lines and the returns are never changed.
BEGIN;
ALTER TABLE medicuria_pharmacy.counter_sale_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_pharmacy.counter_sale_marks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_pharmacy.counter_sale_marks FROM PUBLIC;
DROP POLICY IF EXISTS counter_sale_marks_scope ON medicuria_pharmacy.counter_sale_marks;
CREATE POLICY counter_sale_marks_scope ON medicuria_pharmacy.counter_sale_marks TO medicuria_pharmacy_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT, INSERT ON medicuria_pharmacy.counter_sale_marks TO medicuria_pharmacy_runtime;
GRANT UPDATE(state,decided_by,decided_as,decided_at,decision_note) ON medicuria_pharmacy.counter_sale_marks TO medicuria_pharmacy_runtime;
ALTER TABLE medicuria_pharmacy.counter_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_pharmacy.counter_sales FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_pharmacy.counter_sales FROM PUBLIC;
DROP POLICY IF EXISTS counter_sales_scope ON medicuria_pharmacy.counter_sales;
CREATE POLICY counter_sales_scope ON medicuria_pharmacy.counter_sales TO medicuria_pharmacy_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT, INSERT ON medicuria_pharmacy.counter_sales TO medicuria_pharmacy_runtime;
GRANT UPDATE(state,billing_state,told_at,checked_at,invoice_id,invoice_number,billing_refusal,billing_refusal_details,paid_at,handed_over_by,handed_over_as,handed_over_at,ended_by,ended_at,cancel_reason) ON medicuria_pharmacy.counter_sales TO medicuria_pharmacy_runtime;
ALTER TABLE medicuria_pharmacy.counter_sale_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_pharmacy.counter_sale_lines FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_pharmacy.counter_sale_lines FROM PUBLIC;
DROP POLICY IF EXISTS counter_sale_lines_scope ON medicuria_pharmacy.counter_sale_lines;
CREATE POLICY counter_sale_lines_scope ON medicuria_pharmacy.counter_sale_lines TO medicuria_pharmacy_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT, INSERT ON medicuria_pharmacy.counter_sale_lines TO medicuria_pharmacy_runtime;
ALTER TABLE medicuria_pharmacy.counter_sale_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_pharmacy.counter_sale_returns FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_pharmacy.counter_sale_returns FROM PUBLIC;
DROP POLICY IF EXISTS counter_sale_returns_scope ON medicuria_pharmacy.counter_sale_returns;
CREATE POLICY counter_sale_returns_scope ON medicuria_pharmacy.counter_sale_returns TO medicuria_pharmacy_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT, INSERT ON medicuria_pharmacy.counter_sale_returns TO medicuria_pharmacy_runtime;
COMMIT;
