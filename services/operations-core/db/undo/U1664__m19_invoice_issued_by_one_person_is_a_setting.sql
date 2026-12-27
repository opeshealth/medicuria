-- MEDICURIA U1664 (operations-core) - takes V1664 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when one person drafted and issued an invoice: the earlier check refuses every later change of such an invoice, a payment included.
-- Afterwards an invoice always needs another person again, as V121 asks. Lost: the stamp; the audit records stay.
-- The migrator's list (medicuria_migrator.applied) still names V1664 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.m19_invoices IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.m19_invoices WHERE issued_by=drafted_by) THEN RAISE EXCEPTION 'one person issued an invoice: keep V1664'; END IF;
END $u$;
DROP TRIGGER a_m19_invoice_person_rule ON medicuria_operations.m19_invoices;
DROP FUNCTION medicuria_operations.m19_invoice_person_rule();
ALTER TABLE medicuria_operations.m19_invoices DROP CONSTRAINT m19_inv_independent_issue;
ALTER TABLE medicuria_operations.m19_invoices ADD CONSTRAINT m19_inv_independent_issue CHECK(issued_by IS NULL OR issued_by<>drafted_by),DROP COLUMN single_person_allowed;
COMMIT;
