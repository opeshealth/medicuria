-- Undo of V1290, by a person, after the earlier insurance service runs again. It stops when the hospital has decided this setting or an officer recorded an answer:
-- those facts must not be lost.
BEGIN;
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_insurance.register_setting_changes WHERE setting_key='insurer_answer_recorder')
  OR EXISTS(SELECT 1 FROM medicuria_insurance.authorizations WHERE answered_as='INSURANCE_OFFICER')
  OR EXISTS(SELECT 1 FROM medicuria_insurance.register_steps WHERE answered_as='INSURANCE_OFFICER')
 THEN RAISE EXCEPTION 'the hospital used this setting: keep V1290';END IF;
END $u$;
DROP TRIGGER m20_register_answer_guard ON medicuria_insurance.register_steps;
DROP TRIGGER m20_authorization_answer_guard ON medicuria_insurance.authorizations;
DROP FUNCTION medicuria_insurance.register_answer_guard();
DROP FUNCTION medicuria_insurance.authorization_answer_guard();
DROP FUNCTION medicuria_insurance.insurer_answer_allowed(uuid,uuid,text);
ALTER TABLE medicuria_insurance.register_steps DROP COLUMN answered_as;
ALTER TABLE medicuria_insurance.authorizations DROP COLUMN answered_as;
CREATE OR REPLACE FUNCTION medicuria_insurance.register_setting_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP<>'UPDATE' OR OLD.status<>'PROPOSED' OR NEW.status NOT IN('APPROVED','REJECTED')
  OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.setting_key,NEW.value,NEW.int_value,NEW.reason,NEW.proposed_by,NEW.command_id,NEW.proposed_at)
   IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.setting_key,OLD.value,OLD.int_value,OLD.reason,OLD.proposed_by,OLD.command_id,OLD.proposed_at)
 THEN RAISE EXCEPTION 'm20_register_setting_frozen' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_setting_key_check;
ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_value_shape;
ALTER TABLE medicuria_insurance.register_setting_changes DROP COLUMN text_value;
ALTER TABLE medicuria_insurance.register_setting_changes
 ADD CONSTRAINT register_setting_changes_setting_key_check CHECK(setting_key IN('register_single_person_allowed','payer_chase_days')),
 ADD CONSTRAINT register_setting_changes_value_shape CHECK(
  (setting_key='register_single_person_allowed' AND value IS NOT NULL AND int_value IS NULL) OR
  (setting_key='payer_chase_days' AND value IS NULL AND int_value BETWEEN 1 AND 365));
COMMIT;
