-- MEDICURIA V1300 (M14, additive): maternity can ask theatre for a patient (hand-off 13-H4, "Caesarean called").
-- The midwife's call for a caesarean section becomes a theatre request exactly like an emergency transfer (V1291): theatre sees the woman
-- waiting in Book a procedure and the surgeon books the case. Only the list of allowed sources widens; no row changes, RLS and grants
-- of V1291 stay as they are.
BEGIN;
DO $$ DECLARE c text; BEGIN
 -- The inline CHECK of V1291 got a generated name; find it by its definition so the replacement is exact.
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='medicuria_operations.m14_theatre_requests'::regclass AND contype='c'
   AND pg_get_constraintdef(oid) LIKE '%source%EMERGENCY%' LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.m14_theatre_requests DROP CONSTRAINT %I',c);
 END LOOP;
END $$;
ALTER TABLE medicuria_operations.m14_theatre_requests ADD CONSTRAINT m14_theatre_request_source CHECK(source IN('EMERGENCY','MATERNITY'));
COMMIT;
