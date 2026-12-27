-- MEDICURIA V1721 (M22, additive): whether a donation, a loan and a disposal need a second person is the hospital's choice.
--  * Until now the person who recorded one could never decide it, nor could the person who approved a disposal complete it (V520 and the service).
--  * Setting M22 stock_exit_needs_second_person (ships 1, as before). 0: one person may, with the right to each step.
--  * Donations and loans had this rule in the service only; the database now checks it too. NOT VALID: stored rows are not read again.
--  * Medicines are not kept here (V027); the witness of a controlled drug is a rule of the pharmacy and is not touched.
-- The rule in force is stamped on the row at the decision, always from the setting and never from what the writer sent; the check reads the stamp.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V1326 (hospital_setting). Undo: U1721.
BEGIN;
ALTER TABLE medicuria_operations.stock_donations
 ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_operations.stock_loans
 ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_operations.stock_disposals
 ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false,
 ADD COLUMN completion_single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.stock_donations.single_person_allowed IS 'M22 stock_exit_needs_second_person was 0 at this step';
COMMENT ON COLUMN medicuria_operations.stock_loans.single_person_allowed IS 'M22 stock_exit_needs_second_person was 0 at this step';
COMMENT ON COLUMN medicuria_operations.stock_disposals.single_person_allowed IS 'M22 stock_exit_needs_second_person was 0 when the disposal was allowed or refused';
COMMENT ON COLUMN medicuria_operations.stock_disposals.completion_single_person_allowed IS 'M22 stock_exit_needs_second_person was 0 when the disposal was completed';
CREATE FUNCTION medicuria_operations.stock_donation_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.status='RECEIVED' AND NEW.status<>'RECEIVED' THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','stock_exit_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_donation_person_rule() FROM PUBLIC;
CREATE TRIGGER a_stock_donation_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.stock_donations
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_donation_person_rule();
CREATE FUNCTION medicuria_operations.stock_loan_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.status='PENDING_APPROVAL' AND NEW.status='OPEN' THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','stock_exit_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_loan_person_rule() FROM PUBLIC;
CREATE TRIGGER a_stock_loan_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.stock_loans
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_loan_person_rule();
CREATE FUNCTION medicuria_operations.stock_disposal_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; NEW.completion_single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 NEW.completion_single_person_allowed:=OLD.completion_single_person_allowed;
 IF OLD.status='REQUESTED' AND NEW.status<>'REQUESTED' THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','stock_exit_needs_second_person',1)=0;
 END IF;
 IF OLD.status<>'COMPLETED' AND NEW.status='COMPLETED' THEN
  NEW.completion_single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','stock_exit_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_disposal_person_rule() FROM PUBLIC;
CREATE TRIGGER a_stock_disposal_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.stock_disposals
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_disposal_person_rule();
-- V520 gave these checks no name.
DO $do$
DECLARE n text; part text;
BEGIN
 FOREACH part IN ARRAY ARRAY['(approved_by <> requested_by)','(completed_by <> approved_by)'] LOOP
  SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid='medicuria_operations.stock_disposals'::regclass AND contype='c' AND position(part IN pg_get_constraintdef(oid))>0;
  EXECUTE format('ALTER TABLE medicuria_operations.stock_disposals DROP CONSTRAINT %I',n);
 END LOOP;
END $do$;
ALTER TABLE medicuria_operations.stock_disposals
 ADD CONSTRAINT stock_disposals_other_person CHECK(approved_by IS NULL OR approved_by<>requested_by OR single_person_allowed),
 ADD CONSTRAINT stock_disposals_completion CHECK(status<>'COMPLETED' OR (completed_by IS NOT NULL AND certificate_ref IS NOT NULL
  AND (completed_by<>approved_by OR completion_single_person_allowed)));
ALTER TABLE medicuria_operations.stock_donations
 ADD CONSTRAINT stock_donations_other_person CHECK(decided_by IS NULL OR decided_by<>received_by OR single_person_allowed) NOT VALID;
ALTER TABLE medicuria_operations.stock_loans
 ADD CONSTRAINT stock_loans_other_person CHECK(approved_by IS NULL OR approved_by<>requested_by OR single_person_allowed) NOT VALID;
COMMIT;
