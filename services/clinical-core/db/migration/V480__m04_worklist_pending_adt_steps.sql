-- MEDICURIA V480 - M04 pending ADT steps on the encounter worklist index (W2-04): admissions awaiting a second person's approval and
-- transfers awaiting acceptance. Additive only and authority-free: the existing R043 grants (SELECT, INSERT, UPDATE on the table) and its
-- tenant/facility RLS policies already cover the new columns. Two closed booleans, no text: the index still holds no clinical content.
-- Rows written before this version read false until the encounter's next command rewrites them (the case aggregate is encrypted, so no
-- SQL backfill is possible); the screens say a list may be incomplete for older visits.
BEGIN;
ALTER TABLE encounter_worklist_index
 ADD COLUMN admission_awaiting_approval boolean NOT NULL DEFAULT false,
 ADD COLUMN transfer_awaiting_acceptance boolean NOT NULL DEFAULT false;
CREATE INDEX encounter_worklist_index_admission_pending ON encounter_worklist_index (tenant_id, facility_id, encounter_id) WHERE admission_awaiting_approval;
CREATE INDEX encounter_worklist_index_transfer_pending ON encounter_worklist_index (tenant_id, facility_id, encounter_id) WHERE transfer_awaiting_acceptance;
COMMIT;
