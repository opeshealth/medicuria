-- MEDICURIA M13 pharmacy dispensing and medication inventory (GATED BUILD, Issue #71: DO NOT ENABLE until the independent sign-off).
-- Independent service (architecture v2.1 domain-service table). Tables, rows and code paths are never shared with M22 non-medication stores.
-- Apply with a separate DATABASE MIGRATION role. GRANT and CREATE POLICY live only in db/runtime-authority/R*.sql.
-- Ships NO clinical content: controlled-medicine rules, dispensing limits, reason codes and timers are governed configuration that is EMPTY by default.
-- With no active configuration the module refuses to act (never "no rule = allow").
BEGIN;

DO $guard$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_pharmacy_runtime'
  AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole
  AND NOT rolcreatedb AND NOT rolreplication AND NOT rolinherit)
 THEN RAISE EXCEPTION 'missing independent restricted medicuria_pharmacy_runtime';
 END IF;
END $guard$;

CREATE SCHEMA medicuria_pharmacy;
REVOKE ALL ON SCHEMA medicuria_pharmacy FROM PUBLIC;

CREATE FUNCTION medicuria_pharmacy.forbid_mutation() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '42501';
END $f$;

CREATE TABLE medicuria_pharmacy.command_idempotency(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_hash char(64) NOT NULL,
 response jsonb,
 http_status integer,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,actor_id,command_id)
);

-- One hash chain per facility; the head row serializes appends.
CREATE TABLE medicuria_pharmacy.audit_chain_heads(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 seq bigint NOT NULL DEFAULT 0 CHECK(seq >= 0),
 head_hash char(64) NOT NULL DEFAULT repeat('0',64),
 PRIMARY KEY(cell_id,facility_id)
);

CREATE TABLE medicuria_pharmacy.audit_events(
 event_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 seq bigint NOT NULL CHECK(seq >= 1),
 aggregate_type varchar(40) NOT NULL,
 aggregate_id uuid NOT NULL,
 action varchar(60) NOT NULL,
 from_status varchar(40),
 to_status varchar(40),
 actor_id uuid NOT NULL,
 command_id uuid,
 authorization_ref varchar(256) NOT NULL CHECK(length(btrim(authorization_ref)) >= 6),
 details jsonb NOT NULL,
 prev_hash char(64) NOT NULL,
 event_hash char(64) NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,event_id),
 UNIQUE(cell_id,facility_id,seq)
);
CREATE TRIGGER audit_events_append_only BEFORE UPDATE OR DELETE ON medicuria_pharmacy.audit_events
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.forbid_mutation();

-- Payloads carry ids, statuses and versions only.
CREATE TABLE medicuria_pharmacy.outbox(
 event_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 event_type varchar(80) NOT NULL,
 aggregate_id uuid NOT NULL,
 payload jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,event_id)
);

CREATE TABLE medicuria_pharmacy.inbox(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 source_event_id uuid NOT NULL,
 kind varchar(40) NOT NULL,
 dispense_id uuid,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,source_event_id)
);
CREATE TRIGGER inbox_append_only BEFORE UPDATE OR DELETE ON medicuria_pharmacy.inbox
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.forbid_mutation();

-- Governed configuration: maker-checker in the database, immutable once proposed, ships empty.
CREATE TABLE medicuria_pharmacy.governed_config_versions(
 config_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 kind varchar(30) NOT NULL CHECK(kind IN ('PRODUCT_CONTROL','MOVEMENT_REASONS','RECIPIENT_CHECKS','PREPARATION_CHECKS','RELEASE_TIMING')),
 config_key varchar(80) NOT NULL CHECK(config_key ~ '^[A-Z0-9_.-]{1,80}$'),
 version integer NOT NULL CHECK(version >= 1),
 body jsonb NOT NULL,
 body_sha char(64) NOT NULL,
 source_citation varchar(400) NOT NULL CHECK(length(btrim(source_citation)) >= 3),
 status varchar(10) NOT NULL CHECK(status IN ('PROPOSED','ACTIVE','REJECTED','RETIRED')),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reviewed_by uuid,
 reviewed_at timestamptz,
 review_note varchar(400),
 retired_by uuid,
 retired_at timestamptz,
 row_version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(cell_id,facility_id,config_id),
 UNIQUE(cell_id,facility_id,kind,config_key,version),
 CHECK(reviewed_by IS NULL OR reviewed_by <> proposed_by),
 CHECK((status = 'PROPOSED') = (reviewed_by IS NULL AND reviewed_at IS NULL)),
 CHECK(status <> 'REJECTED' OR review_note IS NOT NULL),
 CHECK((status = 'RETIRED') = (retired_by IS NOT NULL AND retired_at IS NOT NULL))
);
CREATE UNIQUE INDEX governed_config_one_active ON medicuria_pharmacy.governed_config_versions(cell_id,facility_id,kind,config_key) WHERE status = 'ACTIVE';

CREATE FUNCTION medicuria_pharmacy.guard_config() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'configuration versions are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.config_id,NEW.cell_id,NEW.facility_id,NEW.kind,NEW.config_key,NEW.version,NEW.body,NEW.body_sha,NEW.source_citation,NEW.proposed_by,NEW.proposed_at)
    IS DISTINCT FROM (OLD.config_id,OLD.cell_id,OLD.facility_id,OLD.kind,OLD.config_key,OLD.version,OLD.body,OLD.body_sha,OLD.source_citation,OLD.proposed_by,OLD.proposed_at) THEN
  RAISE EXCEPTION 'configuration content is immutable' USING ERRCODE = '42501';
 END IF;
 IF NOT ((OLD.status,NEW.status) IN (('PROPOSED','ACTIVE'),('PROPOSED','REJECTED'),('ACTIVE','RETIRED'))) THEN
  RAISE EXCEPTION 'invalid configuration transition % -> %',OLD.status,NEW.status USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER governed_config_guard BEFORE UPDATE OR DELETE ON medicuria_pharmacy.governed_config_versions
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_config();

COMMIT;
