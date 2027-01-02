-- MEDICURIA U1992 - takes V1992 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Imported payments and the lines that say who opened them must not be lost: with one of them this file stops and changes nothing.
BEGIN;
LOCK TABLE medicuria_operations.m19_former_payments,medicuria_operations.m19_bill_reads IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.m19_former_payments) OR EXISTS(SELECT 1 FROM medicuria_operations.m19_bill_reads WHERE opened='FORMER_PAYMENTS') THEN
  RAISE EXCEPTION 'former payments are held or were opened: keep V1992';
 END IF;
END $u$;
DROP TABLE medicuria_operations.m19_former_payments;
DROP FUNCTION medicuria_operations.m19_former_payments_unchangeable();
ALTER TABLE medicuria_operations.m19_bill_reads DROP CONSTRAINT m19_bill_reads_opened_check;
ALTER TABLE medicuria_operations.m19_bill_reads ADD CONSTRAINT m19_bill_reads_opened_check CHECK(opened IN('INVOICE','ACCOUNT','PRINTED_COPY'));
COMMIT;
