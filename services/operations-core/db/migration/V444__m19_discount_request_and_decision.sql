-- MEDICURIA V444 (M19, additive): a discount is requested by one person and decided by another.
-- Before: the approver both chose the amount and applied it. Now: a billing clerk REQUESTS a discount (amount and basis) on a
-- CALCULATED charge; an independent approver APPROVES (the requested amount is applied unchanged) or REJECTS it. The approver may be
-- neither the requester nor the person who captured the charge. Existing rows (discounts applied before this version, which carry no
-- request) are not rewritten; every NEW non-zero discount must match an approved request.
BEGIN;
ALTER TABLE medicuria_operations.m19_charges
 ADD COLUMN discount_request_status varchar(10) CHECK(discount_request_status IN('PENDING','APPROVED','REJECTED')),
 ADD COLUMN discount_requested_minor bigint CHECK(discount_requested_minor IS NULL OR discount_requested_minor>0),
 ADD COLUMN discount_request_basis varchar(160),
 ADD COLUMN discount_requested_by uuid,
 ADD COLUMN discount_requested_at timestamptz,
 ADD COLUMN discount_decided_by uuid,
 ADD COLUMN discount_decided_at timestamptz,
 ADD COLUMN discount_decision_note varchar(240);
ALTER TABLE medicuria_operations.m19_charges
 ADD CONSTRAINT m19_charge_discount_request_shape CHECK(
  (discount_request_status IS NULL)=(discount_requested_by IS NULL)
  AND (discount_request_status IS NULL OR (discount_requested_minor IS NOT NULL AND discount_requested_at IS NOT NULL
       AND discount_request_basis IS NOT NULL AND length(btrim(discount_request_basis))>0))
  AND ((discount_request_status IN('APPROVED','REJECTED'))=(discount_decided_by IS NOT NULL AND discount_decided_at IS NOT NULL))),
 ADD CONSTRAINT m19_charge_discount_independent CHECK(
  discount_decided_by IS NULL OR (discount_decided_by<>discount_requested_by AND discount_decided_by<>created_by));

CREATE INDEX m19_charge_discount_pending ON medicuria_operations.m19_charges(cell_id,facility_id,discount_requested_at)
 WHERE discount_request_status='PENDING';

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
 IF (OLD.status,NEW.status) IN(('CALCULATED','POSTED'),('POSTED','INVOICED'),('INVOICED','POSTED'),('POSTED','REVERSED')) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_charge_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;
COMMIT;
