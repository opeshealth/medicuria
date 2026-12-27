-- Takes V010 back: the number the server was installed with is in force again. Put the earlier audit service back first.
-- The history of the changes goes with the table; the audit log keeps its own line of each change.
BEGIN;
DROP TABLE IF EXISTS medicuria_audit.activity_settings;
COMMIT;
