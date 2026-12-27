-- MEDICURIA V1729 (M22, additive): whether a closed month of the stores is signed by a second person is the hospital's choice (owner decision, 27 December 2026).
--  * Until now the person who closed a month could never sign it (V520 and the service), so a store with one keeper could not hand its journal to finance.
--  * Setting M22 stock_month_needs_second_person (ships 1, as before). 0: the same person may, with the right to correct stock.
--  * Whether a journal waits for the signature at all stays its own setting (stores_journal_requires_signed_period).
-- The setting asks for a second person by its name, so switching it off takes a reason and another person (V1666).
-- The rule in force is stamped on the row, always from the setting and never from what the writer sent; the check reads the stamp.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V1326 (hospital_setting). Undo: U1729.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_operations.stock_periods
 ADD COLUMN sign_single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.stock_periods.sign_single_person_allowed IS 'M22 stock_month_needs_second_person was 0 when the month was signed';
CREATE FUNCTION medicuria_operations.stock_month_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.sign_single_person_allowed:=false; RETURN NEW; END IF;
 NEW.sign_single_person_allowed:=OLD.sign_single_person_allowed;
 IF NEW.signed_by IS DISTINCT FROM OLD.signed_by THEN
  NEW.sign_single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','stock_month_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_month_person_rule() FROM PUBLIC;
CREATE TRIGGER a_stock_month_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.stock_periods
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_month_person_rule();
-- V520 gave this check no name.
DO $do$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid='medicuria_operations.stock_periods'::regclass AND contype='c' AND position('(signed_by <> closed_by)' IN pg_get_constraintdef(oid))>0;
 EXECUTE format('ALTER TABLE medicuria_operations.stock_periods DROP CONSTRAINT %I',n);
END $do$;
ALTER TABLE medicuria_operations.stock_periods
 ADD CONSTRAINT stock_periods_signed_by_other CHECK(signed_by IS NULL OR signed_by<>closed_by OR sign_single_person_allowed);
COMMIT;
