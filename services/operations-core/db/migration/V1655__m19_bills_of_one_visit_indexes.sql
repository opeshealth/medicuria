-- MEDICURIA V1655: indexes for the bills of one visit (VisitBills): an insurer's claim reads every service of the visit, on whichever bill it stands.
-- m19_billable_items had no index by consultation record, by patient (only while UNPRICED) or by charge, so each claim would read them all.
-- Plain CREATE INDEX IF NOT EXISTS inside one transaction; safe to apply again. No table, row, constraint, policy or grant is changed.
-- Undo: db/undo/U1655__m19_bills_of_one_visit_indexes.sql
BEGIN;
CREATE INDEX IF NOT EXISTS m19_bi_encounter ON medicuria_operations.m19_billable_items (cell_id, facility_id, encounter_ref) WHERE encounter_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS m19_bi_patient ON medicuria_operations.m19_billable_items (cell_id, facility_id, patient_ref, occurred_at);
CREATE INDEX IF NOT EXISTS m19_bi_charge ON medicuria_operations.m19_billable_items (cell_id, facility_id, charge_id) WHERE charge_id IS NOT NULL;
COMMIT;
