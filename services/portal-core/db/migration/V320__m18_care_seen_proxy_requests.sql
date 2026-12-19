-- MEDICURIA M18 V320: drawing 20 "My care" mark-as-seen, and the patient's own request for family access.
-- care_seen: append-only marks; a seen item leaves the patient's "My care" list. Nothing clinical changes.
-- proxy_requests: the patient names a person and asks for access; a different staff member decides. Approval creates
-- the real proxy grant through the existing two-person grant flow (proxy_grants); this table never grants anything.
-- Nobody decides their own request: decided_by is a staff id and the patient account is the requester.
BEGIN;
CREATE TABLE medicuria_portal.care_seen(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 account_id uuid NOT NULL,subject_ref uuid NOT NULL,
 item_kind varchar(20) NOT NULL CHECK(item_kind IN ('APPOINTMENT','MESSAGE','CORRECTION')),
 item_id uuid NOT NULL,
 version bigint NOT NULL DEFAULT 1 CHECK(version=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,account_id,item_kind,item_id)
);
CREATE FUNCTION medicuria_portal.care_seen_append_only() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'portal_care_seen_append_only' USING ERRCODE='23514';END $f$;
CREATE TRIGGER m18_care_seen_append_only BEFORE UPDATE OR DELETE ON medicuria_portal.care_seen
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.care_seen_append_only();

CREATE TABLE medicuria_portal.proxy_requests(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 subject_ref uuid NOT NULL,requested_by uuid NOT NULL,
 person_name varchar(160) NOT NULL CHECK(length(btrim(person_name))>=2),
 relationship_code varchar(64) NOT NULL CHECK(relationship_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 evidence_text varchar(160) NOT NULL CHECK(length(btrim(evidence_text))>=3),
 scopes text[] NOT NULL CHECK(cardinality(scopes) BETWEEN 1 AND 32),
 until_date date NOT NULL,
 status varchar(10) NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','ACCEPTED','REFUSED','WITHDRAWN')),
 decided_by uuid,decision_reason varchar(500),decided_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(status IN ('PENDING','WITHDRAWN') OR (decided_by IS NOT NULL AND decided_at IS NOT NULL)),
 CHECK(decided_by IS NULL OR decided_by<>requested_by),
 CHECK(status<>'REFUSED' OR length(btrim(coalesce(decision_reason,'')))>=3)
);
CREATE INDEX m18_proxy_requests_open ON medicuria_portal.proxy_requests(cell_id,facility_id,status,created_at DESC);
CREATE FUNCTION medicuria_portal.proxy_request_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'portal_proxy_request_no_delete' USING ERRCODE='23514';END IF;
 IF ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.subject_ref,NEW.requested_by,NEW.person_name,NEW.relationship_code,
   NEW.evidence_text,NEW.scopes,NEW.until_date,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.subject_ref,OLD.requested_by,OLD.person_name,OLD.relationship_code,
   OLD.evidence_text,OLD.scopes,OLD.until_date,OLD.created_at)
  OR NEW.version<>OLD.version+1 OR OLD.status<>'PENDING' OR NEW.status NOT IN ('ACCEPTED','REFUSED','WITHDRAWN') THEN
  RAISE EXCEPTION 'portal_proxy_request_change_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m18_proxy_request_guard BEFORE UPDATE OR DELETE ON medicuria_portal.proxy_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.proxy_request_guard();

DO $policy$ DECLARE name text; BEGIN
 FOREACH name IN ARRAY ARRAY['care_seen','proxy_requests'] LOOP
  EXECUTE format('ALTER TABLE medicuria_portal.%I ENABLE ROW LEVEL SECURITY',name);
  EXECUTE format('ALTER TABLE medicuria_portal.%I FORCE ROW LEVEL SECURITY',name);
  EXECUTE format('CREATE POLICY cell_facility_boundary ON medicuria_portal.%I TO medicuria_portal_runtime USING
   (cell_id::text=current_setting(''medicuria.cell'',true) AND
    facility_id::text=current_setting(''medicuria.facility'',true))
   WITH CHECK (cell_id::text=current_setting(''medicuria.cell'',true) AND
    facility_id::text=current_setting(''medicuria.facility'',true))',name);
 END LOOP;
END $policy$;
GRANT SELECT,INSERT ON medicuria_portal.care_seen TO medicuria_portal_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_portal.proxy_requests TO medicuria_portal_runtime;
REVOKE ALL ON FUNCTION medicuria_portal.care_seen_append_only() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_portal.proxy_request_guard() FROM PUBLIC;
COMMIT;
