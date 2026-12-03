-- M20 Insurance, payer authorization and claims. Built at product-owner direction; source unknown (Issue #71).
-- Payer rules, code sets, tariffs, appeal grounds and payer endpoints ship EMPTY (payer_rules has no seed rows).
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_insurance_runtime'
  AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit
  AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication)
 THEN RAISE EXCEPTION 'm20_restricted_insurance_role_required';END IF;
END $guard$;
CREATE SCHEMA medicuria_insurance;REVOKE ALL ON SCHEMA medicuria_insurance FROM PUBLIC;

CREATE TABLE medicuria_insurance.payers(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 name varchar(160) NOT NULL CHECK(length(btrim(name))>=2),
 status varchar(12) NOT NULL DEFAULT 'DRAFT' CHECK(status IN('DRAFT','ACTIVE','SUSPENDED')),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_by uuid NOT NULL,activated_by uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 CHECK(status='DRAFT' OR (activated_by IS NOT NULL AND activated_by<>created_by))
);
-- rule_kind CODE: a code the payer accepts under code_system; AUTH_REQUIRED: service code needs prior authorization (flag);
-- APPEAL_GROUND: a configured appeal ground. NOTHING is seeded: an unconfigured payer fails closed.
CREATE TABLE medicuria_insurance.payer_rules(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,payer_id uuid NOT NULL,
 rule_kind varchar(16) NOT NULL CHECK(rule_kind IN('CODE','AUTH_REQUIRED','APPEAL_GROUND')),
 code_system varchar(40) NOT NULL CHECK(code_system ~ '^[A-Za-z0-9_.-]{1,40}$'),
 code varchar(64) NOT NULL CHECK(code ~ '^[A-Za-z0-9_.-]{1,64}$'),
 description varchar(240),
 requires_authorization boolean,
 created_by uuid NOT NULL,retired_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),UNIQUE(cell_id,facility_id,payer_id,rule_kind,code_system,code),
 FOREIGN KEY(cell_id,facility_id,payer_id) REFERENCES medicuria_insurance.payers(cell_id,facility_id,id),
 CHECK((rule_kind='AUTH_REQUIRED')=(requires_authorization IS NOT NULL))
);
CREATE TABLE medicuria_insurance.coverages(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 patient_ref uuid NOT NULL,payer_id uuid NOT NULL,
 policy_ref varchar(80) NOT NULL CHECK(length(btrim(policy_ref))>=1),
 member_ref varchar(80) NOT NULL CHECK(length(btrim(member_ref))>=1),
 holder_ref varchar(80),
 coverage_from date NOT NULL,coverage_to date,
 status varchar(8) NOT NULL DEFAULT 'ACTIVE' CHECK(status IN('ACTIVE','ENDED')),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,payer_id) REFERENCES medicuria_insurance.payers(cell_id,facility_id,id),
 CHECK(coverage_to IS NULL OR coverage_to>=coverage_from)
);
CREATE INDEX m20_patient_coverages ON medicuria_insurance.coverages(cell_id,facility_id,patient_ref,created_at DESC);
CREATE TABLE medicuria_insurance.eligibility_checks(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 coverage_id uuid NOT NULL,patient_ref uuid NOT NULL,payer_id uuid NOT NULL,
 source_response_ref varchar(120) NOT NULL CHECK(length(btrim(source_response_ref))>=1),
 source_response_sha256 char(64) NOT NULL CHECK(source_response_sha256 ~ '^[0-9a-f]{64}$'),
 decision varchar(14) NOT NULL CHECK(decision IN('ELIGIBLE','NOT_ELIGIBLE','INCONCLUSIVE')),
 confirmed_from date,confirmed_to date,exclusions varchar(1000),
 valid_until timestamptz NOT NULL,decided_by uuid NOT NULL,
 decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,coverage_id) REFERENCES medicuria_insurance.coverages(cell_id,facility_id,id),
 CHECK(decision<>'ELIGIBLE' OR (confirmed_from IS NOT NULL AND valid_until>decided_at)),
 CHECK(confirmed_to IS NULL OR confirmed_from IS NULL OR confirmed_to>=confirmed_from)
);
CREATE TABLE medicuria_insurance.authorizations(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 patient_ref uuid NOT NULL,encounter_ref uuid NOT NULL,coverage_id uuid NOT NULL,payer_id uuid NOT NULL,
 eligibility_id uuid NOT NULL,
 status varchar(10) NOT NULL DEFAULT 'DRAFT'
  CHECK(status IN('DRAFT','SUBMITTED','APPROVED','DENIED','EXPIRED','CANCELLED')),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 requested_from date NOT NULL,requested_to date NOT NULL,
 estimate_minor bigint NOT NULL CHECK(estimate_minor>=0),currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 clinical_support_ref varchar(120) NOT NULL CHECK(length(btrim(clinical_support_ref))>=1),
 clinical_support_sha256 char(64) NOT NULL CHECK(clinical_support_sha256 ~ '^[0-9a-f]{64}$'),
 response_due_at timestamptz,
 created_by uuid NOT NULL,submitted_by uuid,submitted_at timestamptz,receipt_ref varchar(160),
 decided_by uuid,decided_at timestamptz,decision_ref varchar(120),decision_sha256 char(64),
 approved_minor bigint CHECK(approved_minor IS NULL OR approved_minor>=0),
 limit_units integer CHECK(limit_units IS NULL OR limit_units>=0),
 denial_reason_code varchar(64),valid_until timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,coverage_id) REFERENCES medicuria_insurance.coverages(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,payer_id) REFERENCES medicuria_insurance.payers(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,eligibility_id) REFERENCES medicuria_insurance.eligibility_checks(cell_id,facility_id,id),
 CHECK(requested_to>=requested_from),
 CHECK(status NOT IN('SUBMITTED','APPROVED','DENIED','EXPIRED') OR (submitted_by IS NOT NULL AND receipt_ref IS NOT NULL)),
 CHECK(status NOT IN('APPROVED','DENIED') OR (decided_by IS NOT NULL AND decision_ref IS NOT NULL AND decision_sha256 IS NOT NULL)),
 CHECK(status<>'APPROVED' OR approved_minor IS NOT NULL),
 CHECK(status<>'DENIED' OR denial_reason_code IS NOT NULL),
 CHECK(decided_by IS NULL OR submitted_by IS NULL OR decided_by<>submitted_by)
);
CREATE INDEX m20_auth_worklist ON medicuria_insurance.authorizations(cell_id,facility_id,status,response_due_at);
CREATE TABLE medicuria_insurance.authorization_services(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,authorization_id uuid NOT NULL,
 code_system varchar(40) NOT NULL,service_code varchar(64) NOT NULL,
 quantity integer NOT NULL CHECK(quantity>0),estimated_minor bigint NOT NULL CHECK(estimated_minor>=0),
 UNIQUE(cell_id,facility_id,authorization_id,code_system,service_code),
 FOREIGN KEY(cell_id,facility_id,authorization_id) REFERENCES medicuria_insurance.authorizations(cell_id,facility_id,id)
);
CREATE TABLE medicuria_insurance.claims(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 patient_ref uuid NOT NULL,encounter_ref uuid NOT NULL,coverage_id uuid NOT NULL,payer_id uuid NOT NULL,
 status varchar(12) NOT NULL DEFAULT 'DRAFT'
  CHECK(status IN('DRAFT','VALIDATED','SUBMITTED','ADJUDICATED','APPEALED','SETTLED','CANCELLED')),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 claim_version integer NOT NULL DEFAULT 1 CHECK(claim_version>=1),
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 total_minor bigint NOT NULL CHECK(total_minor>=0),approved_minor bigint CHECK(approved_minor IS NULL OR approved_minor>=0),
 prepared_by uuid NOT NULL,validated_by uuid,submitted_by uuid,submitted_at timestamptz,receipt_ref varchar(160),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,coverage_id) REFERENCES medicuria_insurance.coverages(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,payer_id) REFERENCES medicuria_insurance.payers(cell_id,facility_id,id),
 CHECK(status NOT IN('VALIDATED','SUBMITTED','ADJUDICATED','APPEALED','SETTLED') OR validated_by IS NOT NULL),
 CHECK(validated_by IS NULL OR validated_by<>prepared_by),
 CHECK(status NOT IN('SUBMITTED','ADJUDICATED','APPEALED','SETTLED') OR (submitted_by IS NOT NULL AND receipt_ref IS NOT NULL)),
 CHECK(status NOT IN('ADJUDICATED','APPEALED','SETTLED') OR approved_minor IS NOT NULL)
);
CREATE INDEX m20_claim_worklist ON medicuria_insurance.claims(cell_id,facility_id,status,created_at DESC);
CREATE INDEX m20_claim_encounter ON medicuria_insurance.claims(cell_id,facility_id,encounter_ref);
CREATE TABLE medicuria_insurance.claim_versions(
 claim_id uuid NOT NULL,claim_version integer NOT NULL CHECK(claim_version>=1),
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 lines jsonb NOT NULL CHECK(jsonb_typeof(lines)='array' AND jsonb_array_length(lines)>=1),
 total_minor bigint NOT NULL CHECK(total_minor>=0),currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 authorization_ids uuid[] NOT NULL DEFAULT '{}',
 ledger_snapshot_ref varchar(160) NOT NULL,evidence jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(evidence)='array'),
 content_sha256 char(64) NOT NULL CHECK(content_sha256 ~ '^[0-9a-f]{64}$'),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,claim_id,claim_version),
 FOREIGN KEY(cell_id,facility_id,claim_id) REFERENCES medicuria_insurance.claims(cell_id,facility_id,id)
);
CREATE TABLE medicuria_insurance.claim_validations(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,claim_id uuid NOT NULL,claim_version integer NOT NULL,
 outcome varchar(4) NOT NULL CHECK(outcome IN('PASS','FAIL')),findings jsonb NOT NULL CHECK(jsonb_typeof(findings)='array'),
 validator_id uuid NOT NULL,validated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,claim_id,claim_version) REFERENCES medicuria_insurance.claim_versions(cell_id,facility_id,claim_id,claim_version)
);
CREATE TABLE medicuria_insurance.adjudications(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,claim_id uuid NOT NULL,claim_version integer NOT NULL,
 outcome varchar(8) NOT NULL CHECK(outcome IN('PAID','PARTIAL','DENIED')),
 approved_minor bigint NOT NULL CHECK(approved_minor>=0),
 denied_lines jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(denied_lines)='array'),
 remittance_ref varchar(160) NOT NULL CHECK(length(btrim(remittance_ref))>=1),
 response_sha256 char(64) NOT NULL CHECK(response_sha256 ~ '^[0-9a-f]{64}$'),
 status varchar(9) NOT NULL DEFAULT 'RECORDED' CHECK(status IN('RECORDED','CONFIRMED')),
 recorded_by uuid NOT NULL,confirmed_by uuid,confirmed_at timestamptz,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,claim_id,claim_version) REFERENCES medicuria_insurance.claim_versions(cell_id,facility_id,claim_id,claim_version),
 CHECK((status='CONFIRMED')=(confirmed_by IS NOT NULL AND confirmed_at IS NOT NULL)),
 CHECK(confirmed_by IS NULL OR confirmed_by<>recorded_by),
 CHECK(outcome<>'DENIED' OR approved_minor=0),
 CHECK(outcome<>'PAID' OR jsonb_array_length(denied_lines)=0)
);
CREATE TABLE medicuria_insurance.appeals(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,claim_id uuid NOT NULL,adjudication_id uuid NOT NULL,
 ground_code varchar(64) NOT NULL,evidence jsonb NOT NULL CHECK(jsonb_typeof(evidence)='array' AND jsonb_array_length(evidence)>=1),
 status varchar(9) NOT NULL DEFAULT 'SUBMITTED' CHECK(status IN('SUBMITTED','DECIDED')),
 submitted_by uuid NOT NULL,receipt_ref varchar(160) NOT NULL,
 outcome varchar(10) CHECK(outcome IN('UPHELD','OVERTURNED','PARTIAL')),approved_minor bigint CHECK(approved_minor IS NULL OR approved_minor>=0),
 decision_ref varchar(160),decision_sha256 char(64),decided_by uuid,decided_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,claim_id) REFERENCES medicuria_insurance.claims(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,adjudication_id) REFERENCES medicuria_insurance.adjudications(cell_id,facility_id,id),
 CHECK((status='DECIDED')=(outcome IS NOT NULL AND approved_minor IS NOT NULL AND decision_ref IS NOT NULL AND decided_by IS NOT NULL)),
 CHECK(decided_by IS NULL OR decided_by<>submitted_by)
);
CREATE UNIQUE INDEX m20_one_open_appeal ON medicuria_insurance.appeals(cell_id,facility_id,claim_id) WHERE status='SUBMITTED';
CREATE TABLE medicuria_insurance.settlements(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,claim_id uuid NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>=0),currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 payment_ref varchar(160) NOT NULL CHECK(length(btrim(payment_ref))>=1),ledger_posting_ref varchar(160) NOT NULL,
 settled_by uuid NOT NULL,settled_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,claim_id),
 FOREIGN KEY(cell_id,facility_id,claim_id) REFERENCES medicuria_insurance.claims(cell_id,facility_id,id)
);
CREATE TABLE medicuria_insurance.transition_events(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 aggregate_kind varchar(16) NOT NULL,aggregate_id uuid NOT NULL,
 from_status varchar(16),to_status varchar(16) NOT NULL,actor_id uuid NOT NULL,version bigint NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX m20_transition_lookup ON medicuria_insurance.transition_events(cell_id,facility_id,aggregate_kind,aggregate_id,occurred_at);
CREATE TABLE medicuria_insurance.commands(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,actor_id uuid NOT NULL,command_id uuid NOT NULL,
 request_hash char(64) NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 response jsonb,http_status int CHECK(http_status BETWEEN 100 AND 599),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,actor_id,command_id),
 CHECK((response IS NULL)=(http_status IS NULL))
);
CREATE TABLE medicuria_insurance.audit_events(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 aggregate_id uuid NOT NULL,action varchar(48) NOT NULL,version bigint NOT NULL,actor_id uuid NOT NULL,command_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE medicuria_insurance.outbox(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 aggregate_id uuid NOT NULL,event_type varchar(80) NOT NULL,payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(id) REFERENCES medicuria_insurance.audit_events(id)
);
DO $policy$ DECLARE tbl text;BEGIN
 FOREACH tbl IN ARRAY ARRAY['payers','payer_rules','coverages','eligibility_checks','authorizations','authorization_services',
  'claims','claim_versions','claim_validations','adjudications','appeals','settlements','transition_events','commands',
  'audit_events','outbox'] LOOP
  EXECUTE format('ALTER TABLE medicuria_insurance.%I ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('ALTER TABLE medicuria_insurance.%I FORCE ROW LEVEL SECURITY',tbl);
  EXECUTE format('CREATE POLICY scope ON medicuria_insurance.%I USING
  (cell_id::text=current_setting(''medicuria.cell'',true) AND facility_id::text=current_setting(''medicuria.facility'',true))
  WITH CHECK(cell_id::text=current_setting(''medicuria.cell'',true) AND facility_id::text=current_setting(''medicuria.facility'',true))',tbl);
 END LOOP;
END $policy$;
GRANT USAGE ON SCHEMA medicuria_insurance TO medicuria_insurance_runtime;
GRANT SELECT ON ALL TABLES IN SCHEMA medicuria_insurance TO medicuria_insurance_runtime;
GRANT INSERT,UPDATE ON medicuria_insurance.payers,medicuria_insurance.payer_rules,medicuria_insurance.coverages,
 medicuria_insurance.authorizations,medicuria_insurance.claims,medicuria_insurance.adjudications,medicuria_insurance.appeals,
 medicuria_insurance.commands TO medicuria_insurance_runtime;
GRANT INSERT ON medicuria_insurance.eligibility_checks,medicuria_insurance.authorization_services,medicuria_insurance.claim_versions,
 medicuria_insurance.claim_validations,medicuria_insurance.settlements,medicuria_insurance.transition_events,
 medicuria_insurance.audit_events,medicuria_insurance.outbox TO medicuria_insurance_runtime;
COMMIT;
