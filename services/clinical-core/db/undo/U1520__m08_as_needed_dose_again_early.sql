-- Undo of V1520. Run by a person, only after the earlier service runs again; that version also works with V1520 in place.
-- It stops when a nurse gave a reason: what was written about a dose stays.
BEGIN;
DO $keep$
BEGIN
 IF EXISTS (SELECT 1 FROM medication_order_doses WHERE early_reason IS NOT NULL) THEN RAISE EXCEPTION 'reasons for early doses are recorded: keep V1520'; END IF;
END
$keep$;
ALTER TABLE medication_order_doses DROP COLUMN early_reason;
COMMIT;
