-- Undo of V1589. Run by a person, never by the migrator, and only after the earlier pharmacy-core runs again. It stops when a witness was recorded: who stood
-- beside a destruction is never thrown away.
-- The migrator's list (medicuria_migrator.applied) still names V1589 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_pharmacy.movement_requests IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_pharmacy.movement_requests WHERE witness_id IS NOT NULL) THEN
  RAISE EXCEPTION 'a destruction has its witness: V1589 is not undone';
 END IF;
END $u$;
DROP TRIGGER stock_count_destroys_nothing ON medicuria_pharmacy.stock_counts;
DROP TRIGGER movement_destruction_witness ON medicuria_pharmacy.movement_requests;
DROP FUNCTION medicuria_pharmacy.guard_count_destroys_nothing();
DROP FUNCTION medicuria_pharmacy.guard_destruction_witness();
DROP FUNCTION medicuria_pharmacy.batch_ever_controlled(uuid,uuid,uuid);
DROP FUNCTION medicuria_pharmacy.movement_destroys(uuid,uuid,uuid,text,text,text);
DROP FUNCTION medicuria_pharmacy.reason_names_destruction(text);
DROP INDEX medicuria_pharmacy.movement_requests_witness_proof_once;
ALTER TABLE medicuria_pharmacy.movement_requests
 DROP CONSTRAINT movement_requests_witness_independent,
 DROP CONSTRAINT movement_requests_witness_whole,
 DROP COLUMN controlled_medicine,
 DROP COLUMN witnessed_at,
 DROP COLUMN witness_proof_hash,
 DROP COLUMN witness_id;
COMMIT;
