-- E1c2 REVIEW CANDIDATE. Requires V104/V105; no production activation or grants.
-- Existing episode identities, narrative rows, package constraints, and clinical lifecycle stay unchanged.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='5min';
-- One explicit immutable binding to an already installed compiled definition, never inferred
-- from the presence of a package file. A future separately approved activation/episode owner
-- adapter must commission the binding; it is NOT itself proof of current clinical authority.
CREATE TABLE medicuria_specialty.typed_episode_bindings (
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 episode_id uuid NOT NULL, patient_ref uuid NOT NULL, package_code varchar(24) NOT NULL,
 installation_id uuid NOT NULL REFERENCES medicuria_specialty.compiled_definition_installations(id),
 definition_revision integer NOT NULL CHECK(definition_revision BETWEEN 1 AND 1000000),
 definition_sha256 varchar(64) NOT NULL CHECK(definition_sha256 ~ '^[0-9a-f]{64}$'),
 activation_ref uuid NOT NULL, commissioned_by uuid NOT NULL, commissioning_evidence_sha256 varchar(64) NOT NULL CHECK(commissioning_evidence_sha256 ~ '^[0-9a-f]{64}$'),
 bound_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id), UNIQUE(cell_id,facility_id,episode_id),
 FOREIGN KEY(cell_id,facility_id,episode_id) REFERENCES medicuria_specialty.episodes(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,package_code,definition_revision) REFERENCES medicuria_specialty.compiled_definition_installations(cell_id,facility_id,package_code,definition_revision)
);
CREATE TABLE medicuria_specialty.typed_clinical_records (
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, actor_id uuid NOT NULL, command_id uuid NOT NULL,
 binding_id uuid NOT NULL, episode_id uuid NOT NULL, patient_ref uuid NOT NULL,
 stage varchar(20) NOT NULL CHECK(stage IN ('ASSESSMENT','TREATMENT','FOLLOWUP')),
 content_revision integer NOT NULL CHECK(content_revision>=1),
 definition_sha256 varchar(64) NOT NULL CHECK(definition_sha256 ~ '^[0-9a-f]{64}$'),
 request_sha256 varchar(64) NOT NULL CHECK(request_sha256 ~ '^[0-9a-f]{64}$'),
 request_utf8 text NOT NULL CHECK(octet_length(request_utf8) BETWEEN 1 AND 32768),
 supersedes_id uuid, assignment_id uuid NOT NULL, activation_ref uuid NOT NULL,
 authority_evidence_sha256 varchar(64) NOT NULL CHECK(authority_evidence_sha256 ~ '^[0-9a-f]{64}$'),
 authority_checked_at timestamptz NOT NULL, authority_valid_until timestamptz NOT NULL, grant_expires_at timestamptz NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,actor_id,command_id),
 UNIQUE(cell_id,facility_id,binding_id,stage,content_revision),
 UNIQUE(cell_id,facility_id,binding_id,stage,id),
 UNIQUE(cell_id,facility_id,binding_id,stage,supersedes_id),
 FOREIGN KEY(cell_id,facility_id,binding_id) REFERENCES medicuria_specialty.typed_episode_bindings(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,episode_id) REFERENCES medicuria_specialty.episodes(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,binding_id,stage,supersedes_id) REFERENCES medicuria_specialty.typed_clinical_records(cell_id,facility_id,binding_id,stage,id),
 CHECK(supersedes_id IS NULL OR supersedes_id<>id),
 CHECK(request_sha256=encode(sha256(convert_to(request_utf8,'UTF8')),'hex')),
 CHECK(authority_checked_at<=recorded_at AND recorded_at-authority_checked_at<=interval '30 seconds'
  AND recorded_at<authority_valid_until AND authority_valid_until<=authority_checked_at+interval '30 seconds'
  AND authority_valid_until<=grant_expires_at AND recorded_at<grant_expires_at),
 CHECK((jsonb_typeof(request_utf8::jsonb)='object'
  AND request_utf8::jsonb->>'commandId'=command_id::text
  AND request_utf8::jsonb->>'episodeRef'=episode_id::text
  AND request_utf8::jsonb->>'patientRef'=patient_ref::text
  AND request_utf8::jsonb->>'definitionDigest'=definition_sha256
  AND request_utf8::jsonb->>'stage'=stage
  AND request_utf8::jsonb->>'expectedContentRevision'=(content_revision-1)::text
  AND request_utf8::jsonb ? 'supersedesId' AND request_utf8::jsonb ? 'correctionReason'
  AND (request_utf8::jsonb->>'supersedesId') IS NOT DISTINCT FROM supersedes_id::text
  AND ((supersedes_id IS NULL AND jsonb_typeof(request_utf8::jsonb->'correctionReason')='null') OR
       (supersedes_id IS NOT NULL AND jsonb_typeof(request_utf8::jsonb->'correctionReason')='string'
        AND length(btrim(request_utf8::jsonb->>'correctionReason')) BETWEEN 1 AND 1000))
  AND jsonb_typeof(request_utf8::jsonb->'answers')='object' AND request_utf8::jsonb->'answers'<>'{}'::jsonb) IS TRUE)
);
-- No new credential is provisioned. These policies do not themselves grant privileges.
-- Role names are compared as text to allow additive migration before role commissioning.
ALTER TABLE medicuria_specialty.typed_episode_bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_specialty.typed_episode_bindings FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_specialty.typed_clinical_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_specialty.typed_clinical_records FORCE ROW LEVEL SECURITY;
CREATE POLICY m17_typed_binding_read ON medicuria_specialty.typed_episode_bindings FOR SELECT USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true)
 AND (current_user IN ('medicuria_specialty_typed_writer','medicuria_specialty_typed_commissioner') OR
 current_user=pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid='medicuria_specialty.typed_episode_bindings'::regclass))));
CREATE POLICY m17_typed_binding_insert ON medicuria_specialty.typed_episode_bindings FOR INSERT WITH CHECK
 (current_user='medicuria_specialty_typed_commissioner' AND session_user=current_user AND cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
CREATE POLICY m17_typed_record_read ON medicuria_specialty.typed_clinical_records FOR SELECT USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true)
 AND (current_user='medicuria_specialty_typed_writer' OR current_user=pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid='medicuria_specialty.typed_clinical_records'::regclass))));
CREATE POLICY m17_typed_record_insert ON medicuria_specialty.typed_clinical_records FOR INSERT WITH CHECK
 (current_user='medicuria_specialty_typed_writer' AND session_user=current_user AND cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
-- Only scoped reads of the exact installed definitions, for the future typed adapter.
-- Existing installation INSERT policies remain unmodified. No SELECT grants added here.
CREATE POLICY m17_typed_install_definition_read ON medicuria_specialty.compiled_definition_installations FOR SELECT USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true)
 AND (current_user IN ('medicuria_specialty_typed_writer','medicuria_specialty_typed_commissioner') OR
 current_user=pg_get_userbyid((SELECT relowner FROM pg_class WHERE oid='medicuria_specialty.compiled_definition_installations'::regclass))));
REVOKE ALL ON medicuria_specialty.typed_episode_bindings,medicuria_specialty.typed_clinical_records FROM PUBLIC,medicuria_specialty_runtime;
CREATE TRIGGER m17_typed_binding_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON medicuria_specialty.typed_episode_bindings FOR EACH STATEMENT EXECUTE FUNCTION medicuria_specialty.immutable();
CREATE TRIGGER m17_typed_record_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON medicuria_specialty.typed_clinical_records FOR EACH STATEMENT EXECUTE FUNCTION medicuria_specialty.immutable();
-- These fixed trigger functions lock the existing owner episode without granting UPDATE
-- on the clinical episode to the future typed writer. All names are schema-qualified.
CREATE FUNCTION medicuria_specialty.guard_typed_binding() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $guard$
DECLARE e medicuria_specialty.episodes; d medicuria_specialty.compiled_definition_installations;
BEGIN
 IF TG_OP<>'INSERT' OR session_user<>'medicuria_specialty_typed_commissioner' OR NEW.cell_id::text IS DISTINCT FROM current_setting('medicuria.cell',true) OR NEW.facility_id::text IS DISTINCT FROM current_setting('medicuria.facility',true) THEN
  RAISE EXCEPTION 'm17_typed_commission_scope_denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO e FROM medicuria_specialty.episodes WHERE (cell_id,facility_id,id)=(NEW.cell_id,NEW.facility_id,NEW.episode_id) FOR SHARE;
 SELECT * INTO d FROM medicuria_specialty.compiled_definition_installations WHERE (cell_id,facility_id,id)=(NEW.cell_id,NEW.facility_id,NEW.installation_id);
 IF e.id IS NULL OR d.id IS NULL OR e.patient_ref<>NEW.patient_ref OR e.package_code<>NEW.package_code OR e.status NOT IN ('ASSESSED','TREATMENT_FOLLOWUP')
 OR d.package_code<>NEW.package_code OR d.definition_revision<>NEW.definition_revision OR d.definition_sha256<>NEW.definition_sha256 THEN
  RAISE EXCEPTION 'm17_typed_binding_mismatch' USING ERRCODE='23514'; END IF;
 NEW.bound_at:=clock_timestamp(); RETURN NEW;
END $guard$;
CREATE TRIGGER m17_typed_binding_guard BEFORE INSERT ON medicuria_specialty.typed_episode_bindings FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.guard_typed_binding();
CREATE FUNCTION medicuria_specialty.guard_typed_record() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $guard$
DECLARE b medicuria_specialty.typed_episode_bindings; e medicuria_specialty.episodes; last_revision integer; prior integer;
BEGIN
 IF TG_OP<>'INSERT' OR session_user<>'medicuria_specialty_typed_writer' OR NEW.cell_id::text IS DISTINCT FROM current_setting('medicuria.cell',true) OR NEW.facility_id::text IS DISTINCT FROM current_setting('medicuria.facility',true) THEN
  RAISE EXCEPTION 'm17_typed_write_scope_denied' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(concat_ws('|','m17typed-stream',NEW.cell_id,NEW.facility_id,NEW.episode_id,NEW.stage),17));
 SELECT * INTO b FROM medicuria_specialty.typed_episode_bindings WHERE (cell_id,facility_id,id)=(NEW.cell_id,NEW.facility_id,NEW.binding_id);
 SELECT * INTO e FROM medicuria_specialty.episodes WHERE (cell_id,facility_id,id)=(NEW.cell_id,NEW.facility_id,NEW.episode_id) FOR SHARE;
 IF b.id IS NULL OR e.id IS NULL OR b.episode_id<>NEW.episode_id OR b.patient_ref<>NEW.patient_ref OR e.patient_ref<>NEW.patient_ref OR e.package_code<>b.package_code
 OR b.activation_ref<>NEW.activation_ref OR b.definition_sha256<>NEW.definition_sha256
 OR (NEW.request_utf8::jsonb->>'packageCode') IS DISTINCT FROM b.package_code
 OR (NEW.request_utf8::jsonb->>'definitionRevision') IS DISTINCT FROM b.definition_revision::text
 OR NOT (e.status='TREATMENT_FOLLOWUP' OR (e.status='ASSESSED' AND NEW.stage='ASSESSMENT')) THEN
  RAISE EXCEPTION 'm17_typed_record_binding_mismatch' USING ERRCODE='23514'; END IF;
 SELECT coalesce(max(content_revision),0) INTO last_revision FROM medicuria_specialty.typed_clinical_records
  WHERE (cell_id,facility_id,binding_id,stage)=(NEW.cell_id,NEW.facility_id,NEW.binding_id,NEW.stage);
 IF NEW.content_revision::bigint<>last_revision::bigint+1 THEN RAISE EXCEPTION 'm17_typed_content_stale' USING ERRCODE='23514'; END IF;
 IF NEW.supersedes_id IS NOT NULL THEN
  SELECT content_revision INTO prior FROM medicuria_specialty.typed_clinical_records WHERE (cell_id,facility_id,binding_id,stage,id)=(NEW.cell_id,NEW.facility_id,NEW.binding_id,NEW.stage,NEW.supersedes_id);
  IF prior IS NULL OR prior>=NEW.content_revision OR EXISTS(SELECT 1 FROM medicuria_specialty.typed_clinical_records WHERE (cell_id,facility_id,binding_id,stage,supersedes_id)=(NEW.cell_id,NEW.facility_id,NEW.binding_id,NEW.stage,NEW.supersedes_id)) THEN
   RAISE EXCEPTION 'm17_typed_correction_target_denied' USING ERRCODE='23514'; END IF;
 END IF;
 -- Time after obtaining locks, not a user-supplied value. Proof expiry enforced by CHECK.
 NEW.recorded_at:=clock_timestamp(); RETURN NEW;
END $guard$;
CREATE TRIGGER m17_typed_record_guard BEFORE INSERT ON medicuria_specialty.typed_clinical_records FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.guard_typed_record();
-- Recheck wall-clock validity at deferred constraint evaluation, normally at commit.
-- The commissioned adapter MUST NOT force deferred constraints early, and must hold
-- the external revocation-safe authority lease through the actual commit outcome.
CREATE FUNCTION medicuria_specialty.check_typed_commit_deadline() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $deadline$
BEGIN
 IF clock_timestamp()>=NEW.authority_valid_until OR clock_timestamp()>=NEW.grant_expires_at THEN
  RAISE EXCEPTION 'm17_typed_commit_authority_expired' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $deadline$;
CREATE CONSTRAINT TRIGGER m17_typed_commit_deadline AFTER INSERT ON medicuria_specialty.typed_clinical_records
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.check_typed_commit_deadline();
CREATE FUNCTION medicuria_specialty.audit_typed_record() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $audit$
DECLARE event_id uuid:=gen_random_uuid();
BEGIN
 IF TG_OP<>'INSERT' OR session_user<>'medicuria_specialty_typed_writer' OR NEW.cell_id::text IS DISTINCT FROM current_setting('medicuria.cell',true) OR NEW.facility_id::text IS DISTINCT FROM current_setting('medicuria.facility',true) THEN RAISE EXCEPTION 'm17_typed_audit_scope_denied' USING ERRCODE='42501'; END IF;
 INSERT INTO medicuria_specialty.audit_events(id,cell_id,facility_id,aggregate_id,action,version,actor_id,command_id)
 VALUES(event_id,NEW.cell_id,NEW.facility_id,NEW.id,CASE WHEN NEW.supersedes_id IS NULL THEN 'TYPED_RECORD_RECORDED' ELSE 'TYPED_RECORD_CORRECTED' END,NEW.content_revision,NEW.actor_id,NEW.command_id);
 -- No clinical values, patient name, diagnosis, correction text, or request bytes in outbox.
 INSERT INTO medicuria_specialty.outbox(id,cell_id,facility_id,aggregate_id,event_type,payload)
 VALUES(event_id,NEW.cell_id,NEW.facility_id,NEW.id,'m17.typed_record.recorded',jsonb_build_object('id',NEW.id,'revision',NEW.content_revision));
 RETURN NEW;
END $audit$;
CREATE TRIGGER m17_typed_record_audit AFTER INSERT ON medicuria_specialty.typed_clinical_records FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.audit_typed_record();
REVOKE ALL ON FUNCTION medicuria_specialty.guard_typed_binding(),medicuria_specialty.guard_typed_record(),medicuria_specialty.audit_typed_record(),medicuria_specialty.check_typed_commit_deadline() FROM PUBLIC,medicuria_specialty_runtime;
SELECT medicuria_specialty_fence.m39_attach_cell_write_fence();
DO $coverage$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_specialty_fence.m39_unfenced_tables()) THEN RAISE EXCEPTION 'm17_typed_fence_incomplete'; END IF;
END $coverage$;
COMMIT;
