-- M13 runtime authority for V014. Same scope policy as R001; FORCE RLS; SELECT, INSERT, UPDATE only (never DELETE).
BEGIN;
DO $authority$
DECLARE t text;
BEGIN
 FOR t IN SELECT unnest(ARRAY['medicine_reference','medicine_relations']) LOOP
  EXECUTE format('ALTER TABLE medicuria_pharmacy.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_pharmacy.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_pharmacy.%I FROM PUBLIC',t);
  EXECUTE format('DROP POLICY IF EXISTS %I ON medicuria_pharmacy.%I',t||'_scope',t);
  EXECUTE format($p$CREATE POLICY %I ON medicuria_pharmacy.%I TO medicuria_pharmacy_runtime
    USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
    WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)$p$,
    t||'_scope',t);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON medicuria_pharmacy.%I TO medicuria_pharmacy_runtime',t);
 END LOOP;
END $authority$;
COMMIT;
