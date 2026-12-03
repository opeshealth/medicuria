-- M13 feed relay state (GATED BUILD, Issue #71). Same scope rule as R001. Safe to apply whether or not R001 already covered these tables.
BEGIN;
DO $authority$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['feed_relay_cursors','feed_deliveries'] LOOP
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
GRANT SELECT, INSERT, UPDATE ON medicuria_pharmacy.feed_relay_cursors, medicuria_pharmacy.feed_deliveries TO medicuria_pharmacy_runtime;
COMMIT;
