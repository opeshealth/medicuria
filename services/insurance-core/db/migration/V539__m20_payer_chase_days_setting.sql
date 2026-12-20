-- M20 drawing 17 settings page: "Chase a payer after" becomes a real hospital setting (payer_chase_days, whole days, default 30), changed through the same
-- two-person proposal as register_single_person_allowed (V538). A number lives in int_value; the yes/no setting keeps value.
BEGIN;
ALTER TABLE medicuria_insurance.register_setting_changes ADD COLUMN int_value integer;
ALTER TABLE medicuria_insurance.register_setting_changes ALTER COLUMN value DROP NOT NULL;
ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_setting_key_check;
ALTER TABLE medicuria_insurance.register_setting_changes
 ADD CONSTRAINT register_setting_changes_setting_key_check CHECK(setting_key IN('register_single_person_allowed','payer_chase_days')),
 ADD CONSTRAINT register_setting_changes_value_shape CHECK(
  (setting_key='register_single_person_allowed' AND value IS NOT NULL AND int_value IS NULL) OR
  (setting_key='payer_chase_days' AND value IS NULL AND int_value BETWEEN 1 AND 365));
CREATE OR REPLACE FUNCTION medicuria_insurance.register_setting_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP<>'UPDATE' OR OLD.status<>'PROPOSED' OR NEW.status NOT IN('APPROVED','REJECTED')
  OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.setting_key,NEW.value,NEW.int_value,NEW.reason,NEW.proposed_by,NEW.command_id,NEW.proposed_at)
   IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.setting_key,OLD.value,OLD.int_value,OLD.reason,OLD.proposed_by,OLD.command_id,OLD.proposed_at)
 THEN RAISE EXCEPTION 'm20_register_setting_frozen' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
COMMIT;
