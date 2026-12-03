-- A source row that cannot be expressed as evidence stops capture of its stream at that row and is reported here until it is resolved.
BEGIN;
ALTER TABLE medicuria_audit_relay.streams ADD COLUMN capture_blocked_code varchar(64);
COMMIT;
