-- M17 Specialty clinical packages: episode core (PostgreSQL). Built at product-owner direction; source unknown (Issue #71).
-- No clinical protocol, threshold, score or code set is defined here: all clinical content is configured data that ships EMPTY.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_specialty_runtime'
  AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit
  AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication)
 THEN RAISE EXCEPTION 'm17_restricted_specialty_role_required';END IF;
END $guard$;
CREATE SCHEMA medicuria_specialty;REVOKE ALL ON SCHEMA medicuria_specialty FROM PUBLIC;
CREATE TABLE medicuria_specialty.episodes(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 patient_ref uuid NOT NULL,
 package_code varchar(24) NOT NULL CHECK(package_code IN('OBGYN','PEDIATRICS_NEONATOLOGY','CARDIOLOGY',
  'DENTISTRY','DERMATOLOGY','ENDOCRINOLOGY_CHRONIC','ONCOLOGY','REHABILITATION')),
 pathway_id uuid NOT NULL,referral_ref uuid,responsible_clinician uuid NOT NULL,team_note varchar(240),
 episode_start date NOT NULL,
 status varchar(20) NOT NULL DEFAULT 'REGISTERED'
 CHECK(status IN('REGISTERED','ASSESSED','TREATMENT_FOLLOWUP','CLOSED','CANCELLED')),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 enrolled_by uuid NOT NULL,assessed_at timestamptz,treatment_started_at timestamptz,
 closed_by uuid,closed_at timestamptz,closure_reason_code varchar(64),
 transfer_facility uuid,outcome jsonb CHECK(outcome IS NULL OR jsonb_typeof(outcome)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 CHECK(status NOT IN('ASSESSED','TREATMENT_FOLLOWUP') OR assessed_at IS NOT NULL),
 CHECK(status<>'TREATMENT_FOLLOWUP' OR treatment_started_at IS NOT NULL),
 CHECK(status NOT IN('CLOSED','CANCELLED') OR (closed_at IS NOT NULL AND closed_by IS NOT NULL AND closure_reason_code IS NOT NULL))
);
CREATE INDEX m17_episode_worklist ON medicuria_specialty.episodes(cell_id,facility_id,status,created_at DESC);
CREATE INDEX m17_episode_patient ON medicuria_specialty.episodes(cell_id,facility_id,patient_ref,created_at DESC);
CREATE TABLE medicuria_specialty.assessments(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,episode_id uuid NOT NULL,
 kind_code varchar(64) NOT NULL CHECK(kind_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 content jsonb NOT NULL CHECK(jsonb_typeof(content)='object'),
 content_sha256 char(64) NOT NULL CHECK(content_sha256 ~ '^[0-9a-f]{64}$'),
 supersedes_id uuid,recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,episode_id) REFERENCES medicuria_specialty.episodes(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,supersedes_id) REFERENCES medicuria_specialty.assessments(cell_id,facility_id,id)
);
CREATE INDEX m17_assessment_episode ON medicuria_specialty.assessments(cell_id,facility_id,episode_id,recorded_at DESC);
CREATE TABLE medicuria_specialty.transition_events(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 episode_id uuid NOT NULL,from_status varchar(20) NOT NULL,to_status varchar(20) NOT NULL,
 actor_id uuid NOT NULL,version bigint NOT NULL CHECK(version>=1),reason_code varchar(64),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,episode_id) REFERENCES medicuria_specialty.episodes(cell_id,facility_id,id),
 UNIQUE(cell_id,facility_id,episode_id,version)
);
CREATE TABLE medicuria_specialty.commands(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,actor_id uuid NOT NULL,command_id uuid NOT NULL,
 request_hash char(64) NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 response jsonb,http_status int CHECK(http_status BETWEEN 100 AND 599),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,actor_id,command_id),
 CHECK((response IS NULL)=(http_status IS NULL))
);
CREATE TABLE medicuria_specialty.audit_events(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 aggregate_id uuid NOT NULL,action varchar(64) NOT NULL,
 version bigint NOT NULL,actor_id uuid NOT NULL,command_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE medicuria_specialty.outbox(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 aggregate_id uuid NOT NULL,event_type varchar(80) NOT NULL,payload jsonb NOT NULL
 CHECK(jsonb_typeof(payload)='object'),created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(id) REFERENCES medicuria_specialty.audit_events(id)
);
CREATE FUNCTION medicuria_specialty.immutable() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'm17_immutable_history' USING ERRCODE='23514';END $f$;
CREATE TRIGGER m17_transition_immutable BEFORE UPDATE OR DELETE ON medicuria_specialty.transition_events
 FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.immutable();
CREATE TRIGGER m17_audit_immutable BEFORE UPDATE OR DELETE ON medicuria_specialty.audit_events
 FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.immutable();
CREATE TRIGGER m17_outbox_immutable BEFORE UPDATE OR DELETE ON medicuria_specialty.outbox
 FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.immutable();
CREATE TRIGGER m17_assessment_immutable BEFORE UPDATE OR DELETE ON medicuria_specialty.assessments
 FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.immutable();
CREATE FUNCTION medicuria_specialty.assessment_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE s text;
BEGIN
 SELECT status INTO s FROM medicuria_specialty.episodes WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND id=NEW.episode_id;
 IF s IS NULL OR s NOT IN('REGISTERED','ASSESSED','TREATMENT_FOLLOWUP') THEN
  RAISE EXCEPTION 'm17_assessment_episode_not_open' USING ERRCODE='23514';END IF;
 IF NEW.supersedes_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM medicuria_specialty.assessments a
  WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.id=NEW.supersedes_id AND a.episode_id=NEW.episode_id)
 THEN RAISE EXCEPTION 'm17_supersedes_other_episode' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m17_assessment_guard BEFORE INSERT ON medicuria_specialty.assessments
 FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.assessment_guard();
CREATE FUNCTION medicuria_specialty.episode_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm17_episode_delete_denied' USING ERRCODE='23514';END IF;
 IF NEW.version<>OLD.version+1 OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.patient_ref,NEW.package_code,
  NEW.pathway_id,NEW.referral_ref,NEW.responsible_clinician,NEW.episode_start,NEW.enrolled_by,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,OLD.package_code,
  OLD.pathway_id,OLD.referral_ref,OLD.responsible_clinician,OLD.episode_start,OLD.enrolled_by,OLD.created_at)
  OR NOT(
  (OLD.status='REGISTERED' AND NEW.status IN('ASSESSED','CANCELLED')) OR
  (OLD.status='ASSESSED' AND NEW.status='TREATMENT_FOLLOWUP') OR
  (OLD.status='TREATMENT_FOLLOWUP' AND NEW.status='CLOSED'))
 THEN RAISE EXCEPTION 'm17_invalid_episode_transition' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m17_episode_guard BEFORE UPDATE OR DELETE ON medicuria_specialty.episodes
 FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.episode_guard();
COMMIT;
