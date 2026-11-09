-- M13 runtime authority overlay (GATED BUILD, Issue #71). FORCE RLS on every table; scope comes only from transaction settings derived from the verified bearer.
BEGIN;
GRANT USAGE ON SCHEMA synqoria_pharmacy TO synqoria_pharmacy_runtime;

DO $authority$
DECLARE t text;
BEGIN
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'synqoria_pharmacy' LOOP
  EXECUTE format('ALTER TABLE synqoria_pharmacy.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE synqoria_pharmacy.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON synqoria_pharmacy.%I FROM PUBLIC',t);
  EXECUTE format($p$CREATE POLICY %I ON synqoria_pharmacy.%I TO synqoria_pharmacy_runtime
    USING (cell_id = NULLIF(current_setting('synqoria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('synqoria.facility',true),'')::uuid)
    WITH CHECK (cell_id = NULLIF(current_setting('synqoria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('synqoria.facility',true),'')::uuid)$p$,
    t||'_scope',t);
 END LOOP;
END $authority$;

-- append-only: SELECT and INSERT only
GRANT SELECT, INSERT ON synqoria_pharmacy.audit_events, synqoria_pharmacy.inbox, synqoria_pharmacy.stock_ledger,
 synqoria_pharmacy.release_decisions, synqoria_pharmacy.handovers TO synqoria_pharmacy_runtime;
GRANT INSERT ON synqoria_pharmacy.outbox TO synqoria_pharmacy_runtime;
-- state-bearing rows: guarded by transition triggers, never DELETE
GRANT SELECT, INSERT, UPDATE ON synqoria_pharmacy.command_idempotency, synqoria_pharmacy.audit_chain_heads,
 synqoria_pharmacy.governed_config_versions, synqoria_pharmacy.batches, synqoria_pharmacy.movement_requests,
 synqoria_pharmacy.stock_balances, synqoria_pharmacy.order_feed, synqoria_pharmacy.substitution_approvals,
 synqoria_pharmacy.dispenses, synqoria_pharmacy.release_tickets, synqoria_pharmacy.dispense_exceptions TO synqoria_pharmacy_runtime;
COMMIT;
