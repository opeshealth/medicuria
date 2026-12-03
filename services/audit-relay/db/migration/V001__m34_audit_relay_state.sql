-- Durable state of the M34 evidence relay. It holds digests and metadata only, never source payloads.
-- Source audit tables are read-only inputs; several of them are immutable, so delivery state lives here.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_audit_relay_runtime'
  AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit
  AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication)
 THEN RAISE EXCEPTION 'missing_restricted_audit_relay_runtime_role'; END IF;
END $guard$;
CREATE SCHEMA medicuria_audit_relay;
REVOKE ALL ON SCHEMA medicuria_audit_relay FROM PUBLIC;

CREATE TABLE medicuria_audit_relay.streams(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,stream_id uuid NOT NULL,
 source_key varchar(80) NOT NULL,
 next_sequence bigint NOT NULL DEFAULT 1 CHECK(next_sequence>=1),
 captured_until timestamptz,
 fence bigint NOT NULL DEFAULT 0 CHECK(fence>=0),
 lease_owner uuid,lease_until timestamptz,
 PRIMARY KEY(cell_id,facility_id,stream_id),
 UNIQUE(cell_id,facility_id,source_key),
 CHECK((lease_owner IS NULL)=(lease_until IS NULL))
);
CREATE TABLE medicuria_audit_relay.deliveries(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,stream_id uuid NOT NULL,
 sequence bigint NOT NULL CHECK(sequence>=1),
 source_id uuid NOT NULL,source_event_id uuid NOT NULL,source_actor uuid NOT NULL,subject_ref uuid,
 action varchar(64) NOT NULL CHECK(action ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 outcome varchar(8) NOT NULL CHECK(outcome IN('SUCCESS','DENIED','ERROR')),
 payload_sha256 char(64) NOT NULL CHECK(payload_sha256 ~ '^[0-9a-f]{64}$'),
 proof_id uuid NOT NULL,occurred_at timestamptz NOT NULL,
 envelope_sha256 char(64) NOT NULL CHECK(envelope_sha256 ~ '^[0-9a-f]{64}$'),
 signature_key_id varchar(80) NOT NULL,signature_b64 varchar(128) NOT NULL,
 status varchar(24) NOT NULL DEFAULT 'PENDING'
  CHECK(status IN('PENDING','AWAITING_ATTESTATION','BLOCKED','DELIVERED')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),
 next_attempt_at timestamptz,last_error varchar(64),
 captured_at timestamptz NOT NULL DEFAULT clock_timestamp(),delivered_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,stream_id,sequence),
 UNIQUE(cell_id,facility_id,stream_id,source_event_id),
 UNIQUE(proof_id),
 FOREIGN KEY(cell_id,facility_id,stream_id) REFERENCES medicuria_audit_relay.streams(cell_id,facility_id,stream_id),
 CHECK((status='DELIVERED')=(delivered_at IS NOT NULL))
);
CREATE INDEX deliveries_undelivered ON medicuria_audit_relay.deliveries(cell_id,facility_id,stream_id,sequence)
 WHERE status<>'DELIVERED';

-- A delivered receipt, or the evidence identity of any captured event, can never be rewritten.
CREATE FUNCTION medicuria_audit_relay.delivery_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'relay_delivery_delete_denied' USING ERRCODE='23514';END IF;
 IF OLD.status='DELIVERED' THEN RAISE EXCEPTION 'relay_delivered_is_final' USING ERRCODE='23514';END IF;
 IF ROW(NEW.cell_id,NEW.facility_id,NEW.stream_id,NEW.sequence,NEW.source_id,NEW.source_event_id,NEW.source_actor,
  NEW.subject_ref,NEW.action,NEW.outcome,NEW.payload_sha256,NEW.proof_id,NEW.occurred_at,NEW.envelope_sha256,
  NEW.signature_key_id,NEW.signature_b64,NEW.captured_at)
  IS DISTINCT FROM ROW(OLD.cell_id,OLD.facility_id,OLD.stream_id,OLD.sequence,OLD.source_id,OLD.source_event_id,OLD.source_actor,
  OLD.subject_ref,OLD.action,OLD.outcome,OLD.payload_sha256,OLD.proof_id,OLD.occurred_at,OLD.envelope_sha256,
  OLD.signature_key_id,OLD.signature_b64,OLD.captured_at)
 THEN RAISE EXCEPTION 'relay_evidence_identity_immutable' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER deliveries_guard BEFORE UPDATE OR DELETE ON medicuria_audit_relay.deliveries
 FOR EACH ROW EXECUTE FUNCTION medicuria_audit_relay.delivery_guard();
CREATE TRIGGER deliveries_no_truncate BEFORE TRUNCATE ON medicuria_audit_relay.deliveries
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_audit_relay.delivery_guard();

ALTER TABLE medicuria_audit_relay.streams ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_audit_relay.streams FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_audit_relay.deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_audit_relay.deliveries FORCE ROW LEVEL SECURITY;
CREATE POLICY relay_scope ON medicuria_audit_relay.streams TO medicuria_audit_relay_runtime
 USING(cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK(cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
CREATE POLICY relay_scope ON medicuria_audit_relay.deliveries TO medicuria_audit_relay_runtime
 USING(cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK(cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT USAGE ON SCHEMA medicuria_audit_relay TO medicuria_audit_relay_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_audit_relay.streams,medicuria_audit_relay.deliveries TO medicuria_audit_relay_runtime;
COMMIT;
