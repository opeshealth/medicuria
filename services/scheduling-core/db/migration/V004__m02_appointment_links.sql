-- MEDICURIA M02 V004 - set-once links from an appointment to the encounter created at check-in (M04) and to the originating referral (M16).
-- Additive: the guarded appointments row and its transition guard are untouched. Ids are opaque: those aggregates live in other services.
BEGIN;
CREATE TABLE medicuria_schedule.appointment_links(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,appointment_id uuid NOT NULL,
 encounter_ref uuid,referral_ref uuid,
 linked_by uuid NOT NULL,linked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,appointment_id),
 FOREIGN KEY(cell_id,facility_id,appointment_id) REFERENCES medicuria_schedule.appointments(cell_id,facility_id,id),
 CHECK(encounter_ref IS NOT NULL OR referral_ref IS NOT NULL)
);
CREATE FUNCTION medicuria_schedule.link_immutable() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'm02_link_immutable' USING ERRCODE='23514';END $f$;
CREATE TRIGGER m02_link_immutable BEFORE UPDATE OR DELETE ON medicuria_schedule.appointment_links
 FOR EACH ROW EXECUTE FUNCTION medicuria_schedule.link_immutable();
ALTER TABLE medicuria_schedule.appointment_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_schedule.appointment_links FORCE ROW LEVEL SECURITY;
CREATE POLICY hospital_scope ON medicuria_schedule.appointment_links
 USING(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT ON medicuria_schedule.appointment_links TO medicuria_schedule_runtime;
REVOKE ALL ON FUNCTION medicuria_schedule.link_immutable() FROM PUBLIC;
COMMIT;
