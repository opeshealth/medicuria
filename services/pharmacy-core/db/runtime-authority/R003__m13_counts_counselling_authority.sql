-- M13 runtime authority for V010 tables (stock counts, counselling). Same scope policy as R001; explicit grants only.
BEGIN;
DO $authority$
DECLARE t text;
BEGIN
 FOR t IN SELECT unnest(ARRAY['stock_counts','stock_count_lines','counselling_records']) LOOP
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
REVOKE ALL ON medicuria_pharmacy.stock_counts, medicuria_pharmacy.stock_count_lines, medicuria_pharmacy.counselling_records FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON medicuria_pharmacy.stock_counts, medicuria_pharmacy.stock_count_lines, medicuria_pharmacy.counselling_records
 TO medicuria_pharmacy_runtime;
COMMIT;
