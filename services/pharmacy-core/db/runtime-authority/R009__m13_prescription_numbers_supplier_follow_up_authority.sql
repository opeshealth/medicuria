-- M13 runtime authority for V565 (prescription_counters) and V566 (supplier_claims, supplier_credits). Same scope policy as R001; FORCE RLS;
-- explicit grants only: a supplier answer is append only (SELECT, INSERT), nothing may be deleted.
BEGIN;
DO $authority$
DECLARE t text;
BEGIN
 FOR t IN SELECT unnest(ARRAY['prescription_counters','supplier_claims','supplier_credits']) LOOP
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
GRANT SELECT, INSERT, UPDATE ON medicuria_pharmacy.prescription_counters, medicuria_pharmacy.supplier_claims TO medicuria_pharmacy_runtime;
GRANT SELECT, INSERT ON medicuria_pharmacy.supplier_credits TO medicuria_pharmacy_runtime;
COMMIT;
