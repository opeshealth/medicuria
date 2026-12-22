-- MEDICURIA M02 V570 - hospital setting m02.doctor.mayManageAppointments (owner decision 21 Dec 2026:
-- "yes AND MAKE THAT CONFIGURABLE WE WILL NO LONGHER HARDCODE CRITICAL DECISIONS").
-- The clinician job holds m02:confirm, m02:cancel, m02:no_show and m02:fulfil so a doctor can use the drawn diary buttons
-- (confirm, Cancel appointment, Did not come, With doctor, complete). This setting lets an administrator
-- (m02:facility_settings) switch that off for doctors without touching the job catalog. Default ON, as drawn:
-- a hospital with no row is ON. Front desk staff (m02:book together with m02:arrive) are never affected.
-- The rule is checked in SchedulingStore inside the command transaction (FOR SHARE on this row), so a change applies at once.
-- Additive only.
BEGIN;

-- One row per hospital; each change is a new version (optimistic expected version in the API), audited and sent through
-- the outbox by SchedulingStore.setDoctorAppointments in the same transaction.
CREATE TABLE medicuria_schedule.doctor_appointment_settings(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 mode varchar(3) NOT NULL DEFAULT 'ON' CHECK(mode IN('OFF','ON')),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 reason_code varchar(32) NOT NULL CHECK(reason_code IN('HOSPITAL_POLICY','STAFFING','SAFETY_REVIEW','CORRECTION')),
 updated_by uuid NOT NULL,updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id)
);
-- Append-only version history: who switched it, when, to what and why.
CREATE TABLE medicuria_schedule.doctor_appointment_setting_versions(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,version bigint NOT NULL CHECK(version>=1),
 mode varchar(3) NOT NULL CHECK(mode IN('OFF','ON')),
 reason_code varchar(32) NOT NULL,
 changed_by uuid NOT NULL,changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,version)
);

-- Version rows are written by the settings row trigger; the version must go up by exactly one each change.
CREATE FUNCTION medicuria_schedule.doctor_appointment_versioned() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='UPDATE' AND (NEW.cell_id<>OLD.cell_id OR NEW.facility_id<>OLD.facility_id OR NEW.version<>OLD.version+1) THEN
  RAISE EXCEPTION 'm02_doctor_appointment_version_must_increase' USING ERRCODE='23514';
 END IF;
 INSERT INTO medicuria_schedule.doctor_appointment_setting_versions(cell_id,facility_id,version,mode,reason_code,changed_by)
  VALUES(NEW.cell_id,NEW.facility_id,NEW.version,NEW.mode,NEW.reason_code,NEW.updated_by);
 RETURN NEW;
END $f$;
CREATE TRIGGER m02_doctor_appointment_versioned AFTER INSERT OR UPDATE ON medicuria_schedule.doctor_appointment_settings
 FOR EACH ROW EXECUTE FUNCTION medicuria_schedule.doctor_appointment_versioned();

CREATE FUNCTION medicuria_schedule.doctor_appointment_history_immutable() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'm02_doctor_appointment_history_append_only' USING ERRCODE='23514'; END $f$;
CREATE TRIGGER m02_doctor_appointment_history_immutable BEFORE UPDATE OR DELETE ON medicuria_schedule.doctor_appointment_setting_versions
 FOR EACH ROW EXECUTE FUNCTION medicuria_schedule.doctor_appointment_history_immutable();

-- Hospital isolation exactly as the other M02 tables (FORCE row-level security, policy for the runtime role only).
DO $policy$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['doctor_appointment_settings','doctor_appointment_setting_versions']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_schedule.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_schedule.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('CREATE POLICY hospital_scope ON medicuria_schedule.%I TO medicuria_schedule_runtime USING
  (cell_id::text=current_setting(''medicuria.cell'',true) AND facility_id::text=current_setting(''medicuria.facility'',true))
  WITH CHECK(cell_id::text=current_setting(''medicuria.cell'',true) AND facility_id::text=current_setting(''medicuria.facility'',true))',rel);
 END LOOP;
END $policy$;
GRANT SELECT,INSERT,UPDATE ON medicuria_schedule.doctor_appointment_settings TO medicuria_schedule_runtime;
GRANT SELECT,INSERT ON medicuria_schedule.doctor_appointment_setting_versions TO medicuria_schedule_runtime;
REVOKE ALL ON FUNCTION medicuria_schedule.doctor_appointment_versioned() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_schedule.doctor_appointment_history_immutable() FROM PUBLIC;

-- M39 cell write fence on the two new tables (same idempotent call as V565; an already fenced table is skipped).
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_schedule_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_schedule_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
