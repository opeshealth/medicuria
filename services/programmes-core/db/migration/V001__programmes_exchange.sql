-- MEDICURIA integrated health programmes: the facility side of the OHN exchange (X-F-P01 to X-F-P08).
-- Apply with a separate DATABASE MIGRATION role, never the runtime login. Provision medicuria_programmes_runtime (LOGIN, no other right) first.
-- Boundary: this schema owns exchange configuration, envelopes, receipts, routes and issuer-qualified links. It owns no chart, bill, ledger or patient record.
-- It ships empty: no address, policy, mapping or dataset switch is created here, and every dataset is off.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_programmes_runtime' AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls
  AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication AND NOT rolinherit)
 THEN RAISE EXCEPTION 'missing independent restricted medicuria_programmes_runtime'; END IF;
END $guard$;
CREATE SCHEMA IF NOT EXISTS medicuria_programmes;
REVOKE ALL ON SCHEMA medicuria_programmes FROM PUBLIC;

-- ---------------------------------------------------------------- X-F-P01 connection
CREATE TABLE medicuria_programmes.connections(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 revision int NOT NULL CHECK(revision>=1),
 status varchar(8) NOT NULL CHECK(status IN('DRAFT','ACTIVE','RETIRED','REJECTED')),
 mode varchar(9) NOT NULL CHECK(mode IN('SYNTHETIC','REAL')),
 profile varchar(18) NOT NULL CHECK(profile IN('disabled','ohn_event','health_exchange_v1')),
 issuer varchar(120) NOT NULL, base_url varchar(500) NOT NULL, token_url varchar(500) NOT NULL, exchange_token_url varchar(500), token_audience varchar(120),
 private_network_approved boolean NOT NULL DEFAULT false,
 client_ref varchar(120) NOT NULL, jurisdiction_ref uuid NOT NULL, organization_ref uuid NOT NULL, ohn_facility_ref uuid NOT NULL, source_system_ref uuid NOT NULL,
 role varchar(64) NOT NULL, purpose varchar(128) NOT NULL,
 feedback_role varchar(64), feedback_purpose varchar(128), feedback_subscription_ref uuid,
 secret_ref varchar(63) NOT NULL, signing_key_ref varchar(63) NOT NULL, peer_key_ref varchar(63), certificate_ref varchar(63),
 authority_ref varchar(120) NOT NULL, authority_epoch int NOT NULL CHECK(authority_epoch>=1),
 gate_evidence_ref varchar(120),
 dataset_scope text[] NOT NULL CHECK(cardinality(dataset_scope) BETWEEN 1 AND 40),
 handshake_status varchar(6) CHECK(handshake_status IN('PASSED','FAILED')), handshake_code varchar(80), handshake_at timestamptz,
 created_by uuid NOT NULL, approved_by uuid, reason varchar(300) NOT NULL,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), decided_at timestamptz,
 UNIQUE(cell_id,facility_id,id), UNIQUE(cell_id,facility_id,revision),
 CHECK(base_url ~ '^https?://[^/?#@]+[^?#@]*$' AND token_url ~ '^https?://[^/?#@]+[^?#@]*$' AND (exchange_token_url IS NULL OR exchange_token_url ~ '^https?://[^/?#@]+[^?#@]*$')),
 CHECK((feedback_role IS NULL)=(feedback_purpose IS NULL) AND (feedback_role IS NULL)=(feedback_subscription_ref IS NULL)),
 CONSTRAINT connection_second_person CHECK(approved_by IS NULL OR approved_by<>created_by),
 CONSTRAINT connection_active_is_proven CHECK(status<>'ACTIVE' OR (approved_by IS NOT NULL AND handshake_status='PASSED' AND profile<>'disabled')),
 CONSTRAINT connection_real_needs_gate CHECK(mode<>'REAL' OR gate_evidence_ref IS NOT NULL));
CREATE UNIQUE INDEX connections_one_active ON medicuria_programmes.connections(cell_id,facility_id) WHERE status='ACTIVE';

-- Scope list for the worker: ids only. Readable by the runtime in every scope, writable only in its own.
CREATE TABLE medicuria_programmes.worker_scopes(cell_id uuid NOT NULL, facility_id uuid NOT NULL, PRIMARY KEY(cell_id,facility_id));

-- ---------------------------------------------------------------- X-F-P02 sharing policy and dataset switches
CREATE TABLE medicuria_programmes.sharing_policies(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 dataset varchar(80) NOT NULL, revision int NOT NULL CHECK(revision>=1),
 status varchar(8) NOT NULL CHECK(status IN('DRAFT','ACTIVE','RETIRED','REJECTED')),
 purpose varchar(120) NOT NULL, basis varchar(9) NOT NULL CHECK(basis IN('STATUTORY','CONSENT')), legal_basis varchar(120) NOT NULL,
 recipient varchar(120) NOT NULL, data_classification varchar(64) NOT NULL,
 field_allowlist text[] NOT NULL CHECK(cardinality(field_allowlist) BETWEEN 1 AND 60),
 retention_ref varchar(120) NOT NULL, approval_ref varchar(120) NOT NULL,
 effective_from date NOT NULL, effective_to date, CHECK(effective_to IS NULL OR effective_to>effective_from),
 created_by uuid NOT NULL, approved_by uuid, reason varchar(300) NOT NULL,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(), decided_at timestamptz,
 UNIQUE(cell_id,facility_id,id), UNIQUE(cell_id,facility_id,dataset,revision),
 CONSTRAINT policy_second_person CHECK(approved_by IS NULL OR approved_by<>created_by),
 CONSTRAINT policy_active_has_approver CHECK(status<>'ACTIVE' OR approved_by IS NOT NULL));
CREATE UNIQUE INDEX sharing_policies_one_active ON medicuria_programmes.sharing_policies(cell_id,facility_id,dataset) WHERE status='ACTIVE';
CREATE TABLE medicuria_programmes.dataset_switches(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, dataset varchar(80) NOT NULL,
 state varchar(9) NOT NULL CHECK(state IN('OFF','REQUESTED','ON')),
 requested_by uuid, approved_by uuid, reason varchar(300) NOT NULL,
 version bigint NOT NULL CHECK(version>=1), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,dataset),
 CONSTRAINT switch_second_person CHECK(state<>'ON' OR (requested_by IS NOT NULL AND approved_by IS NOT NULL AND approved_by<>requested_by)));

-- ---------------------------------------------------------------- X-F-P03 mappings
CREATE TABLE medicuria_programmes.mapping_versions(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 dataset varchar(80) NOT NULL, field varchar(64) NOT NULL, revision int NOT NULL CHECK(revision>=1),
 source_system varchar(120) NOT NULL, target_system varchar(300) NOT NULL,
 status varchar(8) NOT NULL CHECK(status IN('DRAFT','ACTIVE','RETIRED','REJECTED')),
 effective_from date NOT NULL, approval_ref varchar(120),
 fixture_status varchar(6) CHECK(fixture_status IN('PASSED','FAILED')), fixture_at timestamptz,
 line_count int NOT NULL CHECK(line_count BETWEEN 1 AND 5000), digest char(64) NOT NULL,
 created_by uuid NOT NULL, approved_by uuid, reason varchar(300) NOT NULL,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(), decided_at timestamptz,
 UNIQUE(cell_id,facility_id,id), UNIQUE(cell_id,facility_id,dataset,field,revision),
 CONSTRAINT mapping_second_person CHECK(approved_by IS NULL OR approved_by<>created_by),
 CONSTRAINT mapping_active_is_tested CHECK(status<>'ACTIVE' OR (approved_by IS NOT NULL AND fixture_status='PASSED' AND approval_ref IS NOT NULL)));
CREATE UNIQUE INDEX mapping_versions_one_active ON medicuria_programmes.mapping_versions(cell_id,facility_id,dataset,field) WHERE status='ACTIVE';
CREATE TABLE medicuria_programmes.mapping_lines(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, mapping_id uuid NOT NULL,
 source_code varchar(120) NOT NULL, target_code varchar(120) NOT NULL,
 PRIMARY KEY(cell_id,facility_id,mapping_id,source_code),
 FOREIGN KEY(cell_id,facility_id,mapping_id) REFERENCES medicuria_programmes.mapping_versions(cell_id,facility_id,id));

-- ---------------------------------------------------------------- X-F-P07 reporting route ownership
CREATE TABLE medicuria_programmes.report_routes(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 dataset varchar(80) NOT NULL, recipient varchar(120) NOT NULL, org_unit varchar(120) NOT NULL,
 period_start date NOT NULL, period_end date NOT NULL, CHECK(period_end>period_start),
 publisher varchar(16) NOT NULL CHECK(publisher IN('MEDICURIA_DIRECT','OHN_PROXY','EXISTING_HMIS')),
 epoch int NOT NULL CHECK(epoch>=1), replaces uuid,
 status varchar(8) NOT NULL CHECK(status IN('PROPOSED','ACTIVE','FENCED','REJECTED')),
 approval_ref varchar(120) NOT NULL, created_by uuid NOT NULL, approved_by uuid, reason varchar(300) NOT NULL,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(), decided_at timestamptz,
 UNIQUE(cell_id,facility_id,id), UNIQUE(cell_id,facility_id,dataset,recipient,org_unit,epoch),
 FOREIGN KEY(cell_id,facility_id,replaces) REFERENCES medicuria_programmes.report_routes(cell_id,facility_id,id),
 CONSTRAINT route_second_person CHECK(approved_by IS NULL OR approved_by<>created_by),
 CONSTRAINT route_active_has_approver CHECK(status<>'ACTIVE' OR approved_by IS NOT NULL));

-- ---------------------------------------------------------------- X-F-P04 outbound messages and receipts
CREATE TABLE medicuria_programmes.outbox_messages(
 event_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 seq bigint GENERATED ALWAYS AS IDENTITY, dataset varchar(80) NOT NULL, schema_version varchar(20) NOT NULL CHECK(schema_version ~ '^\d+\.\d+\.\d+$'),
 source_system varchar(120) NOT NULL, source_record_ref varchar(200) NOT NULL,
 aggregate_type varchar(80) NOT NULL, aggregate_ref varchar(200) NOT NULL, aggregate_version int NOT NULL CHECK(aggregate_version>=1),
 supersedes_event_id uuid, operation varchar(7) NOT NULL CHECK(operation IN('upsert','correct','retract')),
 observed_at timestamptz NOT NULL, recorded_at timestamptz NOT NULL, correlation_id uuid NOT NULL, causation_id uuid,
 synthetic boolean NOT NULL, consent_subject_ref uuid, route_id uuid, route_epoch int,
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object' AND octet_length(payload::text)<=262144), payload_digest char(64) NOT NULL CHECK(payload_digest ~ '^[0-9a-f]{64}$'),
 wire text, wire_digest char(64),                              -- the signed envelope, frozen at the first transmission and resent byte for byte
 state varchar(15) NOT NULL CHECK(state IN('committed_local','queued','transmitting','retry_scheduled','unknown','received','applied','rejected','quarantined','reconciled')),
 hold_reason varchar(80), last_code varchar(80), attempts int NOT NULL DEFAULT 0 CHECK(attempts>=0), redrives int NOT NULL DEFAULT 0 CHECK(redrives>=0),
 next_attempt_at timestamptz, lease_until timestamptz, lease_id uuid,
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(), received_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,event_id), UNIQUE(cell_id,facility_id,source_system,aggregate_type,aggregate_ref,aggregate_version),
 FOREIGN KEY(cell_id,facility_id,route_id) REFERENCES medicuria_programmes.report_routes(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,supersedes_event_id) REFERENCES medicuria_programmes.outbox_messages(cell_id,facility_id,event_id),
 CHECK((route_id IS NULL)=(route_epoch IS NULL)), CHECK((wire IS NULL)=(wire_digest IS NULL)));
CREATE INDEX outbox_messages_due ON medicuria_programmes.outbox_messages(cell_id,facility_id,seq) WHERE state IN('committed_local','queued','retry_scheduled','unknown','transmitting');
CREATE INDEX outbox_messages_period ON medicuria_programmes.outbox_messages(cell_id,facility_id,dataset,created_at);
CREATE TABLE medicuria_programmes.receipts(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, event_id uuid NOT NULL,
 source varchar(14) NOT NULL CHECK(source IN('TRANSPORT','RECEIVER','RECONCILIATION')),
 status varchar(11) NOT NULL CHECK(status IN('received','applied','duplicate','rejected','quarantined','reconciled')),
 http_status int, remote_receipt_ref varchar(200), digest char(64) NOT NULL, applied_version int, reason_code varchar(80), watermark varchar(200),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,event_id) REFERENCES medicuria_programmes.outbox_messages(cell_id,facility_id,event_id));
CREATE INDEX receipts_event ON medicuria_programmes.receipts(cell_id,facility_id,event_id,recorded_at);

-- ---------------------------------------------------------------- X-F-P06 inbound messages
CREATE TABLE medicuria_programmes.inbox_messages(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 sender varchar(120) NOT NULL, event_id uuid NOT NULL, digest char(64) NOT NULL CHECK(digest ~ '^[0-9a-f]{64}$'),
 dataset varchar(80) NOT NULL, aggregate_type varchar(80) NOT NULL, aggregate_ref varchar(200) NOT NULL, source_version int NOT NULL CHECK(source_version>=1),
 delivery_ref varchar(200) NOT NULL, correlation_id uuid NOT NULL, owner_module varchar(20) NOT NULL,
 envelope jsonb NOT NULL CHECK(octet_length(envelope::text)<=524288),
 state varchar(11) NOT NULL CHECK(state IN('ROUTED','APPLIED','REFUSED','QUARANTINED')), failure_code varchar(80),
 decided_by uuid, owner_record_ref varchar(120), reason varchar(300),
 ack_state varchar(7) NOT NULL CHECK(ack_state IN('NONE','PENDING','SENT')), ack_attempts int NOT NULL DEFAULT 0, next_ack_at timestamptz,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(), decided_at timestamptz, version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,id), UNIQUE(cell_id,facility_id,sender,event_id),
 CHECK(state NOT IN('APPLIED','REFUSED') OR decided_by IS NOT NULL), CHECK(state<>'APPLIED' OR owner_record_ref IS NOT NULL));
CREATE INDEX inbox_aggregate ON medicuria_programmes.inbox_messages(cell_id,facility_id,sender,aggregate_type,aggregate_ref,source_version);

-- ---------------------------------------------------------------- X-F-P05 exceptions
CREATE TABLE medicuria_programmes.exchange_exceptions(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 direction varchar(8) NOT NULL CHECK(direction IN('OUTBOUND','INBOUND')), message_ref uuid NOT NULL, dataset varchar(80) NOT NULL,
 failure_code varchar(80) NOT NULL, presented_digest char(64),
 status varchar(8) NOT NULL CHECK(status IN('OPEN','PROPOSED','RESOLVED')),
 resolution varchar(16) CHECK(resolution IN('REDRIVE','REQUEST_REVISION','CLOSE')), corrected_source_ref varchar(200), reason varchar(300),
 proposed_by uuid, approved_by uuid, version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), resolved_at timestamptz,
 UNIQUE(cell_id,facility_id,id),
 CONSTRAINT exception_second_person CHECK(approved_by IS NULL OR approved_by<>proposed_by),
 CHECK(status<>'RESOLVED' OR (approved_by IS NOT NULL AND proposed_by IS NOT NULL AND resolution IS NOT NULL)));
CREATE UNIQUE INDEX exceptions_one_open ON medicuria_programmes.exchange_exceptions(cell_id,facility_id,direction,message_ref,failure_code) WHERE status<>'RESOLVED';

-- ---------------------------------------------------------------- X-F-P07 reconciliation
CREATE TABLE medicuria_programmes.reconciliation_runs(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 dataset varchar(80) NOT NULL, period_start timestamptz NOT NULL, period_end timestamptz NOT NULL, CHECK(period_end>period_start),
 automatic boolean NOT NULL,
 status varchar(11) NOT NULL CHECK(status IN('PENDING','RECONCILED','STORED_ONLY','MISMATCH','UNAVAILABLE')),
 local_count int NOT NULL CHECK(local_count>=0), local_watermark varchar(200) NOT NULL, remote_count int, remote_watermark varchar(200),
 mismatches jsonb NOT NULL DEFAULT '[]'::jsonb, reason_code varchar(80),
 created_by uuid NOT NULL, version bigint NOT NULL DEFAULT 1 CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(), finished_at timestamptz,
 UNIQUE(cell_id,facility_id,id),
 CHECK(status<>'RECONCILED' OR (remote_count=local_count AND jsonb_array_length(mismatches)=0 AND remote_watermark IS NOT NULL)));

-- ---------------------------------------------------------------- X-F-P08 issuer-qualified identity links
CREATE TABLE medicuria_programmes.identity_links(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 patient_ref uuid NOT NULL, issuer varchar(120) NOT NULL, external_identifier varchar(120) NOT NULL,
 assurance varchar(17) NOT NULL CHECK(assurance IN('ISSUER_CONFIRMED','DOCUMENT_VERIFIED','DEMOGRAPHIC_ONLY')), candidate_ref varchar(120),
 evidence_refs text[] NOT NULL CHECK(cardinality(evidence_refs) BETWEEN 1 AND 10), reason varchar(300) NOT NULL,
 status varchar(15) NOT NULL CHECK(status IN('PROPOSED','LINKED','REJECTED','UNLINK_PROPOSED','UNLINKED')),
 proposed_by uuid NOT NULL, decided_by uuid, version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), decided_at timestamptz,
 UNIQUE(cell_id,facility_id,id),
 CONSTRAINT link_second_person CHECK(decided_by IS NULL OR decided_by<>proposed_by),
 CONSTRAINT link_needs_assurance CHECK(status NOT IN('LINKED','UNLINK_PROPOSED','UNLINKED') OR assurance<>'DEMOGRAPHIC_ONLY'),
 CHECK(status<>'LINKED' OR decided_by IS NOT NULL));
CREATE UNIQUE INDEX identity_links_external ON medicuria_programmes.identity_links(cell_id,facility_id,issuer,external_identifier) WHERE status IN('PROPOSED','LINKED','UNLINK_PROPOSED');
CREATE UNIQUE INDEX identity_links_patient ON medicuria_programmes.identity_links(cell_id,facility_id,patient_ref,issuer) WHERE status IN('PROPOSED','LINKED','UNLINK_PROPOSED');

-- ---------------------------------------------------------------- idempotency, audit, outbox
CREATE TABLE medicuria_programmes.command_idempotency(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, actor_id uuid NOT NULL, command_id uuid NOT NULL,
 request_hash char(64) NOT NULL, response jsonb, http_status int, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,actor_id,command_id));
CREATE TABLE medicuria_programmes.audit_events(
 event_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, aggregate_type varchar(40) NOT NULL, aggregate_id uuid NOT NULL,
 action varchar(40) NOT NULL, from_status varchar(20), to_status varchar(20), aggregate_version bigint NOT NULL, actor_id uuid NOT NULL, command_id uuid NOT NULL,
 details jsonb NOT NULL, digest char(64) NOT NULL, occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,event_id));
CREATE TABLE medicuria_programmes.outbox(
 event_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, event_type varchar(100) NOT NULL, aggregate_id uuid NOT NULL,
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'), created_at timestamptz NOT NULL DEFAULT clock_timestamp(), published_at timestamptz,
 FOREIGN KEY(cell_id,facility_id,event_id) REFERENCES medicuria_programmes.audit_events(cell_id,facility_id,event_id));
CREATE INDEX outbox_unpublished ON medicuria_programmes.outbox(created_at,event_id) WHERE published_at IS NULL;

-- ---------------------------------------------------------------- facility settings
CREATE TABLE medicuria_programmes.facility_settings(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, setting_key varchar(60) NOT NULL CHECK(setting_key ~ '^[a-z][a-z0-9_]{2,59}$'),
 value jsonb NOT NULL CHECK(jsonb_typeof(value)='number'), version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 updated_by uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(cell_id,facility_id,setting_key));
CREATE TABLE medicuria_programmes.facility_setting_history(
 change_id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, setting_key varchar(60) NOT NULL, version bigint NOT NULL CHECK(version>=1),
 previous_value jsonb, value jsonb NOT NULL, reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300), actor_id uuid NOT NULL, command_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(cell_id,facility_id,setting_key,version));

-- ---------------------------------------------------------------- immutability
CREATE FUNCTION medicuria_programmes.forbid_mutation() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN RAISE EXCEPTION 'programmes_immutable_record: % on %',TG_OP,TG_TABLE_NAME USING ERRCODE='integrity_constraint_violation'; END $t$;
-- Only the named columns may change, the version advances by one, and nothing is deleted.
CREATE FUNCTION medicuria_programmes.protect_row() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'programmes_immutable_record: %',TG_TABLE_NAME USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.version<>OLD.version+1 OR to_jsonb(NEW)-TG_ARGV::text[] IS DISTINCT FROM to_jsonb(OLD)-TG_ARGV::text[] THEN
  RAISE EXCEPTION 'programmes_immutable_record: %',TG_TABLE_NAME USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
CREATE FUNCTION medicuria_programmes.protect_status() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF OLD.status IN('RETIRED','REJECTED','FENCED','RESOLVED','UNLINKED') OR (OLD.status<>NEW.status AND NOT (OLD.status||'>'||NEW.status = ANY(TG_ARGV::text[]))) THEN
  RAISE EXCEPTION 'programmes_invalid_transition: % % to %',TG_TABLE_NAME,OLD.status,NEW.status USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
CREATE FUNCTION medicuria_programmes.protect_message() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF (OLD.wire IS NOT NULL AND (NEW.wire,NEW.wire_digest) IS DISTINCT FROM (OLD.wire,OLD.wire_digest)) OR OLD.state='reconciled'
  OR (OLD.state='applied' AND NEW.state NOT IN('applied','reconciled')) OR (OLD.state='received' AND NEW.state NOT IN('received','applied','rejected','quarantined','reconciled'))
  OR (OLD.state='rejected' AND NEW.state<>'rejected') OR (OLD.state='quarantined' AND NEW.state NOT IN('quarantined','queued')) OR NEW.redrives<OLD.redrives THEN
  RAISE EXCEPTION 'programmes_invalid_transition: message % to %',OLD.state,NEW.state USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
CREATE FUNCTION medicuria_programmes.refuse_route_overlap() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF NEW.status='ACTIVE' THEN
  PERFORM pg_advisory_xact_lock(hashtextextended('route|'||NEW.cell_id||NEW.facility_id||NEW.dataset||'|'||NEW.recipient||'|'||NEW.org_unit,39));
  IF EXISTS(SELECT 1 FROM medicuria_programmes.report_routes r WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.dataset=NEW.dataset AND r.recipient=NEW.recipient
   AND r.org_unit=NEW.org_unit AND r.status='ACTIVE' AND r.id<>NEW.id AND r.period_start<NEW.period_end AND NEW.period_start<r.period_end) THEN
   RAISE EXCEPTION 'programmes_route_overlap' USING ERRCODE='integrity_constraint_violation';
  END IF;
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER report_routes_overlap BEFORE INSERT OR UPDATE ON medicuria_programmes.report_routes FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.refuse_route_overlap();
CREATE TRIGGER connections_row BEFORE UPDATE OR DELETE ON medicuria_programmes.connections FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','handshake_status','handshake_code','handshake_at','approved_by','decided_at','version');
CREATE TRIGGER connections_status BEFORE UPDATE ON medicuria_programmes.connections FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('DRAFT>ACTIVE','DRAFT>REJECTED','ACTIVE>RETIRED');
CREATE TRIGGER policies_row BEFORE UPDATE OR DELETE ON medicuria_programmes.sharing_policies FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','approved_by','decided_at','version');
CREATE TRIGGER policies_status BEFORE UPDATE ON medicuria_programmes.sharing_policies FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('DRAFT>ACTIVE','DRAFT>REJECTED','ACTIVE>RETIRED');
CREATE TRIGGER switches_row BEFORE UPDATE OR DELETE ON medicuria_programmes.dataset_switches FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('state','requested_by','approved_by','reason','updated_at','version');
CREATE TRIGGER mappings_row BEFORE UPDATE OR DELETE ON medicuria_programmes.mapping_versions FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','fixture_status','fixture_at','approved_by','decided_at','version');
CREATE TRIGGER mappings_status BEFORE UPDATE ON medicuria_programmes.mapping_versions FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('DRAFT>ACTIVE','DRAFT>REJECTED','ACTIVE>RETIRED');
CREATE TRIGGER routes_row BEFORE UPDATE OR DELETE ON medicuria_programmes.report_routes FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','approved_by','decided_at','version');
CREATE TRIGGER routes_status BEFORE UPDATE ON medicuria_programmes.report_routes FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('PROPOSED>ACTIVE','PROPOSED>REJECTED','ACTIVE>FENCED');
CREATE TRIGGER messages_row BEFORE UPDATE OR DELETE ON medicuria_programmes.outbox_messages FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('wire','wire_digest','state','hold_reason','last_code','attempts','redrives','next_attempt_at','lease_until','lease_id','received_at','version');
CREATE TRIGGER messages_state BEFORE UPDATE ON medicuria_programmes.outbox_messages FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_message();
CREATE TRIGGER inbox_row BEFORE UPDATE OR DELETE ON medicuria_programmes.inbox_messages FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('state','delivery_ref','failure_code','decided_by','owner_record_ref','reason','ack_state','ack_attempts','next_ack_at','decided_at','version');
CREATE TRIGGER exceptions_row BEFORE UPDATE OR DELETE ON medicuria_programmes.exchange_exceptions FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','resolution','corrected_source_ref','reason','proposed_by','approved_by','resolved_at','version');
CREATE TRIGGER exceptions_status BEFORE UPDATE ON medicuria_programmes.exchange_exceptions FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('OPEN>PROPOSED','PROPOSED>OPEN','PROPOSED>RESOLVED');
CREATE TRIGGER runs_row BEFORE UPDATE OR DELETE ON medicuria_programmes.reconciliation_runs FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','remote_count','remote_watermark','mismatches','reason_code','finished_at','version');
CREATE TRIGGER links_row BEFORE UPDATE OR DELETE ON medicuria_programmes.identity_links FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','reason','proposed_by','decided_by','decided_at','version');
CREATE TRIGGER links_status BEFORE UPDATE ON medicuria_programmes.identity_links FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('PROPOSED>LINKED','PROPOSED>REJECTED','LINKED>UNLINK_PROPOSED','UNLINK_PROPOSED>UNLINKED','UNLINK_PROPOSED>LINKED');
CREATE TRIGGER settings_row BEFORE UPDATE OR DELETE ON medicuria_programmes.facility_settings FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('value','version','updated_by','updated_at');

DO $protect$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['mapping_lines','receipts','audit_events','facility_setting_history'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON medicuria_programmes.%I FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.forbid_mutation()',rel||'_immutable',rel);
 END LOOP;
 FOREACH rel IN ARRAY ARRAY['connections','worker_scopes','sharing_policies','dataset_switches','mapping_versions','mapping_lines','report_routes','outbox_messages','receipts',
  'inbox_messages','exchange_exceptions','reconciliation_runs','identity_links','command_idempotency','audit_events','outbox','facility_settings','facility_setting_history'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON medicuria_programmes.%I FOR EACH STATEMENT EXECUTE FUNCTION medicuria_programmes.forbid_mutation()',rel||'_no_truncate',rel);
  EXECUTE format('ALTER TABLE medicuria_programmes.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_programmes.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_programmes.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY programmes_scoped_access ON medicuria_programmes.%I FOR ALL TO medicuria_programmes_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $protect$;
CREATE POLICY programmes_worker_scope_list ON medicuria_programmes.worker_scopes FOR SELECT TO medicuria_programmes_runtime USING(true);

GRANT USAGE ON SCHEMA medicuria_programmes TO medicuria_programmes_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_programmes.connections,medicuria_programmes.sharing_policies,medicuria_programmes.dataset_switches,medicuria_programmes.mapping_versions,
 medicuria_programmes.report_routes,medicuria_programmes.outbox_messages,medicuria_programmes.inbox_messages,medicuria_programmes.exchange_exceptions,medicuria_programmes.reconciliation_runs,
 medicuria_programmes.identity_links,medicuria_programmes.command_idempotency,medicuria_programmes.facility_settings TO medicuria_programmes_runtime;
GRANT SELECT,INSERT ON medicuria_programmes.worker_scopes,medicuria_programmes.mapping_lines,medicuria_programmes.receipts,medicuria_programmes.audit_events,medicuria_programmes.outbox,
 medicuria_programmes.facility_setting_history TO medicuria_programmes_runtime;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA medicuria_programmes FROM PUBLIC;
COMMIT;
