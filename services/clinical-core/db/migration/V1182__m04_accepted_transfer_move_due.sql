-- MEDICURIA V1182 - M04: an accepted transfer whose bed move is still due (14-wards-maternity.html "Transfers"). Additive, authority-free.
-- encounter_worklist_index.transfer_accepted_ward_id: the receiving ward once the transfer is accepted, NULL when none is due or the move is
-- recorded. The transfer itself stays in the encrypted case; this is the same kind of mirror as V480, V492 and V1176, an identifier only,
-- written in the same transaction as the case row. A transfer accepted before V1182 is mirrored at the visit's next change.
-- R043 grants the whole table under its scoped policies, so no runtime-scope change is needed.
BEGIN;
ALTER TABLE encounter_worklist_index ADD COLUMN transfer_accepted_ward_id uuid;
CREATE INDEX encounter_worklist_index_transfer_move ON encounter_worklist_index (tenant_id, facility_id, encounter_id) WHERE transfer_accepted_ward_id IS NOT NULL;
COMMIT;
