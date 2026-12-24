-- Undo of V1552. Put the earlier service back first. Refuses while a payment is recorded: that history is not thrown away.
BEGIN;
DO $c$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_hr.final_settlement_payments) THEN RAISE EXCEPTION 'final_settlement_payments holds records: keep V1552'; END IF;
END $c$;
DROP TABLE medicuria_hr.final_settlement_payments;
DROP FUNCTION medicuria_hr.guard_settlement_payment();
COMMIT;
