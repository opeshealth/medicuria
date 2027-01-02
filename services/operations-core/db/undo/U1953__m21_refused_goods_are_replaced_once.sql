-- Undo of V1953. Run only after the earlier service runs again. No row changes; replacements already received stay.
BEGIN;
DROP TRIGGER m21_refused_goods_are_not_paid ON medicuria_operations.procurement_supplier_payments;
DROP FUNCTION medicuria_operations.m21_refused_goods_are_not_paid();
DROP FUNCTION medicuria_operations.m21_payment_limit(uuid,uuid,uuid);
DROP TRIGGER m21_not_more_than_ordered ON medicuria_operations.procurement_receipt_lines;
DROP FUNCTION medicuria_operations.m21_not_more_than_ordered();
DROP FUNCTION medicuria_operations.m21_line_to_receive(uuid,uuid,uuid,integer);
DROP FUNCTION medicuria_operations.m21_receipt_line_accepted(uuid,uuid,uuid,integer,bigint);
ALTER TABLE medicuria_operations.procurement_receipt_lines DROP COLUMN replacement;
COMMIT;
