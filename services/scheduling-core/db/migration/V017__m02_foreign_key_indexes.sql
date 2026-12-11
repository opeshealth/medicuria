-- MEDICURIA V017: an index for each foreign key whose referencing columns had none (12 indexes on 7 tables).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. The 0 indexes of the order, result, admission, encounter, medication, laboratory and billing tables come first.
-- Columns are in the order the foreign key declares them. A key that an index of this file already leads with is not indexed twice.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the migration runner applies a file inside one transaction, where CONCURRENTLY is
-- refused. Each build therefore blocks writes (not reads) to its table until this file commits: apply it in a quiet period.
-- No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_appointment_extra_slots_cell_id_facility_id_slot_id ON medicuria_schedule.appointment_extra_slots (cell_id, facility_id, slot_id);
CREATE INDEX IF NOT EXISTS fkx_appointments_cell_id_facility_id_proof_id ON medicuria_schedule.appointments (cell_id, facility_id, proof_id);
CREATE INDEX IF NOT EXISTS fkx_appointments_cell_id_facility_id_slot_id ON medicuria_schedule.appointments (cell_id, facility_id, slot_id);
CREATE INDEX IF NOT EXISTS fkx_recurrence_rules_cell_id_facility_id_resource_id ON medicuria_schedule.recurrence_rules (cell_id, facility_id, resource_id);
CREATE INDEX IF NOT EXISTS fkx_roster_shifts_cell_id_facility_id_resource_id ON medicuria_schedule.roster_shifts (cell_id, facility_id, resource_id);
CREATE INDEX IF NOT EXISTS fkx_slots_cell_id_facility_id_recurrence_rule_id ON medicuria_schedule.slots (cell_id, facility_id, recurrence_rule_id);
CREATE INDEX IF NOT EXISTS fkx_slots_cell_id_facility_id_resource_id ON medicuria_schedule.slots (cell_id, facility_id, resource_id);
CREATE INDEX IF NOT EXISTS fkx_staff_resource_map_cell_id_facility_id_resource_id ON medicuria_schedule.staff_resource_map (cell_id, facility_id, resource_id);
CREATE INDEX IF NOT EXISTS fkx_waitlist_cell_id_facility_id_appointment_id ON medicuria_schedule.waitlist (cell_id, facility_id, appointment_id);
CREATE INDEX IF NOT EXISTS fkx_waitlist_cell_id_facility_id_offered_slot_id ON medicuria_schedule.waitlist (cell_id, facility_id, offered_slot_id);
CREATE INDEX IF NOT EXISTS fkx_waitlist_cell_id_facility_id_proof_id ON medicuria_schedule.waitlist (cell_id, facility_id, proof_id);
CREATE INDEX IF NOT EXISTS fkx_waitlist_cell_id_facility_id_resource_id ON medicuria_schedule.waitlist (cell_id, facility_id, resource_id);
COMMIT;
