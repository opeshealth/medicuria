-- MEDICURIA V1144: indexes for the M19 charge capture reader (operations-core ChargeCaptureWorker, role medicuria_m19_capture_reader).
-- Each capture source is read by keyset, (time, record id) after the last high-water mark of that source, ordered by the same pair with a
-- page limit. Without an index whose columns match that order, every run scanned the whole source table and sorted it. These indexes turn
-- each run into a short index range scan that returns nothing when nothing is new. V1143 already covers bed assignments, the triage ARRIVAL
-- quarantine and clinical_outbox by event type; this file adds the exact keys of the remaining sources.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the file is applied inside one transaction. Each build blocks writes (not reads)
-- to its table until it commits: apply it in a quiet period. No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
-- REGISTRATION: provisional registrations in clinical_outbox, keyed by (created_at, aggregate_id).
CREATE INDEX IF NOT EXISTS m19_capture_registration_keyset_idx ON clinical_outbox (tenant_id, facility_id, created_at, aggregate_id)
  WHERE aggregate_type = 'patient' AND event_type = 'patient.registered.provisional';
-- IMAGING: imaging.requested events in clinical_outbox, keyed by (created_at, aggregate_id).
CREATE INDEX IF NOT EXISTS m19_capture_imaging_keyset_idx ON clinical_outbox (tenant_id, facility_id, created_at, aggregate_id)
  WHERE aggregate_type = 'imaging' AND event_type = 'imaging.requested';
-- LAB_TEST: lab orders by request time; items are found through the existing UNIQUE (tenant_id, facility_id, order_id, test_code).
CREATE INDEX IF NOT EXISTS m19_capture_lab_orders_keyset_idx ON lab_orders (tenant_id, facility_id, requested_at, order_id)
  WHERE status <> 'CANCELLED';
-- CONSULTATION: started consultations, keyed by (started_at, entry_id).
CREATE INDEX IF NOT EXISTS m19_capture_consultation_keyset_idx ON consultation_queue_entries (tenant_id, facility_id, started_at, entry_id)
  WHERE started_at IS NOT NULL AND state <> 'REMOVED';
COMMIT;
