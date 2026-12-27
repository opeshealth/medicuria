-- MEDICURIA V1720 (M22, additive): whether a stock count needs a second person is the hospital's choice.
--  * Until now the person who counted could never check or sign the count (V011, V524), so a store with one keeper could not finish a count.
--  * Setting M22 stock_count_needs_second_person (ships 1, as before). 0: the person who counted may, with the right to decide adjustments.
--  * Signing posts the difference as an adjustment. That adjustment follows the signature of its count; every other adjustment keeps its own setting (V1662).
-- The rule in force is stamped on the row at the decision, always from the setting and never from what the writer sent; the check reads the stamp.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V1326 (hospital_setting). Undo: U1720.
BEGIN;
ALTER TABLE medicuria_operations.stock_counts
 ADD COLUMN review_single_person_allowed boolean NOT NULL DEFAULT false,
 ADD COLUMN sign_single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.stock_counts.review_single_person_allowed IS 'M22 stock_count_needs_second_person was 0 when the count was checked';
COMMENT ON COLUMN medicuria_operations.stock_counts.sign_single_person_allowed IS 'M22 stock_count_needs_second_person was 0 when the count was signed';

-- Runs before stock_count_review_guard (triggers of one kind run in the order of their names).
CREATE FUNCTION medicuria_operations.stock_count_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.review_single_person_allowed:=false; NEW.sign_single_person_allowed:=false; RETURN NEW; END IF;
 NEW.review_single_person_allowed:=OLD.review_single_person_allowed;
 NEW.sign_single_person_allowed:=OLD.sign_single_person_allowed;
 IF OLD.state='PENDING' AND NEW.state<>'PENDING' THEN
  NEW.review_single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','stock_count_needs_second_person',1)=0;
 END IF;
 IF OLD.signed_by IS NULL AND NEW.signed_by IS NOT NULL THEN
  NEW.sign_single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','stock_count_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_count_person_rule() FROM PUBLIC;
CREATE TRIGGER a_stock_count_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.stock_counts
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_count_person_rule();

-- The guard of V524, reading the stamps.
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
  IF NEW.reviewed_by=OLD.requested_by AND NOT NEW.review_single_person_allowed THEN RAISE EXCEPTION 'invalid_count_review'; END IF;
  RETURN NEW;
 END IF;
 -- Sign-off only: state, reviewers and quantities unchanged, first signature by another person.
 IF OLD.state=NEW.state
    AND OLD.reviewed_by IS NOT DISTINCT FROM NEW.reviewed_by
    AND OLD.reviewed_at IS NOT DISTINCT FROM NEW.reviewed_at
    AND OLD.signed_by IS NULL AND NEW.signed_by IS NOT NULL
    AND NEW.signed_at IS NOT NULL AND (NEW.signed_by<>OLD.requested_by OR NEW.sign_single_person_allowed)
 THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'invalid_count_review';
END $$;

-- The checks of V011 (it gave no name) and V524.
DO $do$
DECLARE n text; part text;
BEGIN
 FOREACH part IN ARRAY ARRAY['(reviewed_by <> requested_by)','(signed_by <> requested_by)'] LOOP
  SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid='medicuria_operations.stock_counts'::regclass AND contype='c' AND position(part IN pg_get_constraintdef(oid))>0;
  EXECUTE format('ALTER TABLE medicuria_operations.stock_counts DROP CONSTRAINT %I',n);
 END LOOP;
END $do$;
ALTER TABLE medicuria_operations.stock_counts
 ADD CONSTRAINT stock_counts_review_shape CHECK((reviewed_by IS NULL AND reviewed_at IS NULL AND state='PENDING')
  OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND state<>'PENDING' AND (reviewed_by<>requested_by OR review_single_person_allowed))),
 ADD CONSTRAINT stock_counts_sign_consistency CHECK((signed_by IS NULL AND signed_at IS NULL)
  OR (signed_by IS NOT NULL AND signed_at IS NOT NULL AND (signed_by<>requested_by OR sign_single_person_allowed)));

-- The rule of V1662, and the difference posted by the signature of a count.
CREATE OR REPLACE FUNCTION medicuria_operations.stock_adjustment_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.state='PENDING' AND NEW.state IN('APPROVED','REJECTED') THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','adjustment_needs_second_person',1)=0
   OR (NEW.count_id IS NOT NULL AND NEW.reason_code='COUNT_VARIANCE' AND EXISTS(SELECT 1 FROM medicuria_operations.stock_counts c WHERE c.count_id=NEW.count_id
    AND c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.sign_single_person_allowed AND c.requested_by=NEW.requested_by AND c.signed_by=NEW.reviewed_by
    AND c.signed_at<=NEW.requested_at));
 END IF;
 RETURN NEW;
END $f$;
COMMIT;
