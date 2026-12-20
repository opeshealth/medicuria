-- MEDICURIA M02 V566 - m02.reception.mayPublishSlots now defaults to ON (owner decision 20 Dec 2026: every blocker is a
-- setting, and the default follows the approved Reception drawing, which shows "Publish a slot").
-- A hospital that never configured the setting has no settings row. Its reception publishes are stamped with version 0,
-- meaning "installation default"; the guard accepts 0 only while no settings row exists. Once an administrator sets the
-- value, only the current version with mode ON is accepted, exactly as in V564, so OFF cannot be bypassed.
-- Existing settings rows and slots are not changed. The guard is still SECURITY INVOKER under row-level security.
BEGIN;
ALTER TABLE medicuria_schedule.reception_publish_settings ALTER COLUMN mode SET DEFAULT 'ON';

CREATE OR REPLACE FUNCTION medicuria_schedule.slot_reception_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.published_by_reception IS DISTINCT FROM OLD.published_by_reception
     OR NEW.reception_setting_version IS DISTINCT FROM OLD.reception_setting_version THEN
   RAISE EXCEPTION 'm02_slot_publish_stamp_immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
 END IF;
 IF NOT NEW.published_by_reception THEN RETURN NEW; END IF;
 IF NEW.reception_setting_version=0 THEN
  IF EXISTS(SELECT 1 FROM medicuria_schedule.reception_publish_settings s
     WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id) THEN
   RAISE EXCEPTION 'm02_reception_publish_not_allowed' USING ERRCODE='23514';
  END IF;
 ELSIF NOT EXISTS(SELECT 1 FROM medicuria_schedule.reception_publish_settings s
    WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
      AND s.version=NEW.reception_setting_version AND s.mode='ON') THEN
  RAISE EXCEPTION 'm02_reception_publish_not_allowed' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_schedule.slot_reception_guard() FROM PUBLIC;
COMMIT;
