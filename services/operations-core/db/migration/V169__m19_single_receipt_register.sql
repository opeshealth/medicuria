-- M19 V169: P11 (m19_print_documents) is the only receipt issuance and reprint register (product-owner decision 11, 2026-12-03).
-- The former cashier counter lives in immutable audit rows (RECEIPT/PRINTED). They stay as history and are carried over:
-- the next P11 copy of a receipt continues after them, and no new one can be written.
BEGIN;
ALTER TABLE medicuria_operations.m19_print_documents ADD COLUMN official boolean NOT NULL DEFAULT true;
ALTER TABLE medicuria_operations.m19_print_documents ALTER COLUMN template_id DROP NOT NULL;
-- only a receipt may print without an approved template, and then it is never official
ALTER TABLE medicuria_operations.m19_print_documents ADD CONSTRAINT m19_pd_official
 CHECK(official=(template_id IS NOT NULL) AND (official OR doc_code='P11'));

CREATE FUNCTION medicuria_operations.m19_receipt_register_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE carried bigint; printed bigint;
BEGIN
 IF NEW.doc_code<>'P11' THEN RETURN NEW; END IF;
 SELECT count(*) INTO carried FROM medicuria_operations.m19_audit_events WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND entity_type='RECEIPT' AND entity_id=NEW.source_id AND action='PRINTED';
 -- P11 copies numbered before this migration did not count the cashier's prints, so continue after the higher of sum and last number
 SELECT GREATEST(count(*)+carried,COALESCE(max(copy_no),0)) INTO printed FROM medicuria_operations.m19_print_documents
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND doc_code='P11' AND source_type='PAYMENT' AND source_id=NEW.source_id;
 IF NEW.copy_no<>printed+1 THEN RAISE EXCEPTION 'm19_receipt_copy_sequence' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_receipt_register BEFORE INSERT ON medicuria_operations.m19_print_documents
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_receipt_register_guard();

CREATE FUNCTION medicuria_operations.m19_no_second_receipt_register() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 RAISE EXCEPTION 'm19_receipt_register_is_p11' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m19_no_second_receipt_register BEFORE INSERT ON medicuria_operations.m19_audit_events
 FOR EACH ROW WHEN (NEW.entity_type='RECEIPT' AND NEW.action='PRINTED') EXECUTE FUNCTION medicuria_operations.m19_no_second_receipt_register();
COMMIT;
