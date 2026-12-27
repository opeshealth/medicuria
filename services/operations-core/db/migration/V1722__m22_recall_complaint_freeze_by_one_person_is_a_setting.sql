-- MEDICURIA V1722 (M22, additive): whether closing a recall, a quarantine, a quality complaint or a count freeze needs a second person is the hospital's choice.
--  * Until now the person who opened one could never close it (V520, V524 and the service): in a store with one keeper a freeze stopped every movement for good.
--  * Setting M22 stock_hold_needs_second_person (ships 1, as before). 0: the same person may, with the right to correct stock (a freeze: to count).
--  * A temperature excursion is never closed by the person who reported it, whatever the setting says: its stamp stays false.
--  * Recalls had this rule in the service only; the database now checks it too. NOT VALID: stored rows are not read again.
-- The rule in force is stamped on the row at the decision, always from the setting and never from what the writer sent; the check reads the stamp.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V1326 (hospital_setting). Undo: U1722.
BEGIN;
ALTER TABLE medicuria_operations.stock_recalls
 ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_operations.stock_quality_complaints
 ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_operations.stock_count_freezes
 ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.stock_recalls.single_person_allowed IS 'M22 stock_hold_needs_second_person was 0 when it was closed';
COMMENT ON COLUMN medicuria_operations.stock_quality_complaints.single_person_allowed IS 'M22 stock_hold_needs_second_person was 0 when it was closed';
COMMENT ON COLUMN medicuria_operations.stock_count_freezes.single_person_allowed IS 'M22 stock_hold_needs_second_person was 0 when it was closed';
CREATE FUNCTION medicuria_operations.stock_recall_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.status='OPEN' AND NEW.status='CLOSED' AND NEW.kind<>'EXCURSION' THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','stock_hold_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_recall_person_rule() FROM PUBLIC;
CREATE TRIGGER a_stock_recall_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.stock_recalls
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_recall_person_rule();
CREATE FUNCTION medicuria_operations.stock_complaint_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.status<>'CLOSED' AND NEW.status='CLOSED' THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','stock_hold_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_complaint_person_rule() FROM PUBLIC;
CREATE TRIGGER a_stock_complaint_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.stock_quality_complaints
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_complaint_person_rule();
CREATE FUNCTION medicuria_operations.stock_freeze_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.ended_by IS NULL AND NEW.ended_by IS NOT NULL THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','stock_hold_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_freeze_person_rule() FROM PUBLIC;
CREATE TRIGGER a_stock_freeze_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.stock_count_freezes
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_freeze_person_rule();
-- V520 and V524 gave these checks no name.
DO $do$
DECLARE n text; part text;
BEGIN
 FOREACH part IN ARRAY ARRAY['(closed_by <> created_by)'] LOOP
  SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid='medicuria_operations.stock_quality_complaints'::regclass AND contype='c' AND position(part IN pg_get_constraintdef(oid))>0;
  EXECUTE format('ALTER TABLE medicuria_operations.stock_quality_complaints DROP CONSTRAINT %I',n);
 END LOOP;
END $do$;
DO $do$
DECLARE n text; part text;
BEGIN
 FOREACH part IN ARRAY ARRAY['(ended_by <> started_by)'] LOOP
  SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid='medicuria_operations.stock_count_freezes'::regclass AND contype='c' AND position(part IN pg_get_constraintdef(oid))>0;
  EXECUTE format('ALTER TABLE medicuria_operations.stock_count_freezes DROP CONSTRAINT %I',n);
 END LOOP;
END $do$;
ALTER TABLE medicuria_operations.stock_quality_complaints
 ADD CONSTRAINT stock_quality_complaints_closed CHECK(status<>'CLOSED' OR (closed_by IS NOT NULL AND closed_at IS NOT NULL
  AND (closed_by<>created_by OR single_person_allowed)));
ALTER TABLE medicuria_operations.stock_count_freezes
 ADD CONSTRAINT stock_count_freezes_ended CHECK((ended_by IS NULL AND ended_at IS NULL)
  OR (ended_by IS NOT NULL AND ended_at IS NOT NULL AND (ended_by<>started_by OR single_person_allowed)));
ALTER TABLE medicuria_operations.stock_recalls
 ADD CONSTRAINT stock_recalls_other_person CHECK(closed_by IS NULL OR closed_by<>started_by OR single_person_allowed) NOT VALID;
COMMIT;
