-- MEDICURIA V1725 (M21, additive): whether the purchasing lists and the buying policy need a second person is the hospital's choice.
--  * Until now the person who proposed a code or a minimum number of quotations could never put it in force (V023, V045).
--  * Setting M21 purchasing_rules_need_second_person (ships 1, as before). 0: the same person may, with the right to configure purchasing.
-- The rule in force is stamped on the row at the decision, always from the setting and never from what the writer sent; the check reads the stamp.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V1326 (hospital_setting). Undo: U1725.
BEGIN;
ALTER TABLE medicuria_operations.procurement_policy_activations
 ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_operations.procurement_code_activations
 ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.procurement_policy_activations.single_person_allowed IS 'M21 purchasing_rules_need_second_person was 0 when it was put in force';
COMMENT ON COLUMN medicuria_operations.procurement_code_activations.single_person_allowed IS 'M21 purchasing_rules_need_second_person was 0 when it was put in force';
-- Both run before the checks of these tables (triggers of one kind run in the order of their names). The rows never change afterwards.
CREATE FUNCTION medicuria_operations.m21_policy_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M21','purchasing_rules_need_second_person',1)=0;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m21_policy_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m21_policy_person_rule BEFORE INSERT ON medicuria_operations.procurement_policy_activations
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_policy_person_rule();
CREATE FUNCTION medicuria_operations.m21_code_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M21','purchasing_rules_need_second_person',1)=0;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m21_code_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m21_code_person_rule BEFORE INSERT ON medicuria_operations.procurement_code_activations
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_code_person_rule();
-- The checks of V023 and V045, reading the stamp.
CREATE OR REPLACE FUNCTION medicuria_operations.m21_policy_activation_check() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE p record;
BEGIN
 SELECT * INTO p FROM medicuria_operations.procurement_policy
  WHERE policy_id=NEW.policy_id AND cell_id=NEW.cell_id AND facility_id=NEW.facility_id;
 IF NOT FOUND OR p.version<>NEW.version THEN
  RAISE EXCEPTION 'm21_policy_not_found' USING ERRCODE='23514';
 END IF;
 IF NEW.activated_by=p.set_by AND NOT NEW.single_person_allowed THEN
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
 IF NEW.activated_by=p.proposed_by AND NOT NEW.single_person_allowed THEN
  RAISE EXCEPTION 'm21_code_maker_checker' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM medicuria_operations.procurement_code_activations a
   WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.code_set=NEW.code_set AND a.code=NEW.code AND a.version>=NEW.version) THEN
  RAISE EXCEPTION 'm21_code_version_order' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
COMMIT;
