-- V004 - M30 clinical governance: one review record per module, workflow and version. Additive. Apply after V002.
-- Nothing in this file creates, copies or pre-fills an approval, and nothing here opens a module. The module gates stay where they are and stay closed.
BEGIN;
-- Competency of a reviewer for one module, confirmed by another person against the evidence of the professional body or the hospital.
CREATE TABLE medicuria_content.governance_competencies(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 reviewer_id uuid NOT NULL,
 module_id varchar(3) NOT NULL CHECK(module_id ~ '^M(0[1-9]|[1-3][0-9]|40)$'),
 qualification varchar(200) NOT NULL CHECK(length(btrim(qualification))>0),
 registration_ref varchar(120) NOT NULL CHECK(length(btrim(registration_ref))>0),
 evidence_ref varchar(300) NOT NULL CHECK(length(btrim(evidence_ref))>0),
 verified_by uuid NOT NULL CHECK(verified_by<>reviewer_id),
 verified_at timestamptz NOT NULL,
 valid_until timestamptz NOT NULL CHECK(valid_until>verified_at AND valid_until<=verified_at+interval '1096 days'),
 revoked_at timestamptz, revoked_by uuid, revoke_reason varchar(500),
 CHECK((revoked_at IS NULL)=(revoked_by IS NULL) AND (revoked_at IS NULL)=(revoke_reason IS NULL)),
 UNIQUE(cell_id,facility_id,id)
);
CREATE INDEX governance_competencies_reviewer ON medicuria_content.governance_competencies(cell_id,facility_id,reviewer_id,module_id);
-- What is to be reviewed. A material change is a new row with the next sequence number, so the newest row alone can be current.
CREATE TABLE medicuria_content.governance_submissions(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 module_id varchar(3) NOT NULL CHECK(module_id ~ '^M(0[1-9]|[1-3][0-9]|40)$'),
 workflow varchar(80) NOT NULL CHECK(workflow ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$'),
 sequence integer NOT NULL CHECK(sequence>=1),
 version_label varchar(80) NOT NULL CHECK(version_label ~ '^[A-Za-z0-9][A-Za-z0-9._+-]{0,79}$'),
 material_digest char(64) NOT NULL CHECK(material_digest ~ '^[0-9a-f]{64}$'),
 change_summary varchar(2000) NOT NULL CHECK(length(btrim(change_summary))>0),
 risk_assessment_ref varchar(300) NOT NULL CHECK(length(btrim(risk_assessment_ref))>0),
 evidence_refs text[] NOT NULL CHECK(cardinality(evidence_refs) BETWEEN 1 AND 20),
 author_id uuid NOT NULL,
 submitted_at timestamptz NOT NULL,
 UNIQUE(cell_id,facility_id,id),
 UNIQUE(cell_id,facility_id,module_id,workflow,sequence),
 UNIQUE(cell_id,facility_id,module_id,workflow,version_label)
);
CREATE TABLE medicuria_content.governance_decisions(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 submission_id uuid NOT NULL,
 competency_id uuid NOT NULL,
 material_digest char(64) NOT NULL,
 reviewer_id uuid NOT NULL,
 decision varchar(8) NOT NULL CHECK(decision IN('APPROVE','REJECT')),
 conditions varchar(2000),
 rationale varchar(2000) NOT NULL CHECK(length(btrim(rationale))>0),
 evidence_refs text[] NOT NULL CHECK(cardinality(evidence_refs) BETWEEN 1 AND 20),
 decided_at timestamptz NOT NULL,
 expires_at timestamptz,
 revoked_at timestamptz, revoked_by uuid, revoke_reason varchar(500),
 CHECK((decision='APPROVE')=(expires_at IS NOT NULL)),
 CHECK(expires_at IS NULL OR (expires_at>decided_at AND expires_at<=decided_at+interval '366 days')),
 CHECK(decision='APPROVE' OR conditions IS NULL),
 CHECK((revoked_at IS NULL)=(revoked_by IS NULL) AND (revoked_at IS NULL)=(revoke_reason IS NULL)),
 FOREIGN KEY(cell_id,facility_id,submission_id) REFERENCES medicuria_content.governance_submissions(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,competency_id) REFERENCES medicuria_content.governance_competencies(cell_id,facility_id,id)
);
CREATE UNIQUE INDEX governance_decisions_one_live ON medicuria_content.governance_decisions(cell_id,facility_id,submission_id,reviewer_id) WHERE revoked_at IS NULL;

-- Longest validity periods this facility allows. Append-only; the newest revision applies. No row means the documented defaults (1096 and 366 days), which are also the ceilings.
CREATE TABLE medicuria_content.governance_settings(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 revision integer NOT NULL CHECK(revision>=1),
 competency_max_days integer NOT NULL CHECK(competency_max_days BETWEEN 1 AND 1096),
 approval_max_days integer NOT NULL CHECK(approval_max_days BETWEEN 1 AND 366),
 actor_id uuid NOT NULL, changed_at timestamptz NOT NULL,
 PRIMARY KEY(cell_id,facility_id,revision)
);

CREATE FUNCTION medicuria_content.governance_decision_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE s medicuria_content.governance_submissions%ROWTYPE; c medicuria_content.governance_competencies%ROWTYPE;
BEGIN
 SELECT * INTO s FROM medicuria_content.governance_submissions WHERE id=NEW.submission_id AND cell_id=NEW.cell_id AND facility_id=NEW.facility_id;
 SELECT * INTO c FROM medicuria_content.governance_competencies WHERE id=NEW.competency_id AND cell_id=NEW.cell_id AND facility_id=NEW.facility_id;
 IF s.id IS NULL OR c.id IS NULL THEN RAISE EXCEPTION 'governance decision without its records' USING ERRCODE='23503'; END IF;
 IF NEW.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'a decision starts unrevoked' USING ERRCODE='23514'; END IF;
 IF NEW.reviewer_id=s.author_id OR c.verified_by=s.author_id THEN RAISE EXCEPTION 'the review is independent of the author' USING ERRCODE='23514'; END IF;
 IF NEW.material_digest<>s.material_digest THEN RAISE EXCEPTION 'the decision is for other material' USING ERRCODE='23514'; END IF;
 IF c.reviewer_id<>NEW.reviewer_id OR c.module_id<>s.module_id OR c.revoked_at IS NOT NULL OR c.valid_until<=NEW.decided_at THEN
  RAISE EXCEPTION 'no valid competency of this reviewer for this module' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM medicuria_content.governance_submissions n WHERE n.cell_id=s.cell_id AND n.facility_id=s.facility_id
   AND n.module_id=s.module_id AND n.workflow=s.workflow AND n.sequence>s.sequence) THEN
  RAISE EXCEPTION 'a newer version replaced this submission' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER governance_decisions_guard BEFORE INSERT ON medicuria_content.governance_decisions FOR EACH ROW EXECUTE FUNCTION medicuria_content.governance_decision_guard();
-- A decision and a competency are evidence: only the revocation columns may be filled, once.
CREATE FUNCTION medicuria_content.governance_revoke_only() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL
  AND to_jsonb(NEW)-'{revoked_at,revoked_by,revoke_reason}'::text[]=to_jsonb(OLD)-'{revoked_at,revoked_by,revoke_reason}'::text[] THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'governance evidence is append-only' USING ERRCODE='23514';
END $fn$;
DO $t$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['governance_competencies','governance_submissions','governance_decisions','governance_settings'] LOOP
  IF rel IN('governance_submissions','governance_settings') THEN
   EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON medicuria_content.%I FOR EACH ROW EXECUTE FUNCTION medicuria_content.forbid_mutation()',rel||'_immutable',rel);
  ELSE
   EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON medicuria_content.%I FOR EACH ROW EXECUTE FUNCTION medicuria_content.governance_revoke_only()',rel||'_revoke_only',rel);
   EXECUTE format('GRANT UPDATE(revoked_at,revoked_by,revoke_reason) ON medicuria_content.%I TO medicuria_content_runtime',rel);
  END IF;
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON medicuria_content.%I FOR EACH STATEMENT EXECUTE FUNCTION medicuria_content.forbid_mutation()',rel||'_no_truncate',rel);
  EXECUTE format('REVOKE ALL ON medicuria_content.%I FROM PUBLIC',rel);
  EXECUTE format('GRANT SELECT,INSERT ON medicuria_content.%I TO medicuria_content_runtime',rel);
  EXECUTE format('ALTER TABLE medicuria_content.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_content.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('CREATE POLICY content_scoped_access ON medicuria_content.%I FOR ALL TO medicuria_content_runtime '||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $t$;
-- Tables created after the cell write fence get its trigger at once (the production migrator repeats this after every run).
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_content_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_content_fence.m39_attach_cell_write_fence(); END IF;
END $fence$;
COMMIT;
