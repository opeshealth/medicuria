-- MEDICURIA M02 V010 - retained cancellation / no-show reason (UX workflow: "cancellation and no-show retain reasons").
-- Additive. The reason is a caller-supplied coded value (same shape as the slot block reason); no code list or clinical meaning is defined here.
-- Append-only: one row per appointment and closing status, written in the same transaction as the (audited) status change.
BEGIN;
CREATE TABLE medicuria_schedule.appointment_closure_reasons(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,appointment_id uuid NOT NULL,
 status varchar(12) NOT NULL CHECK(status IN('CANCELLED','NO_SHOW')),
 reason_code varchar(64) NOT NULL CHECK(reason_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 recorded_by uuid NOT NULL,recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,appointment_id,status),
 FOREIGN KEY(cell_id,facility_id,appointment_id) REFERENCES medicuria_schedule.appointments(cell_id,facility_id,id)
);
CREATE FUNCTION medicuria_schedule.closure_reason_immutable() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'm02_closure_reason_immutable' USING ERRCODE='23514';END $f$;
CREATE TRIGGER m02_closure_reason_immutable BEFORE UPDATE OR DELETE ON medicuria_schedule.appointment_closure_reasons
 FOR EACH ROW EXECUTE FUNCTION medicuria_schedule.closure_reason_immutable();
ALTER TABLE medicuria_schedule.appointment_closure_reasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_schedule.appointment_closure_reasons FORCE ROW LEVEL SECURITY;
CREATE POLICY hospital_scope ON medicuria_schedule.appointment_closure_reasons USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT ON medicuria_schedule.appointment_closure_reasons TO medicuria_schedule_runtime;
REVOKE ALL ON FUNCTION medicuria_schedule.closure_reason_immutable() FROM PUBLIC;
COMMIT;
