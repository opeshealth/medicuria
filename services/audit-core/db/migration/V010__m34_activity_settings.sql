-- MEDICURIA M34 V010 - the age of the list of departments is set on the settings page (m34.audit.departmentMaxAgeHours, 27 December 2026).
-- activity_settings: one row per change with the person, the reason and the time; the newest version is in force and no row is ever changed. No row
-- means the number the server was installed with (MEDICURIA_AUDIT_DEPARTMENT_MAX_AGE_HOURS). Between 1 and 720 hours: it cannot be switched off.
-- Apply AFTER V009, before the audit service of the same release. The earlier service does not read it. Undo: db/undo/U010.
BEGIN;
CREATE TABLE medicuria_audit.activity_settings(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,version integer NOT NULL CHECK(version>=1),
 department_max_age_hours integer NOT NULL CHECK(department_max_age_hours BETWEEN 1 AND 720),
 changed_by uuid NOT NULL,reason varchar(300) NOT NULL CHECK(length(btrim(reason))>=5),
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,version)
);
CREATE TRIGGER activity_settings_immutable BEFORE UPDATE OR DELETE ON medicuria_audit.activity_settings
 FOR EACH ROW EXECUTE FUNCTION medicuria_audit.append_only();
CREATE TRIGGER activity_settings_no_truncate BEFORE TRUNCATE ON medicuria_audit.activity_settings
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_audit.append_only();
ALTER TABLE medicuria_audit.activity_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_audit.activity_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY m34_cell_boundary ON medicuria_audit.activity_settings TO medicuria_audit_runtime
 USING (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
REVOKE ALL ON medicuria_audit.activity_settings FROM PUBLIC;
GRANT SELECT,INSERT ON medicuria_audit.activity_settings TO medicuria_audit_runtime;

-- Cover the new table by the cell write fence where the fence is installed (V005).
DO $fence$ BEGIN
 IF to_regprocedure('medicuria_audit_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_audit_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
