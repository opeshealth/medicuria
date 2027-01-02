-- Undo of V1585. Run by a person, never by the migrator, and only after the earlier pharmacy-core runs again. Not needed to take a pick back: retire its setting.
-- It stops when a decision was stamped with a pick, or a file was decided under a job of the catalogue: who was allowed to decide must not be lost.
-- The migrator's list (medicuria_migrator.applied) still names V1585 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_pharmacy.governed_config_versions, medicuria_pharmacy.batches, medicuria_pharmacy.movement_requests, medicuria_pharmacy.stock_transfers, medicuria_pharmacy.stock_counts, medicuria_pharmacy.dispense_exceptions, medicuria_pharmacy.dispenses, medicuria_pharmacy.supplier_claims, medicuria_pharmacy.medicine_reference, medicuria_pharmacy.medicine_relations, medicuria_pharmacy.opening_imports IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security = off;
DO $u$
DECLARE t text; held boolean;
BEGIN
 FOREACH t IN ARRAY ARRAY['governed_config_versions','batches','movement_requests','stock_transfers','stock_counts','dispense_exceptions','dispenses','supplier_claims','medicine_reference','medicine_relations'] LOOP
  EXECUTE format('SELECT EXISTS(SELECT 1 FROM medicuria_pharmacy.%I WHERE second_person_jobs IS NOT NULL)',t) INTO held;
  IF held THEN RAISE EXCEPTION 'decisions under a pick of jobs exist in %: V1585 is not undone',t; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM medicuria_pharmacy.opening_imports WHERE char_length(decided_as) > 20 OR char_length(approver_jobs) > 120 OR decided_as !~ '^[A-Z_]{4,20}$') THEN
  RAISE EXCEPTION 'an opening stock file was decided under a job of the catalogue: V1585 is not undone';
 END IF;
 FOREACH t IN ARRAY ARRAY['governed_config_versions','batches','movement_requests','stock_transfers','stock_counts','dispense_exceptions','dispenses','supplier_claims','medicine_reference','medicine_relations'] LOOP
  EXECUTE format('DROP TRIGGER a_second_person_job_stamp ON medicuria_pharmacy.%I',t);
  EXECUTE format('ALTER TABLE medicuria_pharmacy.%I DROP CONSTRAINT %I, DROP COLUMN second_person_jobs, DROP COLUMN second_person_job',t,t||'_second_person_job');
 END LOOP;
END $u$;
ALTER TABLE medicuria_pharmacy.opening_imports DROP CONSTRAINT opening_imports_decided_as_check;
ALTER TABLE medicuria_pharmacy.opening_imports ALTER COLUMN decided_as TYPE varchar(20), ALTER COLUMN approver_jobs TYPE varchar(120);
ALTER TABLE medicuria_pharmacy.opening_imports ADD CONSTRAINT opening_imports_decided_as_check CHECK(decided_as IS NULL OR decided_as ~ '^[A-Z_]{4,20}$');
DROP TRIGGER control_rule_retired_by_pick ON medicuria_pharmacy.governed_config_versions;
DROP FUNCTION medicuria_pharmacy.guard_control_rule_retirement_job();
DROP FUNCTION medicuria_pharmacy.stamp_second_person_job();
DROP FUNCTION medicuria_pharmacy.acting_jobs();
DROP FUNCTION medicuria_pharmacy.second_person_jobs(uuid,uuid,text);
COMMIT;
