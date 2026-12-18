-- M13 runtime authority for V011 tables (order questions, holds, notes, review decisions, stock transfers). Same scope policy as R001; explicit grants only.
BEGIN;
DO $authority$
DECLARE t text;
BEGIN
 FOR t IN SELECT unnest(ARRAY['order_questions','order_holds','order_notes','medication_review_decisions','stock_transfers']) LOOP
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
REVOKE ALL ON medicuria_pharmacy.order_questions, medicuria_pharmacy.order_holds, medicuria_pharmacy.order_notes,
 medicuria_pharmacy.medication_review_decisions, medicuria_pharmacy.stock_transfers FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON medicuria_pharmacy.order_questions, medicuria_pharmacy.order_holds, medicuria_pharmacy.stock_transfers
 TO medicuria_pharmacy_runtime;
GRANT SELECT, INSERT ON medicuria_pharmacy.order_notes, medicuria_pharmacy.medication_review_decisions
 TO medicuria_pharmacy_runtime;
COMMIT;
