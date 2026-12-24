-- M13 runtime authority for V570 (not_supplied_records, given_in_error_records, ward_stock_uses). Same scope policy as R001; FORCE RLS;
-- added only: SELECT and INSERT, never UPDATE or DELETE.
BEGIN;
DO $authority$
DECLARE t text;
BEGIN
 FOR t IN SELECT unnest(ARRAY['not_supplied_records','given_in_error_records','ward_stock_uses']) LOOP
  EXECUTE format('ALTER TABLE medicuria_pharmacy.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_pharmacy.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_pharmacy.%I FROM PUBLIC',t);
  EXECUTE format('DROP POLICY IF EXISTS %I ON medicuria_pharmacy.%I',t||'_scope',t);
  EXECUTE format($p$CREATE POLICY %I ON medicuria_pharmacy.%I TO medicuria_pharmacy_runtime
    USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
    WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)$p$,
    t||'_scope',t);
 END LOOP;
END $authority$;
GRANT SELECT, INSERT ON medicuria_pharmacy.not_supplied_records, medicuria_pharmacy.given_in_error_records, medicuria_pharmacy.ward_stock_uses
 TO medicuria_pharmacy_runtime;
-- The bill reads when a supply was recorded as given in error, and the columns its queries for prepared and released medicines already name (read only).
DO $billing$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname = 'medicuria_m19_capture_reader') THEN
  GRANT SELECT (quantity,status,prepared_at,status_changed_at,given_in_error_at) ON medicuria_pharmacy.dispenses TO medicuria_m19_capture_reader;
 END IF;
END $billing$;
COMMIT;
