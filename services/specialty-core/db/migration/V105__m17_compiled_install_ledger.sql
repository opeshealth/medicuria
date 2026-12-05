-- E1b2b candidate: inactive compiled-definition ledger. No current review draft is eligible.
-- Do NOT change V100-V104, the legacy episode tables, or the eight-code runtime allowlists.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';
CREATE TABLE medicuria_specialty.compiled_definition_installations (
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 actor_id uuid NOT NULL, command_id uuid NOT NULL,
 request_sha256 varchar(64) NOT NULL CHECK(request_sha256 ~ '^[0-9a-f]{64}$'),
 package_id varchar(7) NOT NULL, package_code varchar(24) NOT NULL,
 definition_revision integer NOT NULL CHECK(definition_revision BETWEEN 1 AND 1000000),
 predecessor_sha256 varchar(64) NOT NULL CHECK(predecessor_sha256='' OR predecessor_sha256 ~ '^[0-9a-f]{64}$'),
 definition_utf8 text NOT NULL CHECK(octet_length(definition_utf8) BETWEEN 1 AND 65536),
 definition_sha256 varchar(64) NOT NULL CHECK(definition_sha256 ~ '^[0-9a-f]{64}$'),
 release_manifest bytea NOT NULL CHECK(octet_length(release_manifest) BETWEEN 1 AND 8192),
 release_signature bytea NOT NULL CHECK(octet_length(release_signature) BETWEEN 1 AND 1024),
 signer_sha256 varchar(64) NOT NULL CHECK(signer_sha256 ~ '^[0-9a-f]{64}$'),
 compiler_evidence_sha256 varchar(64) NOT NULL CHECK(compiler_evidence_sha256 ~ '^[0-9a-f]{64}$'),
 trust_valid_until timestamptz NOT NULL, compiler_valid_until timestamptz NOT NULL, earliest_evidence_at timestamptz NOT NULL,
 m30_submission_id uuid NOT NULL, m30_decision_id uuid NOT NULL, m30_author_id uuid NOT NULL,
 m30_reviewer_id uuid NOT NULL, m30_competency_verifier_id uuid NOT NULL,
 m30_decision_expires_at timestamptz NOT NULL, m30_competency_expires_at timestamptz NOT NULL,
 operation_id uuid NOT NULL, operation_approval_id uuid NOT NULL, operation_approver_id uuid NOT NULL, operation_initiator_id uuid NOT NULL,
 operation_expires_at timestamptz NOT NULL,
 authority_checked_at timestamptz NOT NULL, grant_expires_at timestamptz NOT NULL, installed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 -- Historical install evidence only: no ACTIVE state and no FK exposing these definitions to existing episodes.
 disposition text NOT NULL DEFAULT 'INSTALLED_INACTIVE' CHECK(disposition='INSTALLED_INACTIVE'),
 UNIQUE(cell_id,facility_id,actor_id,command_id),
 UNIQUE(cell_id,facility_id,package_code,definition_revision),
 UNIQUE(cell_id,facility_id,operation_id), UNIQUE(cell_id,facility_id,operation_approval_id),
 CHECK((definition_revision=1 AND predecessor_sha256='') OR (definition_revision>1 AND predecessor_sha256<>'')),
 CHECK(m30_author_id<>m30_reviewer_id AND m30_author_id<>m30_competency_verifier_id AND m30_reviewer_id<>m30_competency_verifier_id
   AND actor_id<>m30_reviewer_id AND operation_approver_id<>operation_initiator_id AND operation_approver_id<>actor_id AND operation_approver_id<>m30_author_id AND operation_approver_id<>m30_reviewer_id),
 CHECK(authority_checked_at<=installed_at AND installed_at-authority_checked_at<=interval '30 seconds'
   AND earliest_evidence_at<=authority_checked_at AND installed_at-earliest_evidence_at<=interval '30 seconds'
   AND installed_at<trust_valid_until AND installed_at<compiler_valid_until AND installed_at<m30_decision_expires_at AND installed_at<m30_competency_expires_at AND installed_at<operation_expires_at AND installed_at<grant_expires_at),
 CHECK(definition_sha256=encode(sha256(convert_to(definition_utf8,'UTF8')),'hex')),
 CHECK((jsonb_typeof(definition_utf8::jsonb)='object'
   AND definition_utf8::jsonb->>'schemaVersion'='medicuria.m17.compiled-definition.v1'
   AND definition_utf8::jsonb->>'purpose'='CLINICAL_DEFINITION'
   AND definition_utf8::jsonb->>'packageId'=package_id
   AND definition_utf8::jsonb->>'packageCode'=package_code
   AND definition_utf8::jsonb->>'definitionRevision'=definition_revision::text
   AND definition_utf8::jsonb->>'predecessorSha256'=predecessor_sha256
   AND jsonb_typeof(definition_utf8::jsonb->'stages')='array'
   AND jsonb_array_length(definition_utf8::jsonb->'stages')=3
   AND NOT (definition_utf8::jsonb ? 'activation')
   AND NOT (definition_utf8::jsonb ? 'clinicalApproval')) IS TRUE),
 CHECK(
    (package_id='M17-P01' AND package_code='OBGYN') OR
    (package_id='M17-P02' AND package_code='PEDIATRICS_NEONATOLOGY') OR
    (package_id='M17-P03' AND package_code='CARDIOLOGY') OR
    (package_id='M17-P04' AND package_code='DENTISTRY') OR
    (package_id='M17-P05' AND package_code='DERMATOLOGY') OR
    (package_id='M17-P06' AND package_code='ENDOCRINOLOGY_CHRONIC') OR
    (package_id='M17-P07' AND package_code='ONCOLOGY') OR
    (package_id='M17-P08' AND package_code='REHABILITATION') OR
    (package_id='M17-P09' AND package_code='OPHTHALMOLOGY') OR
    (package_id='M17-P10' AND package_code='ENT_AUDIOLOGY') OR
    (package_id='M17-P11' AND package_code='NEPHROLOGY_DIALYSIS') OR
    (package_id='M17-P12' AND package_code='PSYCHIATRY') OR
    (package_id='M17-P13' AND package_code='NEUROLOGY') OR
    (package_id='M17-P14' AND package_code='GASTROENTEROLOGY') OR
    (package_id='M17-P15' AND package_code='PULMONOLOGY') OR
    (package_id='M17-P16' AND package_code='UROLOGY') OR
    (package_id='M17-P17' AND package_code='RHEUMATOLOGY') OR
    (package_id='M17-P18' AND package_code='HEMATOLOGY') OR
    (package_id='M17-P19' AND package_code='INFECTIOUS_DISEASE') OR
    (package_id='M17-P20' AND package_code='PALLIATIVE_MEDICINE')),
 CHECK(definition_sha256 NOT IN(
    '273e2f80ad99b3c671e2b7acee33a2d2cc145d209e64d215b5e4d7bf9e8388ab',
    'bbf7ee9ee1658c1eee60f7ce63e448c5d22c0c99a56556c36122c383fc1904e9',
    'b2d25ecdf76e8cb3b4cfae36167c92c52bde6889147e3d0b69338a1e3c3e872e',
    'c62f68e4a22bd75e6d385aa2e2f818e53fb334b4a55827cb15dec0ab3860e452',
    'd968c050c12ac0fe84c87cd9019ab972f878935f72b04b9a6bbda130f903569d',
    '5413891dc04e159b747262f167dacf4851639f351ab08fecbc973f73fce777a9',
    'faab0a20d9d2c6b0e9d629c5d147d25799d970e69c5beb028fa299845c20ac43',
    '57693ebaf551fa50f36ff17802ba38c6522e6a28c75e0396d64adad65ccfaf8a',
    'c44b52feba1f9649b41b1e495fff6ba7da867feaa922f0ef1ad3e6c8618c44f2',
    '81b570fccfcd0e442aa9623eb7685e691e9e9e22bacb4e14458215b1733ee05e',
    '71affc4c1e3b09cfdc7674623d13cbfa2830fd03bd2489d0e30717f7b8d500e7',
    '2ef8468f32841668f10e5af9e76fc03befbf6e2f10d6876c4614ca70d5c2a006',
    '0af92a15f4464492fd759f89ab8d936c0d037d0a71837651117686c5511721ba',
    '934c773035e95fe9b81d69b29639128ff5e85ce7a65cf5adc953c4ce2efaf67c',
    'a3bda49420546acbc31b1b29223ff70c05611263becf735fef6a4005f558562a',
    '85fff4da29f27d369837add30982a31b242279d2e15e47a71e041687f771352e',
    '02f895fe4a4aa486c873b81e609681d3e30e593dec50eb77cb5bb33cfbdbd526',
    '8a5951fbd97cccc51be84102baa8de382720369f95163b91eadefe63312a9bec',
    '6546a84cb86c7f239fc9e7cde0c917fce47538a3fc582787db01817191c3fca1',
    '193a4365e96aad0971d77692c3efee5c5e48e56bd6d0b534552b6c494dea0ae0'))
);
ALTER TABLE medicuria_specialty.compiled_definition_installations ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_specialty.compiled_definition_installations FORCE ROW LEVEL SECURITY;
CREATE POLICY m17_compiled_install_scope ON medicuria_specialty.compiled_definition_installations
 USING (current_user='medicuria_specialty_installer' AND cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK (current_user='medicuria_specialty_installer' AND cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
REVOKE ALL ON medicuria_specialty.compiled_definition_installations FROM PUBLIC, medicuria_specialty_runtime;
-- No installer privilege is created or granted in this migration. Provision only through independent commissioning.
CREATE TRIGGER m17_compiled_install_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
 ON medicuria_specialty.compiled_definition_installations FOR EACH STATEMENT EXECUTE FUNCTION medicuria_specialty.immutable();
-- This row guard serializes competing inserts at the database boundary; the service acquires the same lock before reading.
-- Run only as the separately provisioned restricted installer login, never as the clinical runtime or a human UI session.
CREATE FUNCTION medicuria_specialty.guard_compiled_install() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $guard$
DECLARE last_revision integer; last_digest text;
BEGIN
 IF current_user<>'medicuria_specialty_installer' OR session_user<>'medicuria_specialty_installer' THEN
  RAISE EXCEPTION 'm17_installer_role_required' USING ERRCODE='42501'; END IF;
 IF NEW.cell_id::text IS DISTINCT FROM current_setting('medicuria.cell',true) OR NEW.facility_id::text IS DISTINCT FROM current_setting('medicuria.facility',true) THEN
  RAISE EXCEPTION 'm17_install_scope_denied' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(concat_ws('|','m17install-package',NEW.cell_id,NEW.facility_id,NEW.package_code),17));
 SELECT definition_revision,definition_sha256 INTO last_revision,last_digest
 FROM medicuria_specialty.compiled_definition_installations
 WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND package_code=NEW.package_code
 ORDER BY definition_revision DESC LIMIT 1;
 IF NOT FOUND THEN
  SELECT definition_revision,manifest_sha256 INTO last_revision,last_digest
  FROM medicuria_specialty.package_definitions WHERE package_code=NEW.package_code ORDER BY definition_revision DESC LIMIT 1;
  IF (NEW.package_id IN ('M17-P01','M17-P02','M17-P03','M17-P04','M17-P05','M17-P06','M17-P07','M17-P08') AND
   (last_revision IS DISTINCT FROM 1 OR last_digest IS DISTINCT FROM CASE NEW.package_code
    WHEN 'OBGYN' THEN 'da476271a694cc8e319b8f819d6434f18cd1c5219b59909b9949cc9fe5e77615'
    WHEN 'PEDIATRICS_NEONATOLOGY' THEN 'a2f0c729e839d616ada3d71289ad7cbe5cc2b3725d66ceb67d22ac5b36b902a1'
    WHEN 'CARDIOLOGY' THEN 'db7f58c7450217a5d37f48ce63af6e38960714453c41533be66d1c34889a04ff'
    WHEN 'DENTISTRY' THEN '395325ac7209e8463c2e98b65019050c138d39843b592b8a169c4768097c6e57'
    WHEN 'DERMATOLOGY' THEN '5b1621cb0489b96cfe20d3a3bd0d4ac9a52e37e9497db15c4c768346165da732'
    WHEN 'ENDOCRINOLOGY_CHRONIC' THEN 'eaa8fda9eadb4a0bb16745d97328be67e7f5088748ceeabe169fec29751a449b'
    WHEN 'ONCOLOGY' THEN '3299fb20789f2ba30404f6634ee4e135c96b9cd8bad1285d3633c1878ce23aba'
    WHEN 'REHABILITATION' THEN '8b05f34ae63e2570d27643a9e180888de709af25f79aec714cd0db981a824a94'
    END)) OR (NEW.package_id NOT IN ('M17-P01','M17-P02','M17-P03','M17-P04','M17-P05','M17-P06','M17-P07','M17-P08') AND last_revision IS NOT NULL) THEN
   RAISE EXCEPTION 'm17_legacy_definition_missing_or_changed' USING ERRCODE='23514'; END IF;
 END IF;
 IF NEW.definition_revision<>coalesce(last_revision,0)+1 OR NEW.predecessor_sha256 IS DISTINCT FROM coalesce(last_digest,'') THEN
  RAISE EXCEPTION 'm17_install_predecessor_mismatch' USING ERRCODE='23514'; END IF;
 -- Stamp only after obtaining the package lock and validating the predecessor.
 NEW.installed_at:=clock_timestamp();
 RETURN NEW;
END $guard$;
CREATE TRIGGER m17_compiled_install_guard BEFORE INSERT ON medicuria_specialty.compiled_definition_installations
 FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.guard_compiled_install();
-- Recheck persisted evidence deadlines at deferred constraint evaluation (normally commit).
-- No proof of external revocation follows from these time checks. The commissioned
-- adapter must hold a revocation-safe authority lease and never force deferred checks early.
CREATE FUNCTION medicuria_specialty.check_install_commit_deadline() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $deadline$
DECLARE n timestamptz:=clock_timestamp();
BEGIN
 IF n>=LEAST(NEW.trust_valid_until,NEW.compiler_valid_until,NEW.m30_decision_expires_at,
   NEW.m30_competency_expires_at,NEW.operation_expires_at,NEW.grant_expires_at)
 OR n-NEW.earliest_evidence_at>interval '30 seconds' OR n<NEW.authority_checked_at THEN
  RAISE EXCEPTION 'm17_install_commit_authority_expired' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $deadline$;
CREATE CONSTRAINT TRIGGER m17_install_commit_deadline AFTER INSERT ON medicuria_specialty.compiled_definition_installations
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.check_install_commit_deadline();
-- Reuse existing atomic audit/outbox infrastructure, not an additional polling service.
-- Trigger-only, fixed action, fixed metadata, fully qualified names and no caller-supplied event body.
CREATE FUNCTION medicuria_specialty.audit_compiled_install() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $audit$
DECLARE event_id uuid:=gen_random_uuid();
BEGIN
 IF session_user<>'medicuria_specialty_installer' OR TG_OP<>'INSERT' OR
  NEW.cell_id::text IS DISTINCT FROM current_setting('medicuria.cell',true) OR NEW.facility_id::text IS DISTINCT FROM current_setting('medicuria.facility',true) THEN
  RAISE EXCEPTION 'm17_install_audit_scope_denied' USING ERRCODE='42501'; END IF;
 INSERT INTO medicuria_specialty.audit_events(id,cell_id,facility_id,aggregate_id,action,version,actor_id,command_id)
 VALUES(event_id,NEW.cell_id,NEW.facility_id,NEW.id,'DEFINITION_INSTALLED_INACTIVE',NEW.definition_revision,NEW.actor_id,NEW.command_id);
 INSERT INTO medicuria_specialty.outbox(id,cell_id,facility_id,aggregate_id,event_type,payload)
 VALUES(event_id,NEW.cell_id,NEW.facility_id,NEW.id,'m17.definition.installed_inactive',
  jsonb_build_object('id',NEW.id,'packageCode',NEW.package_code,'revision',NEW.definition_revision,'definitionSha256',NEW.definition_sha256,'disposition',NEW.disposition));
 RETURN NEW;
END $audit$;
CREATE TRIGGER m17_compiled_install_audit AFTER INSERT ON medicuria_specialty.compiled_definition_installations
 FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.audit_compiled_install();
REVOKE ALL ON FUNCTION medicuria_specialty.guard_compiled_install(),medicuria_specialty.audit_compiled_install(),medicuria_specialty.check_install_commit_deadline() FROM PUBLIC,medicuria_specialty_runtime;
SELECT medicuria_specialty_fence.m39_attach_cell_write_fence();
DO $coverage$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_specialty_fence.m39_unfenced_tables()) THEN RAISE EXCEPTION 'm17_install_fence_incomplete'; END IF;
END $coverage$;
COMMIT;
