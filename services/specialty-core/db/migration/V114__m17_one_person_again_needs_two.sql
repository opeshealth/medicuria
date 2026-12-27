-- MEDICURIA M17 V114 (additive): going back to one person for switching on a specialty programme or care pathway takes a second person.
--  * one_person_switches_on (V112, yes as shipped) could be put from no to yes by one person, who could then approve their own proposal.
--  * ASKED: a wish that waits, as in V113. IN_FORCE: the value that applies. From no to yes one person asks and another agrees; the database refuses
--    anything else. From yes to no applies at once, and also refuses a wish that waits. Every stored row is IN_FORCE: nothing changes until somebody asks.
-- The earlier service keeps working, except that it can no longer go from no to yes. Undo: U114.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_specialty.configuration_settings
 ADD COLUMN status varchar(10) NOT NULL DEFAULT 'IN_FORCE' CHECK(status IN('IN_FORCE','ASKED'));
-- The rule in force at this hospital: the newest version in force, else yes. A wish that waits does not count.
CREATE OR REPLACE FUNCTION medicuria_specialty.one_person_switches_on(c uuid,f uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT s.value FROM medicuria_specialty.configuration_settings s WHERE s.cell_id=c AND s.facility_id=f
  AND s.setting_key='one_person_switches_on' AND s.status='IN_FORCE' ORDER BY s.version DESC LIMIT 1),true)
$f$;
CREATE OR REPLACE FUNCTION medicuria_specialty.configuration_setting_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE latest medicuria_specialty.configuration_settings;loosens boolean;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm17_configuration_setting_immutable' USING ERRCODE='23514';END IF;
 SELECT * INTO latest FROM medicuria_specialty.configuration_settings
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND setting_key=NEW.setting_key ORDER BY version DESC LIMIT 1;
 IF NEW.version<>coalesce(latest.version,0)+1 THEN RAISE EXCEPTION 'm17_configuration_setting_version_gap' USING ERRCODE='23514';END IF;
 loosens:=NEW.value AND NOT medicuria_specialty.one_person_switches_on(NEW.cell_id,NEW.facility_id);
 IF NEW.status='ASKED' AND NOT loosens THEN RAISE EXCEPTION 'm17_configuration_setting_nothing_to_ask' USING ERRCODE='23514';END IF;
 IF NEW.status='IN_FORCE' AND loosens AND (latest.status IS DISTINCT FROM 'ASKED' OR latest.changed_by=NEW.changed_by) THEN
  RAISE EXCEPTION 'm17_configuration_setting_second_person' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
COMMIT;
