-- MEDICURIA U1996 (operations-core) - takes V1996 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again:
-- the newer one reads m19_stores_journal_runs on the ledger page.
-- Afterwards a stores journal reaches the ledger only through the import request. Every journal already imported stays. Lost: when the last automatic run was.
-- The migrator's list (medicuria_migrator.applied) still names V1996 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
DROP FUNCTION medicuria_operations.m19_stores_journal_scopes(integer);
DROP POLICY m19_stores_journal_imports_owner ON medicuria_operations.m19_stores_journal_imports;
DROP POLICY m19_stores_journal_outbox_owner ON medicuria_operations.outbox;
DROP INDEX medicuria_operations.outbox_stores_journals;
DROP TABLE medicuria_operations.m19_stores_journal_runs;
COMMIT;
