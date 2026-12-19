-- MEDICURIA V561: an index for each foreign key added since the last foreign key index file whose referencing columns had none (1 indexes on 1 tables).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. Columns are in the order the foreign key declares them.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the file is applied inside one transaction. Each build blocks writes (not reads)
-- to its table until it commits: apply it in a quiet period. No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_follow_ups_cell_id_facility_id_appointment_id ON medicuria_schedule.follow_ups (cell_id, facility_id, appointment_id);
COMMIT;
