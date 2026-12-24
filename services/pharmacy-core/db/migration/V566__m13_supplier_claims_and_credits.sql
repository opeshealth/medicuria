-- MEDICURIA M13 V566 (additive): the hand-off from the pharmacy to procurement for medicines sent back or found wrong (05-H10; drawn supplier
-- record, "Returns and claims" and "Record a claim").
--  supplier_claims:  what is wrong with a batch of one supplier. One person writes it, a different person approves it.
--  supplier_credits: what the supplier answered for an approved return or claim (credit note, replacement or nothing), written once by the person
--                    who follows it up, never by the person who proposed it. Append only. No amount is kept here: money stays in finance.
-- A return itself stays the approved ADJUST_OUT movement it already is; nothing here moves stock. Grants and policies are in R009.
BEGIN;

CREATE TABLE medicuria_pharmacy.supplier_claims(
 claim_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 batch_id uuid NOT NULL,
 supplier_ref varchar(120) NOT NULL CHECK(length(btrim(supplier_ref)) >= 1),
 what_is_wrong varchar(400) NOT NULL CHECK(length(btrim(what_is_wrong)) >= 3),
 status varchar(10) NOT NULL CHECK(status IN ('PROPOSED','APPROVED','REJECTED')),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid,
 decided_at timestamptz,
 decision_note varchar(400),
 row_version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(cell_id,facility_id,claim_id),
 FOREIGN KEY(cell_id,facility_id,batch_id) REFERENCES medicuria_pharmacy.batches(cell_id,facility_id,batch_id),
 CHECK(decided_by IS NULL OR decided_by <> proposed_by),
 CHECK((status = 'PROPOSED') = (decided_by IS NULL AND decided_at IS NULL)),
 CHECK(status <> 'REJECTED' OR decision_note IS NOT NULL)
);
CREATE INDEX supplier_claims_batch ON medicuria_pharmacy.supplier_claims(cell_id,facility_id,batch_id);
CREATE INDEX supplier_claims_recent ON medicuria_pharmacy.supplier_claims(cell_id,facility_id,proposed_at DESC);
CREATE FUNCTION medicuria_pharmacy.guard_supplier_claim() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'supplier claims are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.claim_id,NEW.cell_id,NEW.facility_id,NEW.batch_id,NEW.supplier_ref,NEW.what_is_wrong,NEW.proposed_by,NEW.proposed_at)
    IS DISTINCT FROM (OLD.claim_id,OLD.cell_id,OLD.facility_id,OLD.batch_id,OLD.supplier_ref,OLD.what_is_wrong,OLD.proposed_by,OLD.proposed_at) THEN
  RAISE EXCEPTION 'a claim, as written, is immutable' USING ERRCODE = '42501';
 END IF;
 IF OLD.status <> 'PROPOSED' OR NEW.status NOT IN ('APPROVED','REJECTED') THEN
  RAISE EXCEPTION 'invalid claim transition % -> %',OLD.status,NEW.status USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER supplier_claims_guard BEFORE UPDATE OR DELETE ON medicuria_pharmacy.supplier_claims
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_supplier_claim();

CREATE TABLE medicuria_pharmacy.supplier_credits(
 credit_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 movement_id uuid,
 claim_id uuid,
 outcome varchar(10) NOT NULL CHECK(outcome IN ('RECEIVED','REPLACED','WAIVED')),
 credit_note_ref varchar(160),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,credit_id),
 FOREIGN KEY(cell_id,facility_id,movement_id) REFERENCES medicuria_pharmacy.movement_requests(cell_id,facility_id,movement_id),
 FOREIGN KEY(cell_id,facility_id,claim_id) REFERENCES medicuria_pharmacy.supplier_claims(cell_id,facility_id,claim_id),
 CHECK((movement_id IS NULL) <> (claim_id IS NULL)),
 CHECK(outcome = 'WAIVED' OR length(btrim(coalesce(credit_note_ref,''))) >= 1)
);
CREATE UNIQUE INDEX supplier_credit_one_per_return ON medicuria_pharmacy.supplier_credits(cell_id,facility_id,movement_id);
CREATE UNIQUE INDEX supplier_credit_one_per_claim ON medicuria_pharmacy.supplier_credits(cell_id,facility_id,claim_id);
-- Only an approved return or claim can be answered, and never by the person who proposed it.
CREATE FUNCTION medicuria_pharmacy.guard_supplier_credit() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE proposer uuid;
BEGIN
 IF NEW.movement_id IS NOT NULL THEN
  SELECT r.proposed_by INTO proposer FROM medicuria_pharmacy.movement_requests r
   WHERE r.cell_id = NEW.cell_id AND r.facility_id = NEW.facility_id AND r.movement_id = NEW.movement_id AND r.status = 'APPROVED' AND r.movement_type = 'ADJUST_OUT';
 ELSE
  SELECT c.proposed_by INTO proposer FROM medicuria_pharmacy.supplier_claims c
   WHERE c.cell_id = NEW.cell_id AND c.facility_id = NEW.facility_id AND c.claim_id = NEW.claim_id AND c.status = 'APPROVED';
 END IF;
 IF proposer IS NULL THEN RAISE EXCEPTION 'a supplier answer needs an approved return or claim' USING ERRCODE = '23514'; END IF;
 IF proposer = NEW.recorded_by THEN RAISE EXCEPTION 'the proposer cannot record the supplier answer' USING ERRCODE = '42501'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER supplier_credits_guard BEFORE INSERT ON medicuria_pharmacy.supplier_credits
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_supplier_credit();
CREATE TRIGGER supplier_credits_append_only BEFORE UPDATE OR DELETE ON medicuria_pharmacy.supplier_credits
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.forbid_mutation();

DO $fence$
BEGIN
 IF to_regprocedure('medicuria_pharmacy_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_pharmacy_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
