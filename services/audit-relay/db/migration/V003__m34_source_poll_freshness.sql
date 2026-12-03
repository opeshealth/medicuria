-- Existing streams have unknown freshness until their source is actually polled.
BEGIN;
ALTER TABLE medicuria_audit_relay.streams ADD COLUMN last_successful_poll_at timestamptz,
  ADD COLUMN last_failed_poll_at timestamptz;
COMMIT;
