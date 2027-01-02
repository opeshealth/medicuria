-- Undo of V1880. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when a closed shift was banked, when a month was opened again, or when a step of a month is recorded: those rows are the only record
-- of who did it, and a month opened again would be locked for good by the earlier guard. A hospital in that case keeps V1880; the earlier
-- service runs with it in place, except that it can no longer lock a month (the lock needs its step).
-- The migrator's list (medicuria_migrator.applied) still names V1880 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
LOCK TABLE medicuria_operations.m19_expenses, medicuria_operations.m19_treasury_transfers, medicuria_operations.m19_ledger_periods,
 medicuria_operations.m19_period_lock_steps IN ACCESS EXCLUSIVE MODE;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.m19_treasury_transfers WHERE banked_shift_id IS NOT NULL) THEN RAISE EXCEPTION 'a closed shift was banked: keep V1880'; END IF;
 IF EXISTS(SELECT 1 FROM medicuria_operations.m19_period_lock_steps) THEN RAISE EXCEPTION 'steps of a month are recorded: keep V1880'; END IF;
 IF EXISTS(SELECT 1 FROM medicuria_operations.m19_ledger_periods WHERE reopened_at IS NOT NULL OR lock_step_id IS NOT NULL) THEN RAISE EXCEPTION 'a month was locked or opened again with a step: keep V1880'; END IF;
END $u$;
-- The guard of V514 again.
DROP TRIGGER m19_ledger_period_guard ON medicuria_operations.m19_ledger_periods;
CREATE OR REPLACE FUNCTION medicuria_operations.m19_ledger_period_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 RAISE EXCEPTION 'm19_ledger_period_locked_forever' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m19_ledger_period_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_ledger_periods
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_ledger_period_guard();
REVOKE UPDATE ON medicuria_operations.m19_ledger_periods FROM medicuria_operations_runtime;
ALTER TABLE medicuria_operations.m19_ledger_periods
 DROP CONSTRAINT m19_period_reopened_shape,
 DROP COLUMN lock_step_id,DROP COLUMN reopened_by,DROP COLUMN reopened_at,DROP COLUMN reopen_step_id;
DROP TABLE medicuria_operations.m19_period_lock_steps;
DROP FUNCTION medicuria_operations.m19_period_lock_step_guard();

DROP TRIGGER m19_banked_shift_check ON medicuria_operations.m19_treasury_transfers;
DROP FUNCTION medicuria_operations.m19_banked_shift_check();
DROP INDEX medicuria_operations.m19_transfers_banked_once;
ALTER TABLE medicuria_operations.m19_treasury_transfers
 DROP CONSTRAINT m19_transfer_one_shift,DROP CONSTRAINT m19_transfer_banked_shift,DROP COLUMN banked_shift_id;

DROP TRIGGER z_m19_expense_payer_rule ON medicuria_operations.m19_expenses;
DROP FUNCTION medicuria_operations.m19_expense_payer_rule();
ALTER TABLE medicuria_operations.m19_expenses DROP CONSTRAINT m19_expense_payer_is_another,DROP COLUMN payer_single_person_allowed;
COMMIT;
