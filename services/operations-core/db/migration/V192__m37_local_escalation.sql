-- V192 - M37 local escalation. An urgent message on an external channel that is held, refused, failed or late is also raised in the local inbox.
-- The transport state is untouched: this records that people inside the hospital were asked, never that the provider delivered anything.
BEGIN;
ALTER TABLE medicuria_operations.notification_jobs
 ADD COLUMN local_escalated_at timestamptz,
 ADD CONSTRAINT notification_local_escalation_channel CHECK(local_escalated_at IS NULL OR channel<>'internal');
CREATE INDEX notification_local_escalations ON medicuria_operations.notification_jobs(cell_id,facility_id,created_at,item_id)
 WHERE local_escalated_at IS NOT NULL AND state<>'ACKNOWLEDGED';
COMMIT;
