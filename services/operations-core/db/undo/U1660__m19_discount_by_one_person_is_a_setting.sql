-- MEDICURIA U1660 (operations-core) - takes V1660 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when one person asked for (or recorded the charge of) a discount and decided it: the earlier checks refuse every later change of such a charge.
-- Afterwards a discount always needs another person again, as V444 asks. Lost: the two stamps; the audit records stay.
-- The migrator's list (medicuria_migrator.applied) still names V1660 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.m19_charges IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.m19_charges WHERE discount_decided_by IN(discount_requested_by,created_by) OR (discount_minor>0 AND discount_approved_by=created_by)) THEN
  RAISE EXCEPTION 'one person decided a discount: keep V1660'; END IF;
END $u$;
DROP TRIGGER a_m19_discount_person_rule ON medicuria_operations.m19_charges;
DROP FUNCTION medicuria_operations.m19_discount_person_rule();
ALTER TABLE medicuria_operations.m19_charges DROP CONSTRAINT m19_charge_discount,DROP CONSTRAINT m19_charge_discount_independent;
ALTER TABLE medicuria_operations.m19_charges
 ADD CONSTRAINT m19_charge_discount CHECK(discount_minor=0 OR (discount_basis_ref IS NOT NULL AND length(btrim(discount_basis_ref))>0
   AND discount_approved_by IS NOT NULL AND discount_approved_by<>created_by)),
 ADD CONSTRAINT m19_charge_discount_independent CHECK(
  discount_decided_by IS NULL OR (discount_decided_by<>discount_requested_by AND discount_decided_by<>created_by)),
 DROP COLUMN discount_single_person_allowed,DROP COLUMN discount_applied_single_allowed;
CREATE OR REPLACE FUNCTION medicuria_operations.m19_charge_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','version','invoice_id','posted_by','posted_at','reversed_by','reversed_at','reverse_reason'];
 disc text[]:=ARRAY['discount_minor','discount_basis_ref','discount_approved_by','net_minor','tax_minor'];
 req text[]:=ARRAY['discount_request_status','discount_requested_minor','discount_request_basis','discount_requested_by','discount_requested_at',
  'discount_decided_by','discount_decided_at','discount_decision_note'];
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
COMMIT;
