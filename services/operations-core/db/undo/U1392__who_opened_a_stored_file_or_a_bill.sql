-- MEDICURIA U1392 - takes V1392 back. Run by a person, never by the migrator, and only after the earlier operations-core and audit-relay run again.
-- The rows say who opened a record. They must not be lost: with one row in either table this file stops and changes nothing. The earlier service does
-- not need the undo; it ignores both tables.
-- The migrator's list (medicuria_migrator.applied) still names V1392 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.stored_document_reads,medicuria_operations.m19_bill_reads IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.stored_document_reads) OR EXISTS(SELECT 1 FROM medicuria_operations.m19_bill_reads) THEN
  RAISE EXCEPTION 'reads are recorded: keep V1392';
 END IF;
END $u$;
DROP TABLE medicuria_operations.stored_document_reads;
DROP TABLE medicuria_operations.m19_bill_reads;
DROP FUNCTION medicuria_operations.record_reads_unchangeable();
COMMIT;
