-- M13 runtime authority overlay (GATED BUILD, Issue #71). FORCE RLS on every table; scope comes only from transaction settings derived from the verified bearer.
BEGIN;
GRANT USAGE ON SCHEMA medicuria_pharmacy TO medicuria_pharmacy_runtime;

DO $authority$
DECLARE t text;
BEGIN
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'medicuria_pharmacy' LOOP
  EXECUTE format('ALTER TABLE medicuria_pharmacy.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_pharmacy.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_pharmacy.%I FROM PUBLIC',t);
  EXECUTE format($p$CREATE POLICY %I ON medicuria_pharmacy.%I TO medicuria_pharmacy_runtime
    USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
    WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)$p$,
    t||'_scope',t);
 END LOOP;
END $authority$;

-- append-only: SELECT and INSERT only
GRANT SELECT, INSERT ON medicuria_pharmacy.audit_events, medicuria_pharmacy.inbox, medicuria_pharmacy.stock_ledger,
 medicuria_pharmacy.release_decisions, medicuria_pharmacy.handovers TO medicuria_pharmacy_runtime;
GRANT INSERT ON medicuria_pharmacy.outbox TO medicuria_pharmacy_runtime;
-- state-bearing rows: guarded by transition triggers, never DELETE
GRANT SELECT, INSERT, UPDATE ON medicuria_pharmacy.command_idempotency, medicuria_pharmacy.audit_chain_heads,
 medicuria_pharmacy.governed_config_versions, medicuria_pharmacy.batches, medicuria_pharmacy.movement_requests,
 medicuria_pharmacy.stock_balances, medicuria_pharmacy.order_feed, medicuria_pharmacy.substitution_approvals,
 medicuria_pharmacy.dispenses, medicuria_pharmacy.release_tickets, medicuria_pharmacy.dispense_exceptions TO medicuria_pharmacy_runtime;
COMMIT;
