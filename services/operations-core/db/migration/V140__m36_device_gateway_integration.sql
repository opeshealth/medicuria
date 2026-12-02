-- MEDICURIA V140 - M36 device, analyzer and bedside gateway integration (M36-owned tables only, additive).
-- Built at the product owner's direction; source for M36 was unknown (Issue #71). Not claimed complete.
-- Every configuration table (approved device models, field mappings, clock policy) ships EMPTY: nothing here invents a
-- device model, protocol, observation code, unit, tolerance or plausibility limit. A workflow with no configured value fails closed.
-- Patient identity/consent contracts (M01/P03) are NOT modelled: patient_ref is an opaque uuid attested by a named verifier.
-- Apply as the migration owner after V072. The runtime role gets least privilege (no DELETE anywhere); every table is FORCE RLS on cell+facility.
BEGIN;

-- 1. Maker-checker row guard shared by models / mappings / clock policy: only decision fields change.
CREATE FUNCTION medicuria_operations.m36_decision_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm36_history_immutable' USING ERRCODE='23000'; END IF;
 IF (to_jsonb(NEW)-'decision'-'decided_by'-'decided_at') IS DISTINCT FROM (to_jsonb(OLD)-'decision'-'decided_by'-'decided_at') THEN
  RAISE EXCEPTION 'm36_content_immutable' USING ERRCODE='23000';
 END IF;
 IF NOT ((OLD.decision='PENDING' AND NEW.decision IN('APPROVED','REJECTED') AND NEW.decided_by IS NOT NULL AND NEW.decided_by<>OLD.proposed_by)
      OR (OLD.decision='APPROVED' AND NEW.decision='RETIRED' AND NEW.decided_by IS NOT DISTINCT FROM OLD.decided_by AND NEW.decided_at IS NOT DISTINCT FROM OLD.decided_at)
      OR (NEW.decision=OLD.decision AND NEW.decided_by IS NOT DISTINCT FROM OLD.decided_by AND NEW.decided_at IS NOT DISTINCT FROM OLD.decided_at)) THEN
  RAISE EXCEPTION 'm36_decision_transition_denied' USING ERRCODE='23000';
 END IF;
 RETURN NEW;
END $fn$;

-- 2. Approved device model catalogue (EMPTY; maker-checker).
CREATE TABLE medicuria_operations.m36_device_models(
 model_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 vendor_ref varchar(80) NOT NULL CHECK(vendor_ref ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 model_ref varchar(80) NOT NULL CHECK(model_ref ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 protocol_ref varchar(40) NOT NULL CHECK(protocol_ref ~ '^[A-Za-z0-9_.:/-]{1,40}$'),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decision varchar(10) NOT NULL DEFAULT 'PENDING' CHECK(decision IN('PENDING','APPROVED','REJECTED','RETIRED')),
 decided_by uuid, decided_at timestamptz,
 UNIQUE(cell_id,facility_id,model_id),
 CONSTRAINT m36_model_decided_consistent CHECK((decision='PENDING')=(decided_by IS NULL AND decided_at IS NULL)),
 CONSTRAINT m36_model_maker_checker CHECK(decided_by IS NULL OR decided_by<>proposed_by)
);
CREATE UNIQUE INDEX m36_one_pending_model ON medicuria_operations.m36_device_models(cell_id,facility_id,vendor_ref,model_ref) WHERE decision='PENDING';
CREATE UNIQUE INDEX m36_one_approved_model ON medicuria_operations.m36_device_models(cell_id,facility_id,vendor_ref,model_ref) WHERE decision='APPROVED';
CREATE TRIGGER m36_model_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m36_device_models
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m36_decision_guard();

-- 3. Facility policy: clock tolerance and heartbeat staleness (EMPTY; maker-checker). Absent policy => readings quarantine, connectivity UNKNOWN.
CREATE TABLE medicuria_operations.m36_facility_policy(
 policy_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 max_clock_skew_seconds integer NOT NULL CHECK(max_clock_skew_seconds BETWEEN 1 AND 86400),
 heartbeat_stale_seconds integer NOT NULL CHECK(heartbeat_stale_seconds BETWEEN 1 AND 604800),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decision varchar(10) NOT NULL DEFAULT 'PENDING' CHECK(decision IN('PENDING','APPROVED','REJECTED','RETIRED')),
 decided_by uuid, decided_at timestamptz,
 CONSTRAINT m36_policy_decided_consistent CHECK((decision='PENDING')=(decided_by IS NULL AND decided_at IS NULL)),
 CONSTRAINT m36_policy_maker_checker CHECK(decided_by IS NULL OR decided_by<>proposed_by)
);
CREATE UNIQUE INDEX m36_one_pending_policy ON medicuria_operations.m36_facility_policy(cell_id,facility_id) WHERE decision='PENDING';
CREATE UNIQUE INDEX m36_one_approved_policy ON medicuria_operations.m36_facility_policy(cell_id,facility_id) WHERE decision='APPROVED';
CREATE TRIGGER m36_policy_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m36_facility_policy
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m36_decision_guard();

-- 4. Gateways (diagnostic subject) and insert-only diagnostic reports.
CREATE TABLE medicuria_operations.m36_gateways(
 gateway_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 gateway_ref varchar(80) NOT NULL CHECK(gateway_ref ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 location_ref varchar(80) NOT NULL CHECK(location_ref ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,gateway_id),
 UNIQUE(cell_id,facility_id,gateway_ref)
);
CREATE TABLE medicuria_operations.m36_gateway_reports(
 report_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, gateway_id uuid NOT NULL,
 reported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reported_by uuid NOT NULL,
 status_code varchar(10) NOT NULL CHECK(status_code IN('OK','DEGRADED','ERROR')),
 queue_depth integer NOT NULL CHECK(queue_depth>=0),
 retry_count integer NOT NULL CHECK(retry_count>=0),
 last_delivery_at timestamptz,
 clock_drift_seconds integer,
 firmware_ref varchar(80) CHECK(firmware_ref IS NULL OR firmware_ref ~ '^[A-Za-z0-9_.:/+-]{1,80}$'),
 error_code varchar(60) CHECK(error_code IS NULL OR error_code ~ '^[A-Za-z0-9_.:/-]{1,60}$'),
 CONSTRAINT m36_report_error_consistent CHECK((status_code='OK')=(error_code IS NULL)),
 FOREIGN KEY(cell_id,facility_id,gateway_id) REFERENCES medicuria_operations.m36_gateways(cell_id,facility_id,gateway_id)
);
CREATE INDEX m36_gateway_report_latest ON medicuria_operations.m36_gateway_reports(cell_id,facility_id,gateway_id,reported_at DESC);

-- 5. Devices: enrolled -> mapped -> active <-> quarantined; any non-retired -> retired (terminal).
CREATE TABLE medicuria_operations.m36_devices(
 device_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 model_id uuid NOT NULL,
 serial_ref varchar(80) NOT NULL CHECK(serial_ref ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 location_ref varchar(80) CHECK(location_ref IS NULL OR location_ref ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 firmware_ref varchar(80) CHECK(firmware_ref IS NULL OR firmware_ref ~ '^[A-Za-z0-9_.:/+-]{1,80}$'),
 gateway_id uuid,
 credential_ref varchar(160) CHECK(credential_ref IS NULL OR credential_ref ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 state varchar(12) NOT NULL DEFAULT 'ENROLLED' CHECK(state IN('ENROLLED','MAPPED','ACTIVE','QUARANTINED','RETIRED')),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 state_reason varchar(60) CHECK(state_reason IS NULL OR state_reason ~ '^[A-Za-z0-9_.:/-]{1,60}$'),
 created_by uuid NOT NULL, last_actor uuid NOT NULL,
 last_seen_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,device_id),
 UNIQUE(cell_id,facility_id,model_id,serial_ref),
 FOREIGN KEY(cell_id,facility_id,model_id) REFERENCES medicuria_operations.m36_device_models(cell_id,facility_id,model_id),
 FOREIGN KEY(cell_id,facility_id,gateway_id) REFERENCES medicuria_operations.m36_gateways(cell_id,facility_id,gateway_id),
 CONSTRAINT m36_quarantine_needs_reason CHECK(state NOT IN('QUARANTINED','RETIRED') OR state_reason IS NOT NULL)
);
CREATE INDEX m36_device_fleet ON medicuria_operations.m36_devices(cell_id,facility_id,state,updated_at DESC);

CREATE TABLE medicuria_operations.m36_mappings(
 mapping_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, device_id uuid NOT NULL,
 source_code varchar(80) NOT NULL CHECK(source_code ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 observation_code varchar(80) NOT NULL CHECK(observation_code ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 unit varchar(40) NOT NULL CHECK(unit ~ '^[A-Za-z0-9_.:/%^*-]{1,40}$'),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decision varchar(10) NOT NULL DEFAULT 'PENDING' CHECK(decision IN('PENDING','APPROVED','REJECTED','RETIRED')),
 decided_by uuid, decided_at timestamptz,
 UNIQUE(cell_id,facility_id,mapping_id),
 FOREIGN KEY(cell_id,facility_id,device_id) REFERENCES medicuria_operations.m36_devices(cell_id,facility_id,device_id),
 CONSTRAINT m36_mapping_decided_consistent CHECK((decision='PENDING')=(decided_by IS NULL AND decided_at IS NULL)),
 CONSTRAINT m36_mapping_maker_checker CHECK(decided_by IS NULL OR decided_by<>proposed_by)
);
CREATE UNIQUE INDEX m36_one_pending_mapping ON medicuria_operations.m36_mappings(device_id,source_code) WHERE decision='PENDING';
CREATE UNIQUE INDEX m36_one_approved_mapping ON medicuria_operations.m36_mappings(device_id,source_code) WHERE decision='APPROVED';
CREATE TRIGGER m36_mapping_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m36_mappings
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m36_decision_guard();

CREATE FUNCTION medicuria_operations.m36_device_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE model_ok boolean; map_ok boolean;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm36_device_history_immutable' USING ERRCODE='23000'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT decision='APPROVED' INTO model_ok FROM medicuria_operations.m36_device_models
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND model_id=NEW.model_id;
  IF model_ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'm36_model_not_approved' USING ERRCODE='23000'; END IF;
  IF NEW.state<>'ENROLLED' OR NEW.version<>1 THEN RAISE EXCEPTION 'm36_device_must_start_enrolled' USING ERRCODE='23000'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.state='RETIRED' THEN RAISE EXCEPTION 'm36_device_retired_terminal' USING ERRCODE='23000'; END IF;
 IF (to_jsonb(NEW)-'state'-'version'-'state_reason'-'last_actor'-'last_seen_at'-'updated_at'-'location_ref'-'firmware_ref'-'gateway_id'-'credential_ref')
    IS DISTINCT FROM (to_jsonb(OLD)-'state'-'version'-'state_reason'-'last_actor'-'last_seen_at'-'updated_at'-'location_ref'-'firmware_ref'-'gateway_id'-'credential_ref') THEN
  RAISE EXCEPTION 'm36_device_identity_immutable' USING ERRCODE='23000';
 END IF;
 IF NEW.state<>OLD.state THEN
  IF NOT ((OLD.state='ENROLLED' AND NEW.state IN('MAPPED','RETIRED'))
       OR (OLD.state='MAPPED' AND NEW.state IN('ACTIVE','RETIRED'))
       OR (OLD.state='ACTIVE' AND NEW.state IN('QUARANTINED','RETIRED'))
       OR (OLD.state='QUARANTINED' AND NEW.state IN('ACTIVE','RETIRED'))) THEN
   RAISE EXCEPTION 'm36_device_transition_denied' USING ERRCODE='23000';
  END IF;
  IF NEW.version<=OLD.version THEN RAISE EXCEPTION 'm36_device_version_must_advance' USING ERRCODE='23000'; END IF;
  IF NEW.state IN('MAPPED','ACTIVE') THEN
   SELECT EXISTS(SELECT 1 FROM medicuria_operations.m36_mappings WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id
     AND device_id=NEW.device_id AND decision='APPROVED') INTO map_ok;
   IF NOT map_ok THEN RAISE EXCEPTION 'm36_approved_mapping_required' USING ERRCODE='23000'; END IF;
  END IF;
  IF NEW.state='ACTIVE' THEN
   IF NEW.location_ref IS NULL THEN RAISE EXCEPTION 'm36_location_required' USING ERRCODE='23000'; END IF;
   SELECT decision='APPROVED' INTO model_ok FROM medicuria_operations.m36_device_models
    WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND model_id=NEW.model_id;
   IF model_ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'm36_model_not_approved' USING ERRCODE='23000'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER m36_device_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.m36_devices
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m36_device_guard();

-- 6. Patient-device association: independent verifier, one open association per device, no overlapping history.
CREATE TABLE medicuria_operations.m36_associations(
 association_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, device_id uuid NOT NULL,
 patient_ref uuid NOT NULL,
 location_ref varchar(80) NOT NULL CHECK(location_ref ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 starts_at timestamptz NOT NULL,
 ends_at timestamptz,
 state varchar(24) NOT NULL DEFAULT 'PENDING_VERIFICATION' CHECK(state IN('PENDING_VERIFICATION','ACTIVE','ENDED','REJECTED')),
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 verified_by uuid, verified_at timestamptz,
 ended_by uuid,
 UNIQUE(cell_id,facility_id,association_id),
 FOREIGN KEY(cell_id,facility_id,device_id) REFERENCES medicuria_operations.m36_devices(cell_id,facility_id,device_id),
 CONSTRAINT m36_assoc_verifier_independent CHECK(verified_by IS NULL OR verified_by<>created_by),
 CONSTRAINT m36_assoc_state_fields CHECK(
  (state='PENDING_VERIFICATION' AND verified_by IS NULL AND ends_at IS NULL AND ended_by IS NULL)
  OR (state='ACTIVE' AND verified_by IS NOT NULL AND ends_at IS NULL AND ended_by IS NULL)
  OR (state='ENDED' AND verified_by IS NOT NULL AND ends_at IS NOT NULL AND ended_by IS NOT NULL AND ends_at>=starts_at)
  OR (state='REJECTED' AND verified_by IS NOT NULL AND ends_at IS NULL AND ended_by IS NULL))
);
CREATE UNIQUE INDEX m36_one_open_association_per_device ON medicuria_operations.m36_associations(device_id)
 WHERE state IN('PENDING_VERIFICATION','ACTIVE');
CREATE INDEX m36_assoc_window ON medicuria_operations.m36_associations(cell_id,facility_id,device_id,starts_at);

CREATE FUNCTION medicuria_operations.m36_association_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE dev_state text; overlap boolean;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm36_association_history_immutable' USING ERRCODE='23000'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT state INTO dev_state FROM medicuria_operations.m36_devices
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND device_id=NEW.device_id;
  IF dev_state IS DISTINCT FROM 'ACTIVE' THEN RAISE EXCEPTION 'm36_device_not_active' USING ERRCODE='23000'; END IF;
  IF NEW.state<>'PENDING_VERIFICATION' THEN RAISE EXCEPTION 'm36_association_must_start_pending' USING ERRCODE='23000'; END IF;
  SELECT EXISTS(SELECT 1 FROM medicuria_operations.m36_associations a WHERE a.device_id=NEW.device_id AND a.state IN('ACTIVE','ENDED')
    AND (a.ends_at IS NULL OR a.ends_at>NEW.starts_at)) INTO overlap;
  IF overlap THEN RAISE EXCEPTION 'm36_association_overlap' USING ERRCODE='23000'; END IF;
  RETURN NEW;
 END IF;
 IF (to_jsonb(NEW)-'state'-'ends_at'-'verified_by'-'verified_at'-'ended_by') IS DISTINCT FROM (to_jsonb(OLD)-'state'-'ends_at'-'verified_by'-'verified_at'-'ended_by') THEN
  RAISE EXCEPTION 'm36_association_content_immutable' USING ERRCODE='23000';
 END IF;
 IF NEW.state<>OLD.state AND NOT ((OLD.state='PENDING_VERIFICATION' AND NEW.state IN('ACTIVE','REJECTED'))
                               OR (OLD.state='ACTIVE' AND NEW.state='ENDED')) THEN
  RAISE EXCEPTION 'm36_association_transition_denied' USING ERRCODE='23000';
 END IF;
 IF NEW.state=OLD.state AND to_jsonb(NEW) IS DISTINCT FROM to_jsonb(OLD) THEN
  RAISE EXCEPTION 'm36_association_content_immutable' USING ERRCODE='23000';
 END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER m36_association_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.m36_associations
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m36_association_guard();

-- 7. Readings: raw digest + normalised value; unsafe readings are quarantined, never silently charted.
CREATE TABLE medicuria_operations.m36_readings(
 reading_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, device_id uuid NOT NULL,
 association_id uuid,
 source_code varchar(80) NOT NULL CHECK(source_code ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 observation_code varchar(80) CHECK(observation_code IS NULL OR observation_code ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 value_num numeric(20,6) NOT NULL,
 unit varchar(40) NOT NULL CHECK(unit ~ '^[A-Za-z0-9_.:/%^*-]{1,40}$'),
 raw_ref varchar(160) NOT NULL CHECK(raw_ref ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 raw_digest char(64) NOT NULL CHECK(raw_digest ~ '^[0-9a-f]{64}$'),
 device_time timestamptz NOT NULL,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 clock_skew_seconds integer NOT NULL,
 status varchar(12) NOT NULL CHECK(status IN('ACCEPTED','QUARANTINED','RELEASED','REJECTED')),
 quarantine_reason varchar(30) CHECK(quarantine_reason IN('DEVICE_NOT_ACTIVE','NO_MAPPING','UNIT_MISMATCH','CLOCK_POLICY_MISSING','CLOCK_SKEW_EXCEEDED','NO_ASSOCIATION')),
 ingested_by uuid NOT NULL,
 reviewed_by uuid, reviewed_at timestamptz,
 review_note_code varchar(60) CHECK(review_note_code IS NULL OR review_note_code ~ '^[A-Za-z0-9_.:/-]{1,60}$'),
 UNIQUE(cell_id,facility_id,device_id,raw_digest),
 FOREIGN KEY(cell_id,facility_id,device_id) REFERENCES medicuria_operations.m36_devices(cell_id,facility_id,device_id),
 FOREIGN KEY(cell_id,facility_id,association_id) REFERENCES medicuria_operations.m36_associations(cell_id,facility_id,association_id),
 CONSTRAINT m36_reading_reason_consistent CHECK((status='ACCEPTED')=(quarantine_reason IS NULL)),
 CONSTRAINT m36_reading_charted_needs_association CHECK(status NOT IN('ACCEPTED','RELEASED') OR (association_id IS NOT NULL AND observation_code IS NOT NULL)),
 CONSTRAINT m36_reading_review_consistent CHECK((status IN('RELEASED','REJECTED'))=(reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND review_note_code IS NOT NULL)),
 CONSTRAINT m36_reading_reviewer_independent CHECK(reviewed_by IS NULL OR reviewed_by<>ingested_by)
);
CREATE INDEX m36_reading_review_queue ON medicuria_operations.m36_readings(cell_id,facility_id,status,received_at DESC);
CREATE INDEX m36_reading_device_time ON medicuria_operations.m36_readings(cell_id,facility_id,device_id,device_time DESC);

CREATE FUNCTION medicuria_operations.m36_reading_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE ok boolean;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm36_reading_history_immutable' USING ERRCODE='23000'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status NOT IN('ACCEPTED','QUARANTINED') THEN RAISE EXCEPTION 'm36_reading_must_start_accepted_or_quarantined' USING ERRCODE='23000'; END IF;
  RETURN NEW;
 END IF;
 IF (to_jsonb(NEW)-'status'-'association_id'-'reviewed_by'-'reviewed_at'-'review_note_code') IS DISTINCT FROM (to_jsonb(OLD)-'status'-'association_id'-'reviewed_by'-'reviewed_at'-'review_note_code') THEN
  RAISE EXCEPTION 'm36_reading_content_immutable' USING ERRCODE='23000';
 END IF;
 IF NEW.status=OLD.status THEN
  IF to_jsonb(NEW) IS DISTINCT FROM to_jsonb(OLD) THEN RAISE EXCEPTION 'm36_reading_content_immutable' USING ERRCODE='23000'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.status<>'QUARANTINED' OR NEW.status NOT IN('RELEASED','REJECTED') THEN
  RAISE EXCEPTION 'm36_reading_transition_denied' USING ERRCODE='23000';
 END IF;
 IF NEW.status='RELEASED' THEN
  -- Only reasons a human can resolve with evidence may be released; unit, mapping and inactive-device faults can only be rejected.
  IF OLD.quarantine_reason NOT IN('NO_ASSOCIATION','CLOCK_POLICY_MISSING','CLOCK_SKEW_EXCEEDED') THEN
   RAISE EXCEPTION 'm36_reading_reason_not_releasable' USING ERRCODE='23000';
  END IF;
  SELECT EXISTS(SELECT 1 FROM medicuria_operations.m36_associations a
   WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.association_id=NEW.association_id
     AND a.device_id=NEW.device_id AND a.state IN('ACTIVE','ENDED') AND a.verified_by IS NOT NULL
     AND a.starts_at<=NEW.device_time AND (a.ends_at IS NULL OR a.ends_at>=NEW.device_time)) INTO ok;
  IF NOT ok THEN RAISE EXCEPTION 'm36_verified_association_covering_time_required' USING ERRCODE='23000'; END IF;
  IF NEW.observation_code IS NULL THEN RAISE EXCEPTION 'm36_mapping_required' USING ERRCODE='23000'; END IF;
 END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER m36_reading_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.m36_readings
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m36_reading_guard();

-- 8. Idempotency, audit and outbox (same transaction as the change).
CREATE TABLE medicuria_operations.m36_commands(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, actor_id uuid NOT NULL, command_id uuid NOT NULL,
 request_sha256 char(64) NOT NULL CHECK(request_sha256 ~ '^[a-f0-9]{64}$'),
 entity_id uuid, result_version bigint CHECK(result_version>=1),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,actor_id,command_id),
 CHECK((entity_id IS NULL)=(result_version IS NULL))
);
CREATE TABLE medicuria_operations.m36_audit_events(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 entity_type varchar(20) NOT NULL, entity_id uuid NOT NULL,
 action varchar(40) NOT NULL, from_state varchar(30), to_state varchar(30),
 actor_id uuid NOT NULL, command_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,event_id)
);
CREATE INDEX m36_audit_entity ON medicuria_operations.m36_audit_events(cell_id,facility_id,entity_id,occurred_at DESC);
CREATE TABLE medicuria_operations.m36_outbox(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 event_type varchar(60) NOT NULL, entity_id uuid NOT NULL,
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 published_at timestamptz,
 FOREIGN KEY(cell_id,facility_id,event_id) REFERENCES medicuria_operations.m36_audit_events(cell_id,facility_id,event_id)
);
CREATE INDEX m36_outbox_unpublished ON medicuria_operations.m36_outbox(created_at,event_id) WHERE published_at IS NULL;

-- 9. FORCE RLS on cell+facility and least-privilege grants (no DELETE; reports/audit/outbox are insert-only for the runtime).
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['m36_device_models','m36_facility_policy','m36_gateways','m36_gateway_reports','m36_devices','m36_mappings',
   'm36_associations','m36_readings','m36_commands','m36_audit_events','m36_outbox']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY m36_cell_facility ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m36_device_models,medicuria_operations.m36_facility_policy,
 medicuria_operations.m36_devices,medicuria_operations.m36_mappings,medicuria_operations.m36_associations,
 medicuria_operations.m36_readings,medicuria_operations.m36_commands TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.m36_gateways,medicuria_operations.m36_gateway_reports,
 medicuria_operations.m36_audit_events,medicuria_operations.m36_outbox TO medicuria_operations_runtime;
COMMIT;
