-- MEDICURIA M18 V321: drawing 20 "My profile" - the patient's requests to the hospital (identity, contact, emergency contact,
-- insurance, end of a proxy's own access). The patient asks; a staff member applies it in the owning service and marks it done,
-- or refuses it with a reason. Nothing in the record changes here. Rows are never deleted; a decided row never changes again.
BEGIN;
CREATE TABLE medicuria_portal.profile_requests(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 account_id uuid NOT NULL,subject_ref uuid NOT NULL,
 field_code varchar(20) NOT NULL CHECK(field_code IN ('IDENTITY','CONTACT','EMERGENCY_CONTACT','INSURANCE','PROXY_END')),
 new_text varchar(2000) NOT NULL CHECK(length(btrim(new_text))>=2),
 reason varchar(500),
 status varchar(10) NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','DONE','REFUSED','CANCELLED')),
 decided_by uuid,decision_reason varchar(500),decided_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(status IN ('PENDING','CANCELLED') OR (decided_by IS NOT NULL AND decided_at IS NOT NULL)),
 CHECK(decided_by IS NULL OR decided_by<>account_id),
 CHECK(status<>'REFUSED' OR length(btrim(coalesce(decision_reason,'')))>=3)
);
CREATE INDEX m18_profile_requests_open ON medicuria_portal.profile_requests(cell_id,facility_id,status,created_at DESC);
CREATE INDEX m18_profile_requests_account ON medicuria_portal.profile_requests(cell_id,facility_id,account_id,created_at DESC);
CREATE FUNCTION medicuria_portal.profile_request_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'portal_profile_request_no_delete' USING ERRCODE='23514';END IF;
 IF ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.account_id,NEW.subject_ref,NEW.field_code,NEW.new_text,NEW.reason,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.account_id,OLD.subject_ref,OLD.field_code,OLD.new_text,OLD.reason,OLD.created_at)
  OR NEW.version<>OLD.version+1 OR OLD.status<>'PENDING' OR NEW.status NOT IN ('DONE','REFUSED','CANCELLED') THEN
  RAISE EXCEPTION 'portal_profile_request_change_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m18_profile_request_guard BEFORE UPDATE OR DELETE ON medicuria_portal.profile_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.profile_request_guard();
ALTER TABLE medicuria_portal.profile_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_portal.profile_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY cell_facility_boundary ON medicuria_portal.profile_requests TO medicuria_portal_runtime USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT,UPDATE ON medicuria_portal.profile_requests TO medicuria_portal_runtime;
REVOKE ALL ON FUNCTION medicuria_portal.profile_request_guard() FROM PUBLIC;
COMMIT;
