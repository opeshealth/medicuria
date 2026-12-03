-- M18 patient portal: account lifecycle, independent ProxyGrant, result-release gate, correction requests.
-- Built at the product owner direction; source unknown (Issue #71); not independently authorized.
-- Applied by migration admin. Config tables (relationship types, scopes) ship EMPTY: no value is invented.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_portal_runtime'
  AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit
  AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication)
 THEN RAISE EXCEPTION 'missing_restricted_portal_runtime_role'; END IF;
END $guard$;
CREATE SCHEMA medicuria_portal;
REVOKE ALL ON SCHEMA medicuria_portal FROM PUBLIC;
CREATE TABLE medicuria_portal.config_values(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 kind varchar(16) NOT NULL CHECK(kind IN ('RELATIONSHIP','SCOPE')),
 code varchar(64) NOT NULL CHECK(code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 active boolean NOT NULL DEFAULT true,created_by uuid NOT NULL,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,kind,code),UNIQUE(cell_id,facility_id,id)
);
CREATE TABLE medicuria_portal.accounts(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 subject_ref uuid NOT NULL,
 status varchar(12) NOT NULL DEFAULT 'INVITED'
  CHECK(status IN ('INVITED','VERIFIED','ACTIVE','SUSPENDED','CLOSED')),
 inviter_id uuid NOT NULL,verified_by uuid,identity_evidence_ref varchar(160),
 activated_by uuid,suspended_by uuid,suspend_reason varchar(64),
 closed_by uuid,close_reason varchar(64),closed_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 CHECK(verified_by IS NULL OR verified_by<>inviter_id),
 CHECK(activated_by IS NULL OR activated_by<>verified_by),
 CHECK((verified_by IS NULL)=(identity_evidence_ref IS NULL)),
 CHECK(status NOT IN ('VERIFIED','ACTIVE','SUSPENDED') OR verified_by IS NOT NULL),
 CHECK(status NOT IN ('ACTIVE','SUSPENDED') OR activated_by IS NOT NULL),
 CHECK(status<>'SUSPENDED' OR (suspended_by IS NOT NULL AND suspend_reason IS NOT NULL)),
 CHECK((status='CLOSED')=(closed_by IS NOT NULL AND close_reason IS NOT NULL AND closed_at IS NOT NULL))
);
CREATE UNIQUE INDEX m18_account_one_open ON medicuria_portal.accounts(cell_id,facility_id,subject_ref)
 WHERE status<>'CLOSED';
CREATE INDEX m18_account_list ON medicuria_portal.accounts(cell_id,facility_id,status,created_at DESC,id);
CREATE TABLE medicuria_portal.proxy_grants(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 subject_ref uuid NOT NULL,proxy_account_id uuid NOT NULL,
 relationship_code varchar(64) NOT NULL CHECK(relationship_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 scopes text[] NOT NULL CHECK(cardinality(scopes) BETWEEN 1 AND 32),
 evidence_ref varchar(160) NOT NULL CHECK(length(btrim(evidence_ref))>=3),
 effective_at timestamptz NOT NULL,expires_at timestamptz NOT NULL,
 status varchar(10) NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','VERIFIED','ACTIVE','REVOKED')),
 creator_id uuid NOT NULL,verified_by uuid,verification_ref varchar(160),activated_by uuid,
 revoked_by uuid,revoke_reason varchar(64),revoked_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,proxy_account_id) REFERENCES medicuria_portal.accounts(cell_id,facility_id,id),
 CHECK(expires_at>effective_at),
 CHECK(verified_by IS NULL OR verified_by<>creator_id),
 CHECK(activated_by IS NULL OR (activated_by<>verified_by AND activated_by<>creator_id)),
 CHECK((verified_by IS NULL)=(verification_ref IS NULL)),
 CHECK(status<>'ACTIVE' OR activated_by IS NOT NULL),
 CHECK((status='REVOKED')=(revoked_by IS NOT NULL AND revoke_reason IS NOT NULL AND revoked_at IS NOT NULL))
);
CREATE INDEX m18_grant_lookup ON medicuria_portal.proxy_grants
 (cell_id,facility_id,proxy_account_id,subject_ref,status,expires_at);
CREATE TABLE medicuria_portal.result_releases(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 subject_ref uuid NOT NULL,resource_ref varchar(160) NOT NULL CHECK(length(btrim(resource_ref))>=3),
 status varchar(10) NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','RELEASED','WITHDRAWN')),
 requested_by uuid NOT NULL,released_by uuid,withdrawn_by uuid,reason varchar(64),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 CHECK(released_by IS NULL OR released_by<>requested_by),
 CHECK(status<>'RELEASED' OR released_by IS NOT NULL),
 CHECK(status<>'WITHDRAWN' OR (withdrawn_by IS NOT NULL AND reason IS NOT NULL))
);
CREATE UNIQUE INDEX m18_release_one_live ON medicuria_portal.result_releases
 (cell_id,facility_id,subject_ref,resource_ref) WHERE status IN ('PENDING','RELEASED');
CREATE TABLE medicuria_portal.correction_requests(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 subject_ref uuid NOT NULL,target_ref varchar(160) NOT NULL CHECK(length(btrim(target_ref))>=3),
 statement_ref varchar(160) NOT NULL CHECK(length(btrim(statement_ref))>=3),
 status varchar(10) NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','ACCEPTED','DECLINED')),
 opened_by uuid NOT NULL,resolved_by uuid,resolution_code varchar(64),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),resolved_at timestamptz,
 UNIQUE(cell_id,facility_id,id),
 CHECK(resolved_by IS NULL OR resolved_by<>opened_by),
 CHECK((status='OPEN')=(resolved_by IS NULL AND resolution_code IS NULL AND resolved_at IS NULL))
);
CREATE TABLE medicuria_portal.commands(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,actor_id uuid NOT NULL,
 command_id uuid NOT NULL,request_hash char(64) NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 response jsonb,http_status int CHECK(http_status BETWEEN 100 AND 599),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,actor_id,command_id),
 CHECK((response IS NULL)=(http_status IS NULL))
);
CREATE TABLE medicuria_portal.audit_events(
 event_id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 aggregate_type varchar(24) NOT NULL,aggregate_id uuid NOT NULL,
 action varchar(48) NOT NULL,aggregate_version bigint NOT NULL,
 actor_id uuid NOT NULL,command_id uuid NOT NULL,
 digest_sha256 char(64) NOT NULL CHECK(digest_sha256 ~ '^[0-9a-f]{64}$'),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,event_id)
);
CREATE TABLE medicuria_portal.outbox(
 event_id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 aggregate_id uuid NOT NULL,event_type varchar(80) NOT NULL,
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),published_at timestamptz,
 FOREIGN KEY(cell_id,facility_id,event_id) REFERENCES medicuria_portal.audit_events(cell_id,facility_id,event_id)
);
COMMIT;
