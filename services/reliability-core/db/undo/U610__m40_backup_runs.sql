-- Undo of V610. Put the old reliability service back first: the new one writes this table. The backups themselves and the audit records stay; only the
-- list of runs started by hand is lost. Run by a person, never by the migrator, whose list (medicuria_migrator.applied) still names V610 afterwards.
BEGIN;
DROP TABLE medicuria_reliability.backup_runs;
DROP FUNCTION medicuria_reliability.protect_backup_run();
COMMIT;
