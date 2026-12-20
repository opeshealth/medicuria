-- MEDICURIA M18 V319: patient portal settings with a two-person change, and the installer step log.
-- Settings (registers/facility-settings.d/portal-admin.json): m18.portalOpen, m18.resultsReleaseHours,
-- m18.patientAppointmentRequests. A change is requested by one person and applied only when a second,
-- different person approves it. The database refuses an approval by the requester (no setting can turn this off:
-- AGENTS §5, nobody approves their own change). The current value is the latest APPLIED change; with none, the
-- installation default from the register applies. Rows are never deleted; decided rows never change again.
-- Installer steps are append-only: a step is corrected by recording it again.
BEGIN;
CREATE TABLE medicuria_portal.setting_changes(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 setting_key varchar(60) NOT NULL CHECK(setting_key IN ('m18.portalOpen','m18.resultsReleaseHours','m18.patientAppointmentRequests')),
 value_json jsonb NOT NULL,
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=3),
 status varchar(10) NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPLIED','REJECTED')),
 requested_by uuid NOT NULL,decided_by uuid,decision_reason varchar(500),decided_at timestamptz,
 version bigint NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((setting_key='m18.resultsReleaseHours' AND jsonb_typeof(value_json)='number'
   AND (value_json#>>'{}')::numeric BETWEEN 0 AND 720 AND (value_json#>>'{}')::numeric=trunc((value_json#>>'{}')::numeric))
  OR (setting_key<>'m18.resultsReleaseHours' AND jsonb_typeof(value_json)='boolean')),
 CHECK(status='PENDING' OR (decided_by IS NOT NULL AND decided_at IS NOT NULL)),
 CHECK(decided_by IS NULL OR decided_by<>requested_by)
);
CREATE UNIQUE INDEX m18_setting_one_pending ON medicuria_portal.setting_changes(cell_id,facility_id,setting_key)
 WHERE status='PENDING';
CREATE INDEX m18_setting_applied ON medicuria_portal.setting_changes(cell_id,facility_id,setting_key,decided_at DESC)
 WHERE status='APPLIED';

CREATE FUNCTION medicuria_portal.setting_change_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'portal_setting_no_delete' USING ERRCODE='23514';END IF;
 IF ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.setting_key,NEW.value_json,NEW.reason,NEW.requested_by,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.setting_key,OLD.value_json,OLD.reason,OLD.requested_by,OLD.created_at)
  OR NEW.version<>OLD.version+1 OR OLD.status<>'PENDING' OR NEW.status NOT IN ('APPLIED','REJECTED') THEN
  RAISE EXCEPTION 'portal_setting_change_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m18_setting_change_guard BEFORE UPDATE OR DELETE ON medicuria_portal.setting_changes
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.setting_change_guard();

CREATE TABLE medicuria_portal.installer_steps(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 step_code varchar(30) NOT NULL CHECK(step_code IN ('SERVER_CHECK','HOSPITAL_DETAILS','FIRST_ADMINISTRATOR',
  'SERVICES','BACKUP_TARGET','CERTIFICATE_NETWORK','RESTORE_TEST')),
 value_text varchar(500) NOT NULL CHECK(length(btrim(value_text))>=1),
 state varchar(10) NOT NULL CHECK(state IN ('DONE','FAILED')),
 recorded_by uuid NOT NULL,
 version bigint NOT NULL DEFAULT 1 CHECK(version=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX m18_installer_latest ON medicuria_portal.installer_steps(cell_id,facility_id,step_code,created_at DESC);
CREATE FUNCTION medicuria_portal.installer_append_only() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'portal_installer_step_append_only' USING ERRCODE='23514';END $f$;
CREATE TRIGGER m18_installer_append_only BEFORE UPDATE OR DELETE ON medicuria_portal.installer_steps
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.installer_append_only();

DO $policy$ DECLARE name text; BEGIN
 FOREACH name IN ARRAY ARRAY['setting_changes','installer_steps'] LOOP
  EXECUTE format('ALTER TABLE medicuria_portal.%I ENABLE ROW LEVEL SECURITY',name);
  EXECUTE format('ALTER TABLE medicuria_portal.%I FORCE ROW LEVEL SECURITY',name);
  EXECUTE format('CREATE POLICY cell_facility_boundary ON medicuria_portal.%I TO medicuria_portal_runtime USING
   (cell_id::text=current_setting(''medicuria.cell'',true) AND
    facility_id::text=current_setting(''medicuria.facility'',true))
   WITH CHECK (cell_id::text=current_setting(''medicuria.cell'',true) AND
    facility_id::text=current_setting(''medicuria.facility'',true))',name);
 END LOOP;
END $policy$;
GRANT SELECT,INSERT,UPDATE ON medicuria_portal.setting_changes TO medicuria_portal_runtime;
GRANT SELECT,INSERT ON medicuria_portal.installer_steps TO medicuria_portal_runtime;
REVOKE ALL ON FUNCTION medicuria_portal.setting_change_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_portal.installer_append_only() FROM PUBLIC;
COMMIT;
