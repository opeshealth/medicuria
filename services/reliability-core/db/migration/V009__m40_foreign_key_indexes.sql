-- MEDICURIA V009: an index for each foreign key whose referencing columns had none (10 indexes on 9 tables).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. The 0 indexes of the order, result, admission, encounter, medication, laboratory and billing tables come first.
-- Columns are in the order the foreign key declares them. A key that an index of this file already leads with is not indexed twice.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the migration runner applies a file inside one transaction, where CONCURRENTLY is
-- refused. Each build therefore blocks writes (not reads) to its table until this file commits: apply it in a quiet period.
-- No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_backup_copies_cell_id_facility_id_backup_id ON medicuria_reliability.backup_copies (cell_id, facility_id, backup_id);
CREATE INDEX IF NOT EXISTS fkx_incidents_cell_id_facility_id_service_id ON medicuria_reliability.incidents (cell_id, facility_id, service_id);
CREATE INDEX IF NOT EXISTS fkx_outbox_cell_id_facility_id_event_id ON medicuria_reliability.outbox (cell_id, facility_id, event_id);
CREATE INDEX IF NOT EXISTS fkx_posture_alarms_cell_id_facility_id_policy_id ON medicuria_reliability.posture_alarms (cell_id, facility_id, policy_id);
CREATE INDEX IF NOT EXISTS fkx_recoveries_cell_id_facility_id_base_backup_id ON medicuria_reliability.recoveries (cell_id, facility_id, base_backup_id);
CREATE INDEX IF NOT EXISTS fkx_recoveries_cell_id_facility_id_incident_id ON medicuria_reliability.recoveries (cell_id, facility_id, incident_id);
CREATE INDEX IF NOT EXISTS fkx_recovery_steps_cell_id_facility_id_recovery_id ON medicuria_reliability.recovery_steps (cell_id, facility_id, recovery_id);
CREATE INDEX IF NOT EXISTS fkx_restore_requests_cell_id_facility_id_backup_id ON medicuria_reliability.restore_requests (cell_id, facility_id, backup_id);
CREATE INDEX IF NOT EXISTS fkx_service_dependencies_cell_id_facility_id_depends_on ON medicuria_reliability.service_dependencies (cell_id, facility_id, depends_on);
CREATE INDEX IF NOT EXISTS fkx_telemetry_events_cell_id_facility_id_service_id ON medicuria_reliability.telemetry_events (cell_id, facility_id, service_id);
COMMIT;
