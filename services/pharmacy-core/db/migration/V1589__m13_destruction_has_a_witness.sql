-- MEDICURIA M13 V1589 (additive): a controlled medicine leaves the stock to be destroyed only in front of a witness (owner's safety rules, section 5: never a setting).
-- 1. movement_requests keeps the witness, the hash of the signed proof (they typed their own staff ID and PIN, as at the hand-over, V568) and the time.
--    The witness is neither the person who wrote the removal nor the one who approved it. One proof serves one movement.
-- 2. movement_destroys says which movements are a destruction: a return that is not put back, and any removal from stock unless its reason is one that is
--    known to destroy nothing (a count, a loss, a correction) or the medicine goes back to its supplier. A reason a hospital invented counts as a
--    destruction: a witness too many is better than none.
-- 3. The service says on the row whether the medicine is or ever was controlled (it also knows the medicines of the fixed list by their name). The database
--    asks its own rules again, under every code checked for the medicine, and refuses an approval that was not looked at or has no witness.
-- 4. A stock count is no way around it: a count whose reason is damage, expiry or destruction is not approved for a controlled medicine.
-- Only what is approved from now on is checked. Earlier movements keep an empty witness: nobody is written in afterwards.
-- Undo: undo/U1589__m13_destruction_has_a_witness.sql.
BEGIN;

ALTER TABLE medicuria_pharmacy.movement_requests
 ADD COLUMN witness_id uuid,
 ADD COLUMN witness_proof_hash char(64) CHECK(witness_proof_hash ~ '^[0-9a-f]{64}$'),
 ADD COLUMN witnessed_at timestamptz,
 ADD COLUMN controlled_medicine boolean,
 ADD CONSTRAINT movement_requests_witness_whole CHECK((witness_id IS NULL) = (witness_proof_hash IS NULL) AND (witness_id IS NULL) = (witnessed_at IS NULL)),
 ADD CONSTRAINT movement_requests_witness_independent
  CHECK(witness_id IS NULL OR (status = 'APPROVED' AND witness_id <> proposed_by AND witness_id IS DISTINCT FROM decided_by));
CREATE UNIQUE INDEX movement_requests_witness_proof_once ON medicuria_pharmacy.movement_requests(cell_id,facility_id,witness_proof_hash) WHERE witness_proof_hash IS NOT NULL;

-- The reason of a count names damage, expiry or destruction, in English or French.
CREATE FUNCTION medicuria_pharmacy.reason_names_destruction(reason text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $f$
 SELECT coalesce(upper(reason) ~ '(EXPIR|PERIM|DAMAG|ENDOMM|DESTR|DETRU|BROKEN|BREAK|CASS|SPILL|WASTE)',false)
$f$;
CREATE FUNCTION medicuria_pharmacy.movement_destroys(c uuid,f uuid,movement uuid,kind text,outcome text,reason text) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT CASE kind WHEN 'RETURN' THEN outcome IS NOT DISTINCT FROM 'DESTROY'
  WHEN 'ADJUST_OUT' THEN reason NOT IN ('COUNT_VARIANCE','COUNT_LOSS','LOST','FOUND','DATA_CORRECTION')
   AND NOT EXISTS(SELECT 1 FROM medicuria_pharmacy.audit_events e WHERE e.cell_id = c AND e.facility_id = f AND e.aggregate_type = 'MOVEMENT'
    AND e.aggregate_id = movement AND e.action = 'PROPOSED' AND e.details->>'type' = 'RETURN_TO_SUPPLIER')
  ELSE false END
$f$;
-- Is or ever was controlled, under the code of the batch or any code ever checked for it.
CREATE FUNCTION medicuria_pharmacy.batch_ever_controlled(c uuid,f uuid,b uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT coalesce((SELECT medicuria_pharmacy.ever_controlled(c,f,ARRAY[x.product_code::text])
   OR EXISTS(SELECT 1 FROM medicuria_pharmacy.medicine_code_checks k WHERE k.cell_id = c AND k.facility_id = f AND k.product_code = x.product_code
    AND medicuria_pharmacy.ever_controlled(c,f,k.codes::text[]))
  FROM medicuria_pharmacy.batches x WHERE x.cell_id = c AND x.facility_id = f AND x.batch_id = b),true)
$f$;

CREATE FUNCTION medicuria_pharmacy.guard_destruction_witness() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'UPDATE' THEN
  IF OLD.status = 'APPROVED' THEN RETURN NEW; END IF; -- guard_movement refuses every later change
 END IF;
 IF NOT medicuria_pharmacy.movement_destroys(NEW.cell_id,NEW.facility_id,NEW.movement_id,NEW.movement_type,NEW.return_outcome,NEW.reason_code) THEN RETURN NEW; END IF;
 IF NEW.controlled_medicine IS NULL THEN
  RAISE EXCEPTION 'a destruction is approved only after the medicine was checked' USING ERRCODE = '23514';
 END IF;
 IF medicuria_pharmacy.batch_ever_controlled(NEW.cell_id,NEW.facility_id,NEW.batch_id) THEN NEW.controlled_medicine := true; END IF;
 IF NEW.controlled_medicine AND NEW.witness_id IS NULL THEN
  RAISE EXCEPTION 'a controlled medicine is destroyed only in front of a witness' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER movement_destruction_witness BEFORE INSERT OR UPDATE ON medicuria_pharmacy.movement_requests
 FOR EACH ROW WHEN (NEW.status = 'APPROVED') EXECUTE FUNCTION medicuria_pharmacy.guard_destruction_witness();

CREATE FUNCTION medicuria_pharmacy.guard_count_destroys_nothing() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_pharmacy.stock_count_lines l WHERE l.cell_id = NEW.cell_id AND l.facility_id = NEW.facility_id AND l.count_id = NEW.count_id
   AND l.variance < 0 AND medicuria_pharmacy.reason_names_destruction(l.reason_code)
   AND medicuria_pharmacy.batch_ever_controlled(l.cell_id,l.facility_id,l.batch_id)) THEN
  RAISE EXCEPTION 'a count does not destroy a controlled medicine: it is a stock movement with a witness' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER stock_count_destroys_nothing BEFORE UPDATE ON medicuria_pharmacy.stock_counts
 FOR EACH ROW WHEN (NEW.status = 'APPROVED' AND OLD.status IS DISTINCT FROM 'APPROVED') EXECUTE FUNCTION medicuria_pharmacy.guard_count_destroys_nothing();
COMMIT;
