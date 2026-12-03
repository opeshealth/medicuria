-- Decisions 15, 20 and 23: the exact text of an operative summary (print P13), built by the server from the recorded case and stored in versions.
-- Only the responsible surgeon of the case can sign it (V181 signature). A correction is a further version that needs its own signature.
BEGIN;
CREATE TABLE medicuria_operations.m14_operative_summaries(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 case_id uuid NOT NULL,
 summary_version bigint NOT NULL CHECK(summary_version>=1),
 language varchar(2) NOT NULL CHECK(language IN('en','fr')),
 amendment varchar(2000),
 body_text text NOT NULL CHECK(octet_length(body_text) BETWEEN 1 AND 524288),
 content_digest char(64) NOT NULL CHECK(content_digest ~ '^[0-9a-f]{64}$'),
 prepared_by uuid NOT NULL,
 prepared_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,case_id,summary_version),
 CONSTRAINT m14_summary_amendment CHECK((summary_version=1)=(amendment IS NULL) AND (amendment IS NULL OR length(btrim(amendment))>0)),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id)
);
CREATE FUNCTION medicuria_operations.m14_summary_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.content_digest IS DISTINCT FROM encode(sha256(convert_to(NEW.body_text,'UTF8')),'hex') THEN RAISE EXCEPTION 'm14_summary_digest_mismatch'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_cases c JOIN medicuria_operations.m14_operative_outcomes o USING(cell_id,facility_id,case_id)
   WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.case_id=NEW.case_id AND c.state IN('RECOVERY','COMPLETED')) THEN
  RAISE EXCEPTION 'm14_summary_outcome_missing'; END IF;
 IF NEW.summary_version<>1+(SELECT COALESCE(max(s.summary_version),0) FROM medicuria_operations.m14_operative_summaries s
   WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id AND s.case_id=NEW.case_id) THEN RAISE EXCEPTION 'm14_summary_version_invalid'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_operative_summaries_guard BEFORE INSERT ON medicuria_operations.m14_operative_summaries FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_summary_guard();
CREATE TRIGGER m14_operative_summaries_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m14_operative_summaries FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
CREATE TRIGGER m14_operative_summaries_no_truncate BEFORE TRUNCATE ON medicuria_operations.m14_operative_summaries FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
ALTER TABLE medicuria_operations.m14_operative_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.m14_operative_summaries FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.m14_operative_summaries FROM PUBLIC;
CREATE POLICY operations_scoped_domain ON medicuria_operations.m14_operative_summaries FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.m14_operative_summaries TO medicuria_operations_runtime;

-- The function of V181 with the operative summary added: latest version, same digest, signed by the surgeon of the case.
CREATE OR REPLACE FUNCTION medicuria_operations.m31_signature_subject_ok(s medicuria_operations.m31_signatures) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT CASE WHEN s.subject_type='M14_OPERATIVE_SUMMARY' THEN s.signature_role='AUTHOR' AND EXISTS(SELECT 1 FROM medicuria_operations.m14_operative_summaries m
   JOIN medicuria_operations.m14_cases c USING(cell_id,facility_id,case_id) WHERE m.cell_id=s.cell_id AND m.facility_id=s.facility_id AND m.case_id=s.subject_id
   AND m.summary_version=s.subject_version AND m.content_digest=s.content_digest AND c.surgeon_id=s.signer_id
   AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_operative_summaries l WHERE l.cell_id=m.cell_id AND l.facility_id=m.facility_id AND l.case_id=m.case_id
    AND l.summary_version>m.summary_version))
 WHEN s.signature_role='AUTHOR' THEN EXISTS(SELECT 1 FROM medicuria_operations.items i JOIN medicuria_operations.document_renditions r ON r.cell_id=i.cell_id
    AND r.facility_id=i.facility_id AND r.item_id=i.id AND r.content_digest=s.content_digest WHERE i.cell_id=s.cell_id AND i.facility_id=s.facility_id
    AND i.id=s.subject_id AND i.module_id='M31' AND i.record_type='DOCUMENT' AND i.status IN('DOCUMENT_DRAFT','DOCUMENT_AMENDED')
    AND i.version+1=s.subject_version AND i.fields->>'contentDigest'=s.content_digest)
 ELSE EXISTS(SELECT 1 FROM medicuria_operations.items i JOIN medicuria_operations.document_versions v ON v.cell_id=i.cell_id AND v.facility_id=i.facility_id
    AND v.item_id=i.id WHERE i.cell_id=s.cell_id AND i.facility_id=s.facility_id AND i.id=s.subject_id AND i.status='DOCUMENT_SIGNED'
    AND v.document_version=s.subject_version AND v.disposition IN('SIGNED','RESIGNED') AND v.content_digest=s.content_digest AND v.actor_id<>s.signer_id
    AND NOT EXISTS(SELECT 1 FROM medicuria_operations.document_versions l WHERE l.cell_id=v.cell_id AND l.facility_id=v.facility_id AND l.item_id=v.item_id
     AND l.document_version>v.document_version)) END
$f$;
SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
