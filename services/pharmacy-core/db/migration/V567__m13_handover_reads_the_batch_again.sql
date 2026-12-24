-- MEDICURIA M13 V567 (additive): a medicine leaves the pharmacy only from a batch that may still be used. The reservation picks an active batch
-- that is not expired; days can pass before the medicine is given, so the handover reads the batch again.
-- The body is V005's, with the batch check added for a NORMAL handover. A RECONCILIATION records what already happened and is not refused.
-- The service compares the expiry with the hospital's own calendar day and answers in words (batch_expired, batch_recalled, batch_quarantined).
-- The database does not know the hospital's time zone, so it refuses a date that has passed everywhere on earth; it never refuses what the
-- service would accept. Checked on new handovers only: nothing already recorded is read or changed.
BEGIN;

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
  IF d.witness_required AND NEW.witness_id IS NULL THEN RAISE EXCEPTION 'this product requires an independent witness' USING ERRCODE = '23514'; END IF;
  -- The row lock orders a recall and a handover of the same batch: one of them is always first.
  SELECT b.status, b.expiry_date INTO b_status, b_expiry FROM medicuria_pharmacy.batches b
   WHERE b.cell_id = NEW.cell_id AND b.facility_id = NEW.facility_id AND b.batch_id = d.batch_id FOR SHARE;
  IF b_status IS DISTINCT FROM 'ACTIVE' THEN RAISE EXCEPTION 'handover is refused: the batch is not in use' USING ERRCODE = '23514'; END IF;
  IF b_expiry <= (now() AT TIME ZONE 'UTC' - interval '12 hours')::date THEN RAISE EXCEPTION 'handover is refused: the batch has expired' USING ERRCODE = '23514'; END IF;
 END IF;
 RETURN NEW;
END $f$;

COMMIT;
