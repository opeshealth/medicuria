-- Medicuria M02 V015 - which schedulable resource each M24 staff member staffs, per facility. Forward-only; V006 is not edited.
-- The M24 published roster names people (P03 user references), M02 books resources. A facility administrator maps one to the other on the
-- facility settings screen; the roster sync worker ingests a published shift only for a staff member mapped here and active (fail closed:
-- an unmapped person gives no shift and a roster_required resource stays unbookable). Versioned for optimistic locking; every change is audited.
-- Rollback while the worker is stopped: DROP TABLE medicuria_schedule.staff_resource_map.
BEGIN;
CREATE TABLE medicuria_schedule.staff_resource_map(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,staff_ref uuid NOT NULL,resource_id uuid NOT NULL,
 active boolean NOT NULL DEFAULT true,version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 updated_by uuid NOT NULL,updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,staff_ref),
 FOREIGN KEY(cell_id,facility_id,resource_id) REFERENCES medicuria_schedule.resources(cell_id,facility_id,id)
);
CREATE FUNCTION medicuria_schedule.staff_resource_map_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm02_staff_map_delete_denied' USING ERRCODE='23514';END IF;
 IF NEW.version<>OLD.version+1 OR ROW(NEW.cell_id,NEW.facility_id,NEW.staff_ref) IS DISTINCT FROM ROW(OLD.cell_id,OLD.facility_id,OLD.staff_ref)
 THEN RAISE EXCEPTION 'm02_staff_map_rebinding_denied' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m02_staff_map_guard BEFORE UPDATE OR DELETE ON medicuria_schedule.staff_resource_map
 FOR EACH ROW EXECUTE FUNCTION medicuria_schedule.staff_resource_map_guard();
ALTER TABLE medicuria_schedule.staff_resource_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_schedule.staff_resource_map FORCE ROW LEVEL SECURITY;
CREATE POLICY hospital_scope ON medicuria_schedule.staff_resource_map USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
REVOKE ALL ON medicuria_schedule.staff_resource_map FROM PUBLIC;
GRANT SELECT,INSERT ON medicuria_schedule.staff_resource_map TO medicuria_schedule_runtime;
GRANT UPDATE(resource_id,active,version,updated_by,updated_at) ON medicuria_schedule.staff_resource_map TO medicuria_schedule_runtime;
REVOKE ALL ON FUNCTION medicuria_schedule.staff_resource_map_guard() FROM PUBLIC;
-- The M39 cell write fence covers the new table as well.
SELECT medicuria_schedule_fence.m39_attach_cell_write_fence();
COMMIT;
