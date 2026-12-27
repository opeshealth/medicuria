-- Undo of V1810, only with the earlier operations service running and only while nothing was received.
BEGIN;
LOCK TABLE medicuria_operations.patient_facts IN ACCESS EXCLUSIVE MODE;
-- FORCE hides the rows from the owner too: without this line the check below would always find nothing.
ALTER TABLE medicuria_operations.patient_facts NO FORCE ROW LEVEL SECURITY;
DO $u$ BEGIN IF EXISTS(SELECT 1 FROM medicuria_operations.patient_facts) THEN RAISE EXCEPTION 'facts about patients are recorded: keep V1810'; END IF; END $u$;
DROP FUNCTION medicuria_operations.patient_is_deceased(uuid,uuid,text);
DROP FUNCTION medicuria_operations.patient_person(uuid,uuid,uuid);
DROP FUNCTION medicuria_operations.patient_records(uuid,uuid,uuid);
DROP TABLE medicuria_operations.patient_facts;
DROP FUNCTION medicuria_operations.patient_fact_guard();
COMMIT;
