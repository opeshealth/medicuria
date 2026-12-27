-- MEDICURIA U1720 (operations-core) - takes V1720 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops while a record one person decided still waits for its next step: the earlier check would refuse that step.
-- Afterwards another person decides in every case again. Lost: the stamps; the records and their audit records stay.
-- NOT VALID: finished records one person decided while the setting allowed it are kept as they are; every new or changed row is checked.
-- The migrator's list (medicuria_migrator.applied) still names V1720 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.stock_counts IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.stock_counts WHERE state='REVIEWED' AND signed_by IS NULL AND reviewed_by=requested_by) THEN RAISE EXCEPTION 'a count one person checked still waits for its signature: keep V1720'; END IF;
END $u$;
CREATE OR REPLACE FUNCTION medicuria_operations.stock_adjustment_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.state='PENDING' AND NEW.state IN('APPROVED','REJECTED') THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','adjustment_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
DROP TRIGGER a_stock_count_person_rule ON medicuria_operations.stock_counts;
DROP FUNCTION medicuria_operations.stock_count_person_rule();
CREATE OR REPLACE FUNCTION medicuria_operations.guard_stock_count() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF (OLD.count_id,OLD.cell_id,OLD.facility_id,OLD.item_id,OLD.lot_code,OLD.bin_code,
     OLD.expected_on_hand,OLD.expected_reserved,OLD.counted_on_hand,OLD.stock_version,
     OLD.requested_by,OLD.command_id,OLD.requested_at)
 IS DISTINCT FROM
    (NEW.count_id,NEW.cell_id,NEW.facility_id,NEW.item_id,NEW.lot_code,NEW.bin_code,
     NEW.expected_on_hand,NEW.expected_reserved,NEW.counted_on_hand,NEW.stock_version,
     NEW.requested_by,NEW.command_id,NEW.requested_at)
 THEN RAISE EXCEPTION 'immutable_count_fields'; END IF;
 IF OLD.signed_by IS NOT NULL
    AND (OLD.signed_by,OLD.signed_at) IS DISTINCT FROM (NEW.signed_by,NEW.signed_at)
 THEN RAISE EXCEPTION 'immutable_count_signoff'; END IF;
 IF OLD.state='PENDING' AND NEW.state<>'PENDING' THEN
  IF NEW.reviewed_by=OLD.requested_by THEN RAISE EXCEPTION 'invalid_count_review'; END IF;
  RETURN NEW;
 END IF;
 -- Sign-off only: state, reviewers and quantities unchanged, first signature by another person.
 IF OLD.state=NEW.state
    AND OLD.reviewed_by IS NOT DISTINCT FROM NEW.reviewed_by
    AND OLD.reviewed_at IS NOT DISTINCT FROM NEW.reviewed_at
    AND OLD.signed_by IS NULL AND NEW.signed_by IS NOT NULL
    AND NEW.signed_at IS NOT NULL AND NEW.signed_by<>OLD.requested_by
 THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'invalid_count_review';
END $$;
ALTER TABLE medicuria_operations.stock_counts
 DROP CONSTRAINT stock_counts_review_shape,
 DROP CONSTRAINT stock_counts_sign_consistency;
ALTER TABLE medicuria_operations.stock_counts
 ADD CONSTRAINT stock_counts_other_reviewer CHECK((reviewed_by IS NULL AND reviewed_at IS NULL AND state='PENDING')
  OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND state<>'PENDING' AND reviewed_by<>requested_by)) NOT VALID,
 ADD CONSTRAINT stock_counts_sign_consistency CHECK((signed_by IS NULL AND signed_at IS NULL)
  OR (signed_by IS NOT NULL AND signed_at IS NOT NULL AND signed_by<>requested_by)) NOT VALID;
ALTER TABLE medicuria_operations.stock_counts
 DROP COLUMN review_single_person_allowed,
 DROP COLUMN sign_single_person_allowed;
COMMIT;
