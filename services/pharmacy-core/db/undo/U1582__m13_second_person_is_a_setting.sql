-- Undo of V1582. Run by a person, never by the migrator, and only after the earlier pharmacy-core runs again. Not needed to ask for two people again: save the
-- setting. It stops when a setting was changed or one person did both steps: the old checks would refuse those rows, and the history must not be lost.
-- Run by a person, never by the migrator. The migrator's list (medicuria_migrator.applied) still names V1582 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_pharmacy.governed_config_versions, medicuria_pharmacy.batches, medicuria_pharmacy.movement_requests, medicuria_pharmacy.stock_transfers, medicuria_pharmacy.stock_counts, medicuria_pharmacy.dispense_exceptions, medicuria_pharmacy.dispenses, medicuria_pharmacy.supplier_claims, medicuria_pharmacy.medicine_reference, medicuria_pharmacy.medicine_relations, medicuria_pharmacy.supplier_credits, medicuria_pharmacy.second_person_rules, medicuria_pharmacy.second_person_requests, medicuria_pharmacy.control_rule_retirements IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_pharmacy.second_person_rules)
  OR EXISTS(SELECT 1 FROM medicuria_pharmacy.second_person_requests)
  OR EXISTS(SELECT 1 FROM medicuria_pharmacy.control_rule_retirements)
  OR EXISTS(SELECT 1 FROM medicuria_pharmacy.governed_config_versions WHERE single_person_allowed)
  OR EXISTS(SELECT 1 FROM medicuria_pharmacy.medicine_reference WHERE single_person_allowed)
  OR EXISTS(SELECT 1 FROM medicuria_pharmacy.medicine_relations WHERE single_person_allowed)
  OR EXISTS(SELECT 1 FROM medicuria_pharmacy.supplier_credits WHERE single_person_allowed) THEN
  RAISE EXCEPTION 'records of V1582 exist: keep it';
 END IF;
END $u$;
DO $d$
DECLARE t record;
BEGIN
 FOR t IN SELECT * FROM (VALUES
  ('governed_config_versions','reviewed_by','proposed_by'),('batches','quarantine_released_by','quarantined_by'),('movement_requests','decided_by','proposed_by'),
  ('stock_transfers','decided_by','proposed_by'),('stock_counts','decided_by','started_by'),('dispense_exceptions','resolved_by','proposed_by'),
  ('dispenses','reconciled_by','handed_over_by'),('supplier_claims','decided_by','proposed_by'),
  ('medicine_reference','decided_by','proposed_by'),('medicine_relations','decided_by','proposed_by')) AS v(tbl,second,first) LOOP
  EXECUTE format('DROP TRIGGER a_second_person_stamp ON medicuria_pharmacy.%I',t.tbl);
  EXECUTE format('ALTER TABLE medicuria_pharmacy.%I DROP CONSTRAINT %I, DROP COLUMN single_person_allowed, ADD CHECK(%I IS NULL OR %I IS NULL OR %I <> %I)',
   t.tbl,t.tbl||'_second_person',t.second,t.first,t.second,t.first);
 END LOOP;
END $d$;
CREATE OR REPLACE FUNCTION medicuria_pharmacy.guard_supplier_credit() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE proposer uuid;
BEGIN
 IF NEW.movement_id IS NOT NULL THEN
  SELECT r.proposed_by INTO proposer FROM medicuria_pharmacy.movement_requests r
   WHERE r.cell_id = NEW.cell_id AND r.facility_id = NEW.facility_id AND r.movement_id = NEW.movement_id AND r.status = 'APPROVED' AND r.movement_type = 'ADJUST_OUT';
 ELSE
  SELECT c.proposed_by INTO proposer FROM medicuria_pharmacy.supplier_claims c
   WHERE c.cell_id = NEW.cell_id AND c.facility_id = NEW.facility_id AND c.claim_id = NEW.claim_id AND c.status = 'APPROVED';
 END IF;
 IF proposer IS NULL THEN RAISE EXCEPTION 'a supplier answer needs an approved return or claim' USING ERRCODE = '23514'; END IF;
 IF proposer = NEW.recorded_by THEN RAISE EXCEPTION 'the proposer cannot record the supplier answer' USING ERRCODE = '42501'; END IF;
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_pharmacy.supplier_credits DROP COLUMN single_person_allowed;
DROP FUNCTION medicuria_pharmacy.stamp_single_person();
DROP TRIGGER control_rule_retired_by_two ON medicuria_pharmacy.governed_config_versions;
DROP FUNCTION medicuria_pharmacy.guard_control_rule_retirement();
DROP TABLE medicuria_pharmacy.control_rule_retirements;
DROP FUNCTION medicuria_pharmacy.batch_needs_two(uuid,uuid,uuid);
DROP FUNCTION medicuria_pharmacy.medicine_needs_two(uuid,uuid,text);
DROP FUNCTION medicuria_pharmacy.ever_controlled(uuid,uuid,text[]);
DROP TABLE medicuria_pharmacy.medicine_code_checks;
DROP FUNCTION medicuria_pharmacy.stamp_code_check();
DROP FUNCTION medicuria_pharmacy.second_person_required(uuid,uuid,text);
DROP TABLE medicuria_pharmacy.second_person_rules;
DROP FUNCTION medicuria_pharmacy.guard_second_person_rule();
DROP TABLE medicuria_pharmacy.second_person_requests;
DROP FUNCTION medicuria_pharmacy.guard_second_person_request();
COMMIT;
