-- Identity: an index for the foreign key of m33_account_changes to workforce_accounts, which had none (20 December 2026).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. Columns are in the order the foreign key declares them.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the file is applied inside one transaction. Each build blocks writes (not reads)
-- to its table until it commits: apply it in a quiet period. No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_m33_account_changes_account_id ON medicuria_identity.m33_account_changes (account_id);
COMMIT;
