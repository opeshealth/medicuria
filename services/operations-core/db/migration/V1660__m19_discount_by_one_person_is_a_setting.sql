-- MEDICURIA V1660 (M19, additive): whether a discount needs a second person is the hospital's choice.
--  * Until now neither the person who asked nor the one who recorded the charge could decide it (V444), so a hospital with one person at the billing
--    office could give no discount. Setting M19 discount_needs_second_person (ships 1, as before). 0: the same person may, with the right to approve discounts.
--  * The rule in force is stamped on the charge at the decision, always from the setting and never from what the writer sent; the checks read the stamp.
--    There are two stamps: a later request that is refused must not touch the discount that was applied before it.
--  * Refunds and supplier payments are not touched: they always need another person.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V1326 (hospital_setting). Undo: U1660.
BEGIN;
ALTER TABLE medicuria_operations.m19_charges
 ADD COLUMN discount_single_person_allowed boolean NOT NULL DEFAULT false,
 ADD COLUMN discount_applied_single_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m19_charges.discount_single_person_allowed IS 'M19 discount_needs_second_person was 0 when the latest request was decided';
COMMENT ON COLUMN medicuria_operations.m19_charges.discount_applied_single_allowed IS 'M19 discount_needs_second_person was 0 when the discount in force was approved';

-- The guard of V1330 with the two stamps named among the columns a decision and an applied discount may write; nothing else changes.
CREATE OR REPLACE FUNCTION medicuria_operations.m19_charge_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','version','invoice_id','posted_by','posted_at','reversed_by','reversed_at','reverse_reason'];
 disc text[]:=ARRAY['discount_minor','discount_basis_ref','discount_approved_by','net_minor','tax_minor','discount_applied_single_allowed'];
 req text[]:=ARRAY['discount_request_status','discount_requested_minor','discount_request_basis','discount_requested_by','discount_requested_at',
  'discount_decided_by','discount_decided_at','discount_decision_note','discount_single_person_allowed'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_charge_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm19_charge_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='CALCULATED' AND NEW.status='CALCULATED' THEN
  IF (to_jsonb(NEW)-strip-disc-req) IS DISTINCT FROM (to_jsonb(OLD)-strip-disc-req) THEN
   RAISE EXCEPTION 'm19_charge_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
  -- request: only from no request (or a decided one) to PENDING, with the discount itself untouched
  IF NEW.discount_request_status='PENDING' AND OLD.discount_request_status IS DISTINCT FROM 'PENDING' THEN
   IF (to_jsonb(NEW)-strip-req) IS DISTINCT FROM (to_jsonb(OLD)-strip-req) OR NEW.discount_decided_by IS NOT NULL THEN
    RAISE EXCEPTION 'm19_charge_discount_request_invalid' USING ERRCODE='integrity_constraint_violation'; END IF;
   RETURN NEW;
  END IF;
  -- decision: PENDING to APPROVED (the requested amount and basis are applied unchanged) or REJECTED (the discount is untouched)
  IF OLD.discount_request_status='PENDING' AND NEW.discount_request_status IN('APPROVED','REJECTED') THEN
   IF NEW.discount_requested_minor IS DISTINCT FROM OLD.discount_requested_minor OR NEW.discount_request_basis IS DISTINCT FROM OLD.discount_request_basis
      OR NEW.discount_requested_by IS DISTINCT FROM OLD.discount_requested_by OR NEW.discount_requested_at IS DISTINCT FROM OLD.discount_requested_at THEN
    RAISE EXCEPTION 'm19_charge_discount_request_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
   IF NEW.discount_request_status='APPROVED' AND (NEW.discount_minor<>OLD.discount_requested_minor OR NEW.discount_basis_ref IS DISTINCT FROM OLD.discount_request_basis
      OR NEW.discount_approved_by IS DISTINCT FROM NEW.discount_decided_by) THEN
    RAISE EXCEPTION 'm19_charge_discount_not_as_requested' USING ERRCODE='integrity_constraint_violation'; END IF;
   IF NEW.discount_request_status='REJECTED' AND (to_jsonb(NEW)-strip-req) IS DISTINCT FROM (to_jsonb(OLD)-strip-req) THEN
    RAISE EXCEPTION 'm19_charge_discount_request_invalid' USING ERRCODE='integrity_constraint_violation'; END IF;
   RETURN NEW;
  END IF;
  -- nothing else may change a discount any more: no direct application without an approved request
  IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) THEN
   RAISE EXCEPTION 'm19_charge_discount_needs_request' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) THEN
  RAISE EXCEPTION 'm19_charge_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (OLD.status,NEW.status) IN(('CALCULATED','POSTED'),('POSTED','INVOICED'),('INVOICED','POSTED'),('POSTED','REVERSED'),('CALCULATED','REVERSED')) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_charge_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;

-- Runs before m19_charge_guard (triggers of one kind run in the order of their names).
CREATE FUNCTION medicuria_operations.m19_discount_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.discount_single_person_allowed:=false; NEW.discount_applied_single_allowed:=false; RETURN NEW; END IF;
 NEW.discount_single_person_allowed:=OLD.discount_single_person_allowed; NEW.discount_applied_single_allowed:=OLD.discount_applied_single_allowed;
 IF OLD.discount_request_status='PENDING' AND NEW.discount_request_status IN('APPROVED','REJECTED') THEN
  NEW.discount_single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M19','discount_needs_second_person',1)=0;
  IF NEW.discount_request_status='APPROVED' THEN NEW.discount_applied_single_allowed:=NEW.discount_single_person_allowed; END IF;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_discount_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m19_discount_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m19_charges
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_discount_person_rule();

ALTER TABLE medicuria_operations.m19_charges DROP CONSTRAINT m19_charge_discount,DROP CONSTRAINT m19_charge_discount_independent;
ALTER TABLE medicuria_operations.m19_charges
 ADD CONSTRAINT m19_charge_discount CHECK(discount_minor=0 OR (discount_basis_ref IS NOT NULL AND length(btrim(discount_basis_ref))>0
   AND discount_approved_by IS NOT NULL AND (discount_approved_by<>created_by OR discount_applied_single_allowed))),
 ADD CONSTRAINT m19_charge_discount_independent CHECK(
  discount_decided_by IS NULL OR (discount_decided_by<>discount_requested_by AND discount_decided_by<>created_by) OR discount_single_person_allowed);
COMMIT;
