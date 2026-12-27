-- MEDICURIA U1725 (operations-core) - takes V1725 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Afterwards another person decides in every case again. Lost: the stamps; the records and their audit records stay.
-- The migrator's list (medicuria_migrator.applied) still names V1725 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_operations.m21_policy_activation_check() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE p record;
BEGIN
 SELECT * INTO p FROM medicuria_operations.procurement_policy
  WHERE policy_id=NEW.policy_id AND cell_id=NEW.cell_id AND facility_id=NEW.facility_id;
 IF NOT FOUND OR p.version<>NEW.version THEN
  RAISE EXCEPTION 'm21_policy_not_found' USING ERRCODE='23514';
 END IF;
 IF NEW.activated_by=p.set_by THEN
  RAISE EXCEPTION 'm21_policy_maker_checker' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM medicuria_operations.procurement_policy_activations a
   WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.version>=NEW.version) THEN
  RAISE EXCEPTION 'm21_policy_version_order' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE OR REPLACE FUNCTION medicuria_operations.m21_code_activation_check() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE p record;
BEGIN
 SELECT * INTO p FROM medicuria_operations.procurement_code_proposals
  WHERE proposal_id=NEW.proposal_id AND cell_id=NEW.cell_id AND facility_id=NEW.facility_id;
 IF NOT FOUND OR p.version<>NEW.version OR p.code_set<>NEW.code_set OR p.code<>NEW.code THEN
  RAISE EXCEPTION 'm21_code_not_found' USING ERRCODE='23514';
 END IF;
 IF NEW.activated_by=p.proposed_by THEN
  RAISE EXCEPTION 'm21_code_maker_checker' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM medicuria_operations.procurement_code_activations a
   WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.code_set=NEW.code_set AND a.code=NEW.code AND a.version>=NEW.version) THEN
  RAISE EXCEPTION 'm21_code_version_order' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
DROP TRIGGER a_m21_policy_person_rule ON medicuria_operations.procurement_policy_activations;
DROP FUNCTION medicuria_operations.m21_policy_person_rule();
DROP TRIGGER a_m21_code_person_rule ON medicuria_operations.procurement_code_activations;
DROP FUNCTION medicuria_operations.m21_code_person_rule();
ALTER TABLE medicuria_operations.procurement_policy_activations
 DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.procurement_code_activations
 DROP COLUMN single_person_allowed;
COMMIT;
