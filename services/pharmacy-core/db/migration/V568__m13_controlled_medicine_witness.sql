-- MEDICURIA M13 V568 (additive): a controlled medicine always has a witness at the hand-over, and the witness confirms with their own staff ID and PIN.
-- 1. handovers keeps the hash of the witness's signed proof; one proof serves one hand-over.
-- 2. guard_handover: V567's body. The witness is needed for a controlled medicine whatever the rule's own witness switch said, also for stock that was
--    reserved before this migration, and a named witness always comes with the proof. A RECONCILIATION records what already happened and is not refused.
-- 3. A medicine rule with "controlled" on and "witness" off can no longer be proposed or approved. One that is already in force stays readable and can be
--    retired; the hand-over asks for the witness all the same. Nothing already recorded is changed.
BEGIN;

ALTER TABLE medicuria_pharmacy.handovers
 ADD COLUMN witness_proof_hash char(64) CHECK (witness_proof_hash ~ '^[0-9a-f]{64}$'),
 ADD CONSTRAINT handovers_witness_proof_named CHECK (witness_proof_hash IS NULL OR witness_id IS NOT NULL);
CREATE UNIQUE INDEX handovers_witness_proof_once ON medicuria_pharmacy.handovers(cell_id, facility_id, witness_proof_hash) WHERE witness_proof_hash IS NOT NULL;

CREATE OR REPLACE FUNCTION medicuria_pharmacy.guard_handover() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE d medicuria_pharmacy.dispenses%ROWTYPE; b_status text; b_expiry date;
BEGIN
 SELECT * INTO d FROM medicuria_pharmacy.dispenses WHERE cell_id = NEW.cell_id AND facility_id = NEW.facility_id AND dispense_id = NEW.dispense_id FOR UPDATE;
 IF NOT FOUND OR d.quantity <> NEW.quantity THEN RAISE EXCEPTION 'handover quantity must equal the reserved quantity' USING ERRCODE = '23514'; END IF;
 IF NEW.source = 'NORMAL' THEN
  IF d.stop_requested THEN RAISE EXCEPTION 'handover is refused after a stop request' USING ERRCODE = '23514'; END IF;
  IF NOT EXISTS(SELECT 1 FROM medicuria_pharmacy.release_decisions r
    WHERE r.cell_id = NEW.cell_id AND r.facility_id = NEW.facility_id AND r.dispense_id = NEW.dispense_id AND r.outcome = 'AUTHORIZED') THEN
   RAISE EXCEPTION 'handover needs a durable AUTHORIZED release decision' USING ERRCODE = '23514';
  END IF;
  IF NEW.witness_id IS NULL AND (d.witness_required OR EXISTS(SELECT 1 FROM medicuria_pharmacy.governed_config_versions c
    WHERE c.cell_id = d.cell_id AND c.facility_id = d.facility_id AND c.config_id = d.control_config_id AND c.body->>'controlled' = 'true')) THEN
   RAISE EXCEPTION 'this product requires an independent witness' USING ERRCODE = '23514';
  END IF;
  IF NEW.witness_id IS NOT NULL AND NEW.witness_proof_hash IS NULL THEN RAISE EXCEPTION 'the witness has not confirmed' USING ERRCODE = '23514'; END IF;
  -- The row lock orders a recall and a handover of the same batch: one of them is always first.
  SELECT b.status, b.expiry_date INTO b_status, b_expiry FROM medicuria_pharmacy.batches b
   WHERE b.cell_id = NEW.cell_id AND b.facility_id = NEW.facility_id AND b.batch_id = d.batch_id FOR SHARE;
  IF b_status IS DISTINCT FROM 'ACTIVE' THEN RAISE EXCEPTION 'handover is refused: the batch is not in use' USING ERRCODE = '23514'; END IF;
  IF b_expiry <= (now() AT TIME ZONE 'UTC' - interval '12 hours')::date THEN RAISE EXCEPTION 'handover is refused: the batch has expired' USING ERRCODE = '23514'; END IF;
 END IF;
 RETURN NEW;
END $f$;

-- NOT VALID: checked on every new or changed row, not on what is stored. RETIRED and REJECTED are left out, so an old rule can still be taken out of use.
ALTER TABLE medicuria_pharmacy.governed_config_versions ADD CONSTRAINT product_control_controlled_has_witness
 CHECK (kind <> 'PRODUCT_CONTROL' OR status NOT IN ('PROPOSED','ACTIVE') OR body->>'controlled' IS DISTINCT FROM 'true' OR body->>'witnessRequired' IS NOT DISTINCT FROM 'true') NOT VALID;

COMMIT;
