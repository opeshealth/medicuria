-- MEDICURIA V442 (M19, additive): a cashier hands the drawer over for close-out before an independent approver counts it.
-- OPEN -> SUBMITTED (the cashier who owns the drawer; no cash moves in or out of a SUBMITTED drawer because the V150 drawer check accepts
-- only OPEN) -> CLOSED (a different person counts the cash; V122 m19_shift_independent_close still applies). OPEN -> CLOSED stays allowed
-- so a supervisor can still close an abandoned drawer. Existing rows are not rewritten.
BEGIN;
ALTER TABLE medicuria_operations.m19_shifts
 ADD COLUMN submitted_by uuid,
 ADD COLUMN submitted_at timestamptz,
 ALTER COLUMN status TYPE varchar(10);
ALTER TABLE medicuria_operations.m19_shifts
 DROP CONSTRAINT m19_shifts_status_check,
 ADD CONSTRAINT m19_shifts_status_check CHECK(status IN('OPEN','SUBMITTED','CLOSED')),
 ADD CONSTRAINT m19_shift_submitted_shape CHECK((submitted_at IS NULL)=(submitted_by IS NULL) AND (status<>'SUBMITTED' OR submitted_at IS NOT NULL)),
 ADD CONSTRAINT m19_shift_submitted_by_cashier CHECK(submitted_by IS NULL OR submitted_by=cashier_id);

CREATE OR REPLACE FUNCTION medicuria_operations.m19_shift_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','version','counted_cash_minor','expected_cash_minor','variance_minor','variance_reason','closed_by','closed_at','submitted_by','submitted_at'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_shift_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) OR NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'm19_shift_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.submitted_at IS NOT NULL AND (NEW.submitted_at IS DISTINCT FROM OLD.submitted_at OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by) THEN
  RAISE EXCEPTION 'm19_shift_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='OPEN' AND NEW.status='SUBMITTED' AND NEW.closed_at IS NULL AND NEW.counted_cash_minor IS NULL THEN RETURN NEW; END IF;
 IF OLD.status IN('OPEN','SUBMITTED') AND NEW.status='CLOSED' THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_shift_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;
COMMIT;
