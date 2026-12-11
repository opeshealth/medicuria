-- MEDICURIA V008: an index for each foreign key whose referencing columns had none (5 indexes on 4 tables).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. The 1 indexes of the order, result, admission, encounter, medication, laboratory and billing tables come first.
-- Columns are in the order the foreign key declares them. A key that an index of this file already leads with is not indexed twice.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the migration runner applies a file inside one transaction, where CONCURRENTLY is
-- refused. Each build therefore blocks writes (not reads) to its table until this file commits: apply it in a quiet period.
-- No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_dietary_orders_cell_id_facility_id_supersedes_id ON medicuria_nutrition.dietary_orders (cell_id, facility_id, supersedes_id);
CREATE INDEX IF NOT EXISTS fkx_delivery_incidents_cell_id_facility_id_meal_service_id ON medicuria_nutrition.delivery_incidents (cell_id, facility_id, meal_service_id);
CREATE INDEX IF NOT EXISTS fkx_delivery_incidents_cell_id_facility_id_tray_id ON medicuria_nutrition.delivery_incidents (cell_id, facility_id, tray_id);
CREATE INDEX IF NOT EXISTS fkx_meal_services_cell_id_facility_id_patient_ref ON medicuria_nutrition.meal_services (cell_id, facility_id, patient_ref);
CREATE INDEX IF NOT EXISTS fkx_outbox_cell_id_facility_id_event_id ON medicuria_nutrition.outbox (cell_id, facility_id, event_id);
COMMIT;
