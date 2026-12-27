-- MEDICURIA V018 (M26, additive): asking for one person instead of two in the kitchen takes a reason and a second person, for all six people counts.
--  * V017 made four of them wait for a second person in the service. diet_order_people and meal_dispatch_people ship 1, so a hospital that chose 2 could
--    be brought back to 1 by one person. They now wait in facility_setting_proposals (V007) as well, and PostgreSQL holds the rule for all six.
--  * allergies_in_words_accepted works the other way round: 1 is the weaker check, so 0 to 1 needs the second person.
--  * A lower number is written only by the person who approved an open wish for exactly this value and this version. A higher number needs one person.
--  * Values in force stay. The check applies to the service (medicuria.cell is set), not to an installation script that runs without a hospital.
-- The earlier service keeps working, except that it can no longer lower the two numbers alone. Undo: U018.
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE FUNCTION medicuria_nutrition.fewer_people_need_two() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE before_value numeric; before_version bigint:=0;
BEGIN
 IF NEW.setting_key NOT IN('diet_order_people','meal_dispatch_people','cooked_meal_release_people','tray_acknowledgement_people','incident_resolution_people','substitution_people','allergies_in_words_accepted')
  OR NULLIF(current_setting('medicuria.cell',true),'') IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN
  before_value:=(OLD.value #>> '{}')::numeric;before_version:=OLD.version;
 ELSE
  -- No saved value: the shipped one applies.
  before_value:=CASE WHEN NEW.setting_key IN('diet_order_people','meal_dispatch_people','allergies_in_words_accepted') THEN 1 ELSE 2 END;
 END IF;
 IF (CASE WHEN NEW.setting_key='allergies_in_words_accepted' THEN (NEW.value #>> '{}')::numeric>before_value ELSE (NEW.value #>> '{}')::numeric<before_value END) AND NOT EXISTS(SELECT 1 FROM medicuria_nutrition.facility_setting_proposals p
   WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id AND p.setting_key=NEW.setting_key AND p.status='APPROVED'
    AND p.value=NEW.value AND p.base_version=before_version AND p.decided_by=NEW.updated_by) THEN
  RAISE EXCEPTION 'nutrition_setting_needs_second_person: %',NEW.setting_key USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_nutrition.fewer_people_need_two() FROM PUBLIC;
CREATE TRIGGER facility_settings_fewer_people BEFORE INSERT OR UPDATE ON medicuria_nutrition.facility_settings
 FOR EACH ROW EXECUTE FUNCTION medicuria_nutrition.fewer_people_need_two();
COMMIT;
