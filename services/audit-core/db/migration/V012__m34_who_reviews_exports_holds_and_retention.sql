-- MEDICURIA M34 V012 - which jobs review an export, end a hold and review a retention request is a setting (m34.audit.reviewJobs, 2 January 2027).
-- BY_RIGHT (no row, as before): everybody who holds the right. A pick of jobs narrows that circle; the right is still needed. The second person is no
-- setting: the checks of V001 (reviewed_by<>requested_by) stay, and the service refuses to let the person who placed a hold end it, as before.
-- The pick in force is written on each request when it is made, and the job the reviewer acted in when it is decided; the database checks the two.
-- A trail is append-only: one row per change, the newest version is in force. Apply AFTER V011, before the audit service of the same release. The earlier
-- service keeps working while the pick is BY_RIGHT. Undo: db/undo/U012.
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE TABLE medicuria_audit.review_settings(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,version integer NOT NULL CHECK(version>=1),
 review_jobs varchar(200) NOT NULL CHECK(review_jobs ~ '^(BY_RIGHT|JOB_HOSPITAL_DIRECTOR|JOB_MEDICAL_DIRECTOR|JOB_IT_ADMINISTRATOR|JOB_PRIVACY_AUDIT_OFFICER)(,(BY_RIGHT|JOB_HOSPITAL_DIRECTOR|JOB_MEDICAL_DIRECTOR|JOB_IT_ADMINISTRATOR|JOB_PRIVACY_AUDIT_OFFICER)){0,4}$'),
 changed_by uuid NOT NULL,reason varchar(300) NOT NULL CHECK(length(btrim(reason))>=5),
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,version)
);
CREATE TRIGGER review_settings_immutable BEFORE UPDATE OR DELETE ON medicuria_audit.review_settings FOR EACH ROW EXECUTE FUNCTION medicuria_audit.append_only();
CREATE TRIGGER review_settings_no_truncate BEFORE TRUNCATE ON medicuria_audit.review_settings FOR EACH STATEMENT EXECUTE FUNCTION medicuria_audit.append_only();
ALTER TABLE medicuria_audit.review_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_audit.review_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY m34_cell_boundary ON medicuria_audit.review_settings TO medicuria_audit_runtime
 USING (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
REVOKE ALL ON medicuria_audit.review_settings FROM PUBLIC;
GRANT SELECT,INSERT ON medicuria_audit.review_settings TO medicuria_audit_runtime;

CREATE FUNCTION medicuria_audit.review_job_check() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE decided boolean;
BEGIN
 IF TG_OP='INSERT' THEN
  NEW.review_jobs:=COALESCE((SELECT s.review_jobs FROM medicuria_audit.review_settings s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id ORDER BY s.version DESC LIMIT 1),'BY_RIGHT');
  NEW.reviewed_as:=NULL;
  RETURN NEW;
 END IF;
 IF NEW.review_jobs IS DISTINCT FROM OLD.review_jobs OR (OLD.reviewed_as IS NOT NULL AND NEW.reviewed_as IS DISTINCT FROM OLD.reviewed_as) THEN
  RAISE EXCEPTION 'audit_review_jobs_immutable' USING ERRCODE='23514'; END IF;
 decided:=CASE WHEN TG_TABLE_NAME='retention_holds' THEN to_jsonb(OLD)->>'rescinded_at' IS NULL AND to_jsonb(NEW)->>'rescinded_at' IS NOT NULL
  ELSE to_jsonb(OLD)->>'reviewed_by' IS NULL AND to_jsonb(NEW)->>'reviewed_by' IS NOT NULL END;
 IF decided THEN
  NEW.reviewed_as:=COALESCE(NEW.reviewed_as,'BY_RIGHT');
  IF NOT NEW.reviewed_as=ANY(string_to_array(NEW.review_jobs,',')) THEN RAISE EXCEPTION 'audit_review_job_required' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_audit.review_job_check() FROM PUBLIC;
ALTER TABLE medicuria_audit.export_requests ADD COLUMN review_jobs varchar(200) NOT NULL DEFAULT 'BY_RIGHT',ADD COLUMN reviewed_as varchar(40);
CREATE TRIGGER export_requests_review_jobs BEFORE INSERT OR UPDATE ON medicuria_audit.export_requests FOR EACH ROW EXECUTE FUNCTION medicuria_audit.review_job_check();
GRANT UPDATE(reviewed_as) ON medicuria_audit.export_requests TO medicuria_audit_runtime;
ALTER TABLE medicuria_audit.retention_holds ADD COLUMN review_jobs varchar(200) NOT NULL DEFAULT 'BY_RIGHT',ADD COLUMN reviewed_as varchar(40);
CREATE TRIGGER retention_holds_review_jobs BEFORE INSERT OR UPDATE ON medicuria_audit.retention_holds FOR EACH ROW EXECUTE FUNCTION medicuria_audit.review_job_check();
GRANT UPDATE(reviewed_as) ON medicuria_audit.retention_holds TO medicuria_audit_runtime;
ALTER TABLE medicuria_audit.retention_reviews ADD COLUMN review_jobs varchar(200) NOT NULL DEFAULT 'BY_RIGHT',ADD COLUMN reviewed_as varchar(40);
CREATE TRIGGER retention_reviews_review_jobs BEFORE INSERT OR UPDATE ON medicuria_audit.retention_reviews FOR EACH ROW EXECUTE FUNCTION medicuria_audit.review_job_check();
GRANT UPDATE(reviewed_as) ON medicuria_audit.retention_reviews TO medicuria_audit_runtime;

-- Cover the new table by the cell write fence where the fence is installed (V005).
DO $fence$ BEGIN
 IF to_regprocedure('medicuria_audit_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_audit_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
