-- MEDICURIA U114 - takes V114 back. Run by a person, never by the migrator, and only after the earlier specialty-core runs again.
-- It stops and changes nothing once a wish was asked for: without the status the earlier service would read that wish as the value in force. Keep V114 then.
-- The migrator's list (medicuria_migrator.applied) still names V114 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_specialty.configuration_settings IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_specialty.configuration_settings WHERE status='ASKED') THEN RAISE EXCEPTION 'a change of the one-person rule was asked for: keep V114'; END IF;
END $u$;
CREATE OR REPLACE FUNCTION medicuria_specialty.one_person_switches_on(c uuid,f uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT s.value FROM medicuria_specialty.configuration_settings s WHERE s.cell_id=c AND s.facility_id=f
  AND s.setting_key='one_person_switches_on' ORDER BY s.version DESC LIMIT 1),true)
$f$;
CREATE OR REPLACE FUNCTION medicuria_specialty.configuration_setting_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE latest bigint;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm17_configuration_setting_immutable' USING ERRCODE='23514';END IF;
 SELECT max(version) INTO latest FROM medicuria_specialty.configuration_settings
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND setting_key=NEW.setting_key;
 IF NEW.version<>coalesce(latest,0)+1 THEN RAISE EXCEPTION 'm17_configuration_setting_version_gap' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_specialty.configuration_settings DROP COLUMN status;
COMMIT;
