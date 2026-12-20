-- Audit events record the drawn states, and V102 added PENDING_OWNER_APPROVAL (22 characters) to the drawn sign-offs.
-- audit_events.from_status/to_status were varchar(20), so the held "Send" step failed. Widen them to match programme_signoffs.
BEGIN;
ALTER TABLE medicuria_programmes.audit_events ALTER COLUMN from_status TYPE varchar(24), ALTER COLUMN to_status TYPE varchar(24);
COMMIT;
