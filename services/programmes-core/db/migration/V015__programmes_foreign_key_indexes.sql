-- MEDICURIA V015: an index for each foreign key whose referencing columns had none (15 indexes on 14 tables).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. The 0 indexes of the order, result, admission, encounter, medication, laboratory and billing tables come first.
-- Columns are in the order the foreign key declares them. A key that an index of this file already leads with is not indexed twice.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the migration runner applies a file inside one transaction, where CONCURRENTLY is
-- refused. Each build therefore blocks writes (not reads) to its table until this file commits: apply it in a quiet period.
-- No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_application_events_application_id ON medicuria_programmes.application_events (application_id);
CREATE INDEX IF NOT EXISTS fkx_care_links_case_id ON medicuria_programmes.care_links (case_id);
CREATE INDEX IF NOT EXISTS fkx_cost_snapshots_cost_centre_id ON medicuria_programmes.cost_snapshots (cost_centre_id);
CREATE INDEX IF NOT EXISTS fkx_episode_outcomes_case_id ON medicuria_programmes.episode_outcomes (case_id);
CREATE INDEX IF NOT EXISTS fkx_expenditure_feeds_code_list_id ON medicuria_programmes.expenditure_feeds (code_list_id);
CREATE INDEX IF NOT EXISTS fkx_expenditure_lines_feed_id ON medicuria_programmes.expenditure_lines (feed_id);
CREATE INDEX IF NOT EXISTS fkx_interventions_code_list_id ON medicuria_programmes.interventions (code_list_id);
CREATE INDEX IF NOT EXISTS fkx_outbox_cell_id_facility_id_event_id ON medicuria_programmes.outbox (cell_id, facility_id, event_id);
CREATE INDEX IF NOT EXISTS fkx_outbox_messages_cell_id_facility_id_route_id ON medicuria_programmes.outbox_messages (cell_id, facility_id, route_id);
CREATE INDEX IF NOT EXISTS fkx_outbox_messages_cell_id_facility_id_supersedes_event_id ON medicuria_programmes.outbox_messages (cell_id, facility_id, supersedes_event_id);
CREATE INDEX IF NOT EXISTS fkx_remittance_lines_remittance_id ON medicuria_programmes.remittance_lines (remittance_id);
CREATE INDEX IF NOT EXISTS fkx_report_routes_cell_id_facility_id_replaces ON medicuria_programmes.report_routes (cell_id, facility_id, replaces);
CREATE INDEX IF NOT EXISTS fkx_sur_case_revisions_case_id ON medicuria_programmes.sur_case_revisions (case_id);
CREATE INDEX IF NOT EXISTS fkx_sur_report_revisions_roster_id ON medicuria_programmes.sur_report_revisions (roster_id);
CREATE INDEX IF NOT EXISTS fkx_sur_signals_case_id ON medicuria_programmes.sur_signals (case_id);
COMMIT;
