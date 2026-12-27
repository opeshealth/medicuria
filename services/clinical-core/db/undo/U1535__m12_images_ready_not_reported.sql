-- Undo of V1535. Only after the earlier service runs again; the minutes the hospital chose are lost.
-- The event name UNREPORTED_TOLD stays allowed: the ledger is append-only and may already hold it, and the earlier service never writes it.
BEGIN;
DROP POLICY IF EXISTS m12_unreported_outbox_insert ON clinical_outbox;
ALTER TABLE imaging_settings DROP COLUMN unreported_alert_minutes;
COMMIT;
