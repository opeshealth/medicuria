-- MEDICURIA M02 V564 - hospital setting m02.reception.mayPublishSlots (owner decision 20 Dec 2026).
-- Default OFF: separation of duty is kept and only a scheduler holding m02:slot_publish publishes clinic slots.
-- When an administrator (m02:facility_settings) switches it ON, a reception user holding the booking capability
-- (m02:book) may publish slots too. AGENTS.md section 4: the database enforces the same rule as the Java code, so
-- every slot row is stamped with who published it (published_by_reception) and the setting version it relied on,
-- and the trigger below refuses a reception publish unless that exact stamped version says ON.
-- Additive only; existing slots keep published_by_reception = false (scheduler publishes).
BEGIN;

-- One row per hospital; each change is a new version (optimistic expected version in the API), audited and sent
-- through the outbox by SchedulingStore.setReceptionPublish in the same transaction.
CREATE TABLE medicuria_schedule.reception_publish_settings(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 mode varchar(3) NOT NULL DEFAULT 'OFF' CHECK(mode IN('OFF','ON')),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 reason_code varchar(32) NOT NULL CHECK(reason_code IN('HOSPITAL_POLICY','STAFFING','SAFETY_REVIEW','CORRECTION')),
 updated_by uuid NOT NULL,updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id)
);
-- Append-only version history so the version stamped on a slot can always be traced back to its ON/OFF value.
CREATE TABLE medicuria_schedule.reception_publish_setting_versions(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,version bigint NOT NULL CHECK(version>=1),
 mode varchar(3) NOT NULL CHECK(mode IN('OFF','ON')),
 reason_code varchar(32) NOT NULL,
 changed_by uuid NOT NULL,changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,version)
);

-- The stamp on every slot: false = scheduler publish (m02:slot_publish); true = reception publish under the setting.
ALTER TABLE medicuria_schedule.slots
 ADD COLUMN published_by_reception boolean NOT NULL DEFAULT false,
 ADD COLUMN reception_setting_version bigint,
 ADD CONSTRAINT m02_slots_reception_stamp CHECK(published_by_reception=(reception_setting_version IS NOT NULL));

-- Version rows are written by the settings row trigger, never edited or deleted.
CREATE FUNCTION medicuria_schedule.reception_publish_versioned() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='UPDATE' AND (NEW.cell_id<>OLD.cell_id OR NEW.facility_id<>OLD.facility_id OR NEW.version<>OLD.version+1) THEN
  RAISE EXCEPTION 'm02_reception_publish_version_must_increase' USING ERRCODE='23514';
 END IF;
 INSERT INTO medicuria_schedule.reception_publish_setting_versions(cell_id,facility_id,version,mode,reason_code,changed_by)
  VALUES(NEW.cell_id,NEW.facility_id,NEW.version,NEW.mode,NEW.reason_code,NEW.updated_by);
 RETURN NEW;
END $f$;
CREATE TRIGGER m02_reception_publish_versioned AFTER INSERT OR UPDATE ON medicuria_schedule.reception_publish_settings
 FOR EACH ROW EXECUTE FUNCTION medicuria_schedule.reception_publish_versioned();

CREATE FUNCTION medicuria_schedule.reception_publish_history_immutable() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'm02_reception_publish_history_append_only' USING ERRCODE='23514'; END $f$;
CREATE TRIGGER m02_reception_publish_history_immutable BEFORE UPDATE OR DELETE ON medicuria_schedule.reception_publish_setting_versions
 FOR EACH ROW EXECUTE FUNCTION medicuria_schedule.reception_publish_history_immutable();

-- The guard: a reception-stamped slot is only accepted when the stamped version of this hospital's setting was ON,
-- and the stamp can never be changed afterwards (block/unblock updates leave it alone).
CREATE FUNCTION medicuria_schedule.slot_reception_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.published_by_reception IS DISTINCT FROM OLD.published_by_reception
     OR NEW.reception_setting_version IS DISTINCT FROM OLD.reception_setting_version THEN
   RAISE EXCEPTION 'm02_slot_publish_stamp_immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
 END IF;
 IF NEW.published_by_reception AND NOT EXISTS(
   SELECT 1 FROM medicuria_schedule.reception_publish_settings s
    WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
      AND s.version=NEW.reception_setting_version AND s.mode='ON') THEN
  RAISE EXCEPTION 'm02_reception_publish_not_allowed' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m02_slot_reception_guard BEFORE INSERT OR UPDATE ON medicuria_schedule.slots
 FOR EACH ROW EXECUTE FUNCTION medicuria_schedule.slot_reception_guard();

-- Hospital isolation exactly as the other M02 tables (FORCE row-level security, policy for the runtime role only).
DO $policy$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['reception_publish_settings','reception_publish_setting_versions']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_schedule.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_schedule.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('CREATE POLICY hospital_scope ON medicuria_schedule.%I TO medicuria_schedule_runtime USING
  (cell_id::text=current_setting(''medicuria.cell'',true) AND facility_id::text=current_setting(''medicuria.facility'',true))
  WITH CHECK(cell_id::text=current_setting(''medicuria.cell'',true) AND facility_id::text=current_setting(''medicuria.facility'',true))',rel);
 END LOOP;
END $policy$;
GRANT SELECT,INSERT,UPDATE ON medicuria_schedule.reception_publish_settings TO medicuria_schedule_runtime;
GRANT SELECT,INSERT ON medicuria_schedule.reception_publish_setting_versions TO medicuria_schedule_runtime;
REVOKE ALL ON FUNCTION medicuria_schedule.reception_publish_versioned() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_schedule.reception_publish_history_immutable() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_schedule.slot_reception_guard() FROM PUBLIC;
COMMIT;
