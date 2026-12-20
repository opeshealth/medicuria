-- MEDICURIA V1143: make the repeated readers of clinical_outbox and the bed and triage tables index lookups, and wake the outbox relays on insert.
-- Measured on live (20 Dec 2026): clinical_outbox had 214 rows but 1.67 million sequential scans in 12 days; the triage outbox quarantine,
-- ward_beds and bed_assignments were also read whole on every poll.
--  1. clinical_outbox (aggregate_type, created_at, event_id) for pending rows: the claim of every outbox relay filters by aggregate type.
--  2. clinical_outbox (tenant_id, facility_id, event_type, created_at, event_id): the keyset readers that page by (created_at, event_id) within one
--     facility and event type (M13 pharmacy feed relay, M07 nutrition delivery, M19 charge capture of registrations and imaging requests).
--  3. medicuria_triage_secure_outbox_quarantine arrivals and bed_assignments by (tenant, facility, time, id): the M19 charge capture keyset pages.
--  4. An AFTER INSERT trigger sends NOTIFY medicuria_clinical_outbox with the aggregate type. NOTIFY is transactional: it is delivered only when the
--     inserting transaction commits, so a relay is never woken for an event it cannot see. The wake-up is a hint only; the relays still poll,
--     so a lost notification delays an event by at most one idle poll and never loses it. Delivery, ordering and the same-transaction outbox are unchanged.
-- Plain CREATE INDEX IF NOT EXISTS inside one transaction (the tables are small); safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS clinical_outbox_pending_type_idx ON clinical_outbox (aggregate_type, created_at, event_id)
  WHERE delivered_at IS NULL AND dead_lettered_at IS NULL;
CREATE INDEX IF NOT EXISTS clinical_outbox_event_keyset_idx ON clinical_outbox (tenant_id, facility_id, event_type, created_at, event_id);
CREATE INDEX IF NOT EXISTS triage_secure_outbox_quarantine_arrival_keyset_idx ON medicuria_triage_secure_outbox_quarantine (tenant_id, facility_id, created_at, case_id)
  WHERE event_type = 'ARRIVAL';
CREATE INDEX IF NOT EXISTS bed_assignments_keyset_idx ON bed_assignments (tenant_id, facility_id, assigned_at, assignment_id);

CREATE OR REPLACE FUNCTION clinical_outbox_wake_relays() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  PERFORM pg_notify('medicuria_clinical_outbox', NEW.aggregate_type);
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION clinical_outbox_wake_relays() FROM PUBLIC;
DROP TRIGGER IF EXISTS clinical_outbox_wake_relays ON clinical_outbox;
CREATE TRIGGER clinical_outbox_wake_relays AFTER INSERT ON clinical_outbox FOR EACH ROW EXECUTE FUNCTION clinical_outbox_wake_relays();
COMMIT;
