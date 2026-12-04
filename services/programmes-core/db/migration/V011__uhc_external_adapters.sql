-- UHC external adapters (UHC-F-P02 registry, UHC-F-P03 authority decision, UHC-F-P04 payer eligibility, UHC-F-P05 package and tariff lookup).
-- Each adapter is an HTTPS connector that one person drafts and a second person activates; nothing is shipped, so every adapter starts off.
-- A call is recorded once per command with the answer kept only as a dated reference: the payer, registry or authority stays the source of truth.
BEGIN;
CREATE TABLE medicuria_programmes.uhc_adapters(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 kind varchar(12) NOT NULL CHECK(kind IN('ELIGIBILITY','REGISTRY','AUTHORITY','TARIFF')),
 source_ref varchar(120) NOT NULL, revision int NOT NULL CHECK(revision>=1),
 status varchar(8) NOT NULL CHECK(status IN('DRAFT','ACTIVE','REJECTED','RETIRED')),
 mode varchar(9) NOT NULL CHECK(mode IN('SYNTHETIC','REAL')), gate_evidence_ref varchar(120),
 base_url varchar(500) NOT NULL, auth_mode varchar(24) NOT NULL CHECK(auth_mode IN('OAUTH_CLIENT_CREDENTIALS','MTLS')),
 token_url varchar(500), client_ref varchar(120), secret_ref varchar(63), token_scope varchar(200), certificate_ref varchar(63),
 private_network_approved boolean NOT NULL DEFAULT false,
 timeout_ms int NOT NULL CHECK(timeout_ms BETWEEN 1000 AND 60000), reference_minutes int NOT NULL CHECK(reference_minutes BETWEEN 0 AND 1440),
 created_by uuid NOT NULL, approved_by uuid, decided_at timestamptz, reason varchar(300) NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,kind,source_ref,revision),
 CHECK(auth_mode<>'OAUTH_CLIENT_CREDENTIALS' OR (token_url IS NOT NULL AND client_ref IS NOT NULL AND secret_ref IS NOT NULL)),
 CHECK(auth_mode<>'MTLS' OR certificate_ref IS NOT NULL),
 CHECK(mode<>'REAL' OR gate_evidence_ref IS NOT NULL),
 CHECK(approved_by IS NULL OR approved_by<>created_by));
CREATE UNIQUE INDEX uhc_adapters_one_active ON medicuria_programmes.uhc_adapters(cell_id,facility_id,kind,source_ref) WHERE status='ACTIVE';
CREATE TRIGGER uhc_adapters_row BEFORE UPDATE OR DELETE ON medicuria_programmes.uhc_adapters FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','approved_by','decided_at','version');
CREATE TRIGGER uhc_adapters_status BEFORE UPDATE ON medicuria_programmes.uhc_adapters FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('DRAFT>ACTIVE','DRAFT>REJECTED','ACTIVE>RETIRED');

-- One row per answered command. Insert only. result holds the minimum fields of the answer; expires_at ends its use as a reference.
CREATE TABLE medicuria_programmes.uhc_adapter_calls(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 adapter_id uuid, kind varchar(12) NOT NULL CHECK(kind IN('ELIGIBILITY','REGISTRY','AUTHORITY','TARIFF')), source_ref varchar(120) NOT NULL,
 subject_ref uuid, request_digest char(64) NOT NULL,
 outcome varchar(12) NOT NULL CHECK(outcome IN('COVERED','PARTIAL','NOT_COVERED','FOUND','NOT_FOUND','UNCERTAIN','APPROVED','DECLINED','PENDING','PRICED','UNKNOWN','UNCONFIGURED')),
 result_code varchar(80) NOT NULL, external_ref varchar(120), result jsonb NOT NULL DEFAULT '{}'::jsonb, http_status int,
 expires_at timestamptz, actor_id uuid NOT NULL, command_id uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE INDEX uhc_adapter_calls_subject ON medicuria_programmes.uhc_adapter_calls(cell_id,facility_id,kind,subject_ref,recorded_at DESC);

-- UHC-F-P05 without a tariff service: packages and tariffs entered by the hospital from the payer's published schedule and approved by a second
-- person. Shipped empty. An amount is a reference for the estimate only; M19 keeps the charge.
CREATE TABLE medicuria_programmes.uhc_tariffs(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 source_ref varchar(120) NOT NULL, package_code varchar(120) NOT NULL, service_code varchar(120) NOT NULL, revision int NOT NULL CHECK(revision>=1),
 label_en varchar(160) NOT NULL, label_fr varchar(160) NOT NULL, currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 amount_minor bigint NOT NULL CHECK(amount_minor BETWEEN 0 AND 999999999999), covered boolean NOT NULL,
 effective_from date NOT NULL, effective_to date, publication_ref varchar(120) NOT NULL,
 status varchar(8) NOT NULL CHECK(status IN('DRAFT','ACTIVE','REJECTED','RETIRED')),
 created_by uuid NOT NULL, approved_by uuid, decided_at timestamptz, reason varchar(300) NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,source_ref,package_code,service_code,revision),
 CHECK(effective_to IS NULL OR effective_to>effective_from), CHECK(approved_by IS NULL OR approved_by<>created_by));
CREATE UNIQUE INDEX uhc_tariffs_one_active ON medicuria_programmes.uhc_tariffs(cell_id,facility_id,source_ref,package_code,service_code) WHERE status='ACTIVE';
CREATE TRIGGER uhc_tariffs_row BEFORE UPDATE OR DELETE ON medicuria_programmes.uhc_tariffs FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','approved_by','decided_at','version');
CREATE TRIGGER uhc_tariffs_status BEFORE UPDATE ON medicuria_programmes.uhc_tariffs FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('DRAFT>ACTIVE','DRAFT>REJECTED','ACTIVE>RETIRED');

CREATE TRIGGER uhc_adapter_calls_immutable BEFORE UPDATE OR DELETE ON medicuria_programmes.uhc_adapter_calls FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.forbid_mutation();
DO $protect$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['uhc_adapters','uhc_adapter_calls','uhc_tariffs'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON medicuria_programmes.%I FOR EACH STATEMENT EXECUTE FUNCTION medicuria_programmes.forbid_mutation()',rel||'_no_truncate',rel);
  EXECUTE format('ALTER TABLE medicuria_programmes.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_programmes.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_programmes.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY programmes_scoped_access ON medicuria_programmes.%I FOR ALL TO medicuria_programmes_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $protect$;
GRANT SELECT,INSERT,UPDATE ON medicuria_programmes.uhc_adapters,medicuria_programmes.uhc_tariffs TO medicuria_programmes_runtime;
GRANT SELECT,INSERT ON medicuria_programmes.uhc_adapter_calls TO medicuria_programmes_runtime;
SELECT medicuria_programmes_fence.m39_attach_cell_write_fence();
COMMIT;
