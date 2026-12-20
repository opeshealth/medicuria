-- M13 runtime authority for V564 (order_stops). Same scope policy as R001; FORCE RLS; SELECT, INSERT, UPDATE only (never DELETE).
BEGIN;
ALTER TABLE medicuria_pharmacy.order_stops ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_pharmacy.order_stops FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_pharmacy.order_stops FROM PUBLIC;
DROP POLICY IF EXISTS order_stops_scope ON medicuria_pharmacy.order_stops;
CREATE POLICY order_stops_scope ON medicuria_pharmacy.order_stops TO medicuria_pharmacy_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT, INSERT, UPDATE ON medicuria_pharmacy.order_stops TO medicuria_pharmacy_runtime;
COMMIT;
