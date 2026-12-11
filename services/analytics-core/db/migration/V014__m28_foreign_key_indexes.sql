-- MEDICURIA V014: an index for each foreign key whose referencing columns had none (7 indexes on 7 tables).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. The 0 indexes of the order, result, admission, encounter, medication, laboratory and billing tables come first.
-- Columns are in the order the foreign key declares them. A key that an index of this file already leads with is not indexed twice.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the migration runner applies a file inside one transaction, where CONCURRENTLY is
-- refused. Each build therefore blocks writes (not reads) to its table until this file commits: apply it in a quiet period.
-- No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_export_downloads_cell_id_facility_id_export_id ON medicuria_analytics.export_downloads (cell_id, facility_id, export_id);
CREATE INDEX IF NOT EXISTS fkx_exports_cell_id_facility_id_run_id ON medicuria_analytics.exports (cell_id, facility_id, run_id);
CREATE INDEX IF NOT EXISTS fkx_outbox_cell_id_facility_id_event_id ON medicuria_analytics.outbox (cell_id, facility_id, event_id);
CREATE INDEX IF NOT EXISTS fkx_report_runs_cell_id_facility_id_report_id ON medicuria_analytics.report_runs (cell_id, facility_id, report_id);
CREATE INDEX IF NOT EXISTS fkx_stat_corrections_cell_id_facility_id_report_id ON medicuria_analytics.stat_corrections (cell_id, facility_id, report_id);
CREATE INDEX IF NOT EXISTS fkx_stat_reports_cell_id_facility_id_template_id_report_type ON medicuria_analytics.stat_reports (cell_id, facility_id, template_id, report_type);
CREATE INDEX IF NOT EXISTS fkx_stat_template_activations_cell_id_facility_id_temp_6c3800cc ON medicuria_analytics.stat_template_activations (cell_id, facility_id, template_id, report_type);
COMMIT;
