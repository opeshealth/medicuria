-- MEDICURIA V1664 (M19, additive): whether an invoice is issued by another person than the one who drafted it is the hospital's choice.
--  * Until now the person who drafted an invoice could never issue it (V121). Setting M19 invoice_issue_needs_second_person (ships 1, as before).
--    0: the person who drafted it may also issue it, when they hold the right to issue.
--  * The rule in force is stamped on the invoice when it is issued, always from the setting and never from what the writer sent; the check reads it.
--  * An issued invoice stays as it is: its number, its amounts and who issued it never change. Credit notes, refunds and payments keep their own rules.
-- The earlier service keeps working: it refuses the same person in every case. Stored invoices are not changed. Needs V1326 (hospital_setting). Undo: U1664.
BEGIN;
ALTER TABLE medicuria_operations.m19_invoices ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m19_invoices.single_person_allowed IS 'M19 invoice_issue_needs_second_person was 0 when the invoice was issued';
-- Runs before the invoice guard (triggers of one kind run in the order of their names).
CREATE FUNCTION medicuria_operations.m19_invoice_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.issued_by IS NULL AND NEW.issued_by IS NOT NULL THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M19','invoice_issue_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_invoice_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m19_invoice_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m19_invoices
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_invoice_person_rule();
ALTER TABLE medicuria_operations.m19_invoices DROP CONSTRAINT m19_inv_independent_issue;
ALTER TABLE medicuria_operations.m19_invoices ADD CONSTRAINT m19_inv_independent_issue CHECK(issued_by IS NULL OR issued_by<>drafted_by OR single_person_allowed);
COMMIT;
