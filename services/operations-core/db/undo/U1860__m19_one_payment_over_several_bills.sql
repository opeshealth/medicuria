-- Undo of V1860. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when a payment over several bills was taken: a payment is only ever added to, and dropping the group would erase what the patient's
-- receipt says. A hospital that took such a payment keeps V1860; the earlier service runs with it in place (it never names the group).
-- The migrator's list (medicuria_migrator.applied) still names V1860 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
LOCK TABLE medicuria_operations.m19_payments, medicuria_operations.m19_payment_groups IN ACCESS EXCLUSIVE MODE;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.m19_payment_groups) THEN RAISE EXCEPTION 'payments over several bills were taken: keep V1860'; END IF;
END $u$;
DROP TRIGGER m19_payment_transaction_number ON medicuria_operations.m19_payments;
CREATE TRIGGER m19_payment_transaction_number BEFORE INSERT ON medicuria_operations.m19_payments
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_transaction_number_guard();
DROP FUNCTION medicuria_operations.m19_payment_transaction_number_guard();
DROP TRIGGER m19_payment_group_member ON medicuria_operations.m19_payments;
DROP FUNCTION medicuria_operations.m19_payment_group_member();
DROP INDEX medicuria_operations.m19_payments_group;
ALTER TABLE medicuria_operations.m19_payments DROP CONSTRAINT m19_payments_group_fk;
ALTER TABLE medicuria_operations.m19_payments DROP COLUMN group_id;
DROP TABLE medicuria_operations.m19_payment_groups;
DROP FUNCTION medicuria_operations.m19_payment_group_whole();
COMMIT;
