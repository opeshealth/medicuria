-- MEDICURIA M18 V562: the portal knows that a patient has died. Registration (M01) keeps the death mark; this is the portal's copy, by revision.
-- The latest revision decides: a mark taken back opens the access again, so accounts and family grants are not changed by it. Rows are only added.
-- The earlier portal service keeps working on this schema: it does not read the table. To undo: DROP TABLE medicuria_portal.subject_death_marks;
-- DROP FUNCTION medicuria_portal.death_mark_append_only(); with the earlier service running. The marks themselves stay in M01.
BEGIN;
CREATE TABLE medicuria_portal.subject_death_marks(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,subject_ref uuid NOT NULL,
 revision bigint NOT NULL CHECK(revision>=1),deceased boolean NOT NULL,
 source_event_id uuid NOT NULL,recorded_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,subject_ref,revision),
 UNIQUE(cell_id,facility_id,source_event_id)
);
CREATE FUNCTION medicuria_portal.death_mark_append_only() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'portal_death_mark_append_only' USING ERRCODE='23514';END $f$;
CREATE TRIGGER m18_death_mark_append_only BEFORE UPDATE OR DELETE ON medicuria_portal.subject_death_marks
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.death_mark_append_only();
ALTER TABLE medicuria_portal.subject_death_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_portal.subject_death_marks FORCE ROW LEVEL SECURITY;
CREATE POLICY cell_facility_boundary ON medicuria_portal.subject_death_marks TO medicuria_portal_runtime USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT ON medicuria_portal.subject_death_marks TO medicuria_portal_runtime;
REVOKE ALL ON FUNCTION medicuria_portal.death_mark_append_only() FROM PUBLIC;
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_portal_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_portal_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
