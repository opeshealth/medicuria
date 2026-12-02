-- M15 Blood bank and transfusion (V090). Apply after V072 as migration owner.
-- Built at the product owner's direction; source unknown (Issue #71); NOT claimed complete.
-- Additive only. Every clinical / policy value (compatibility pairs, screening tests and accepted results,
-- storage locations, patient grouping and crossmatch evidence) lives in AUTHORITY tables that ship EMPTY and
-- are read-only to the runtime role. With nothing configured the workflows fail closed.
BEGIN;

-- ---------- authority tables (runtime: SELECT only; populated by an independent policy / laboratory authority) ----------
CREATE TABLE medicuria_operations.blood_storage_locations (
 location_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 storage_code varchar(160) NOT NULL CHECK(storage_code ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 approved_by uuid NOT NULL,
 source_ref varchar(160) NOT NULL CHECK(source_ref<>''),
 valid_from timestamptz NOT NULL,
 valid_until timestamptz NOT NULL,
 revoked_at timestamptz,
 CHECK(valid_until>valid_from)
);
CREATE INDEX blood_storage_active ON medicuria_operations.blood_storage_locations(cell_id,facility_id,storage_code) WHERE revoked_at IS NULL;

CREATE TABLE medicuria_operations.blood_screening_policy (
 policy_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 product_code varchar(80) NOT NULL CHECK(product_code ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 test_code varchar(80) NOT NULL CHECK(test_code ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 accepted_result_code varchar(80) NOT NULL CHECK(accepted_result_code ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 approved_by uuid NOT NULL,
 source_ref varchar(160) NOT NULL CHECK(source_ref<>''),
 valid_from timestamptz NOT NULL,
 valid_until timestamptz NOT NULL,
 revoked_at timestamptz,
 CHECK(valid_until>valid_from)
);
CREATE INDEX blood_screening_policy_active ON medicuria_operations.blood_screening_policy(cell_id,facility_id,product_code) WHERE revoked_at IS NULL;

CREATE TABLE medicuria_operations.blood_compat_policy (
 policy_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 product_code varchar(80) NOT NULL CHECK(product_code ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 recipient_group_code varchar(40) NOT NULL CHECK(recipient_group_code ~ '^[A-Za-z0-9_.:/+-]{1,40}$'),
 unit_group_code varchar(40) NOT NULL CHECK(unit_group_code ~ '^[A-Za-z0-9_.:/+-]{1,40}$'),
 crossmatch_required boolean NOT NULL,
 crossmatch_accepted_result varchar(80),
 approved_by uuid NOT NULL,
 source_ref varchar(160) NOT NULL CHECK(source_ref<>''),
 valid_from timestamptz NOT NULL,
 valid_until timestamptz NOT NULL,
 revoked_at timestamptz,
 CHECK(valid_until>valid_from),
 CHECK(NOT crossmatch_required OR crossmatch_accepted_result IS NOT NULL)
);
CREATE INDEX blood_compat_policy_active ON medicuria_operations.blood_compat_policy(cell_id,facility_id,product_code,recipient_group_code,unit_group_code) WHERE revoked_at IS NULL;

-- ---------- core aggregate ----------
CREATE TABLE medicuria_operations.blood_units (
 unit_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 unit_ref varchar(160) NOT NULL CHECK(unit_ref ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 product_code varchar(80) NOT NULL CHECK(product_code ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 group_code varchar(40) NOT NULL CHECK(group_code ~ '^[A-Za-z0-9_.:/+-]{1,40}$'),
 origin_ref varchar(160) NOT NULL CHECK(origin_ref ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 collected_at timestamptz,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 state varchar(16) NOT NULL CHECK(state IN ('RECEIVED','QUARANTINED','AVAILABLE','RESERVED','ISSUED','ADMINISTERED','RETURNED','DISCARDED')),
 version bigint NOT NULL CHECK(version>=1),
 storage_code varchar(160),
 intake_actor uuid NOT NULL,
 last_actor uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,unit_id),
 UNIQUE(cell_id,facility_id,unit_ref),
 CHECK(collected_at IS NULL OR collected_at<=received_at),
 CHECK(expires_at>received_at),
 CHECK((state IN ('AVAILABLE','RESERVED')) = (storage_code IS NOT NULL))
);
CREATE INDEX blood_units_worklist ON medicuria_operations.blood_units(cell_id,facility_id,state,expires_at,unit_id);

CREATE TABLE medicuria_operations.blood_screening_results (
 result_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 unit_id uuid NOT NULL,
 test_code varchar(80) NOT NULL CHECK(test_code ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 result_code varchar(80) NOT NULL CHECK(result_code ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,unit_id) REFERENCES medicuria_operations.blood_units(cell_id,facility_id,unit_id),
 UNIQUE(cell_id,facility_id,unit_id,test_code)
);

-- Independent laboratory evidence (M11 seam). Runtime SELECT only. The recipient group comes from here, never from a request body.
CREATE TABLE medicuria_operations.blood_patient_evidence (
 evidence_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 patient_ref uuid NOT NULL,
 kind varchar(12) NOT NULL CHECK(kind IN ('GROUPING','CROSSMATCH')),
 group_code varchar(40) CHECK(group_code IS NULL OR group_code ~ '^[A-Za-z0-9_.:/+-]{1,40}$'),
 unit_id uuid,
 result_code varchar(80) CHECK(result_code IS NULL OR result_code ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 external_ref varchar(160) NOT NULL CHECK(external_ref<>''),
 authority_issuer varchar(160) NOT NULL CHECK(authority_issuer<>''),
 approved_by uuid NOT NULL,
 valid_from timestamptz NOT NULL,
 valid_until timestamptz NOT NULL,
 revoked_at timestamptz,
 FOREIGN KEY(cell_id,facility_id,unit_id) REFERENCES medicuria_operations.blood_units(cell_id,facility_id,unit_id),
 CHECK(valid_until>valid_from),
 CHECK((kind='GROUPING' AND group_code IS NOT NULL AND unit_id IS NULL AND result_code IS NULL)
    OR (kind='CROSSMATCH' AND group_code IS NULL AND unit_id IS NOT NULL AND result_code IS NOT NULL))
);
CREATE INDEX blood_patient_evidence_lookup ON medicuria_operations.blood_patient_evidence(cell_id,facility_id,patient_ref,kind) WHERE revoked_at IS NULL;

CREATE TABLE medicuria_operations.blood_reservations (
 reservation_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 unit_id uuid NOT NULL,
 patient_ref uuid NOT NULL,
 request_ref varchar(160) NOT NULL CHECK(request_ref ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 grouping_evidence_id uuid NOT NULL REFERENCES medicuria_operations.blood_patient_evidence(evidence_id),
 crossmatch_evidence_id uuid REFERENCES medicuria_operations.blood_patient_evidence(evidence_id),
 compat_policy_id uuid NOT NULL REFERENCES medicuria_operations.blood_compat_policy(policy_id),
 status varchar(16) NOT NULL CHECK(status IN ('ACTIVE','RELEASED','ISSUED','ADMINISTERED','RETURNED','COMPLETED')),
 reserved_by uuid NOT NULL,
 issued_by uuid,
 issue_receiver uuid,
 transport_ref varchar(160),
 issued_at timestamptz,
 returned_by uuid,
 return_condition varchar(80),
 returned_at timestamptz,
 reaction_open boolean NOT NULL DEFAULT false,
 reserved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,unit_id) REFERENCES medicuria_operations.blood_units(cell_id,facility_id,unit_id),
 UNIQUE(cell_id,facility_id,reservation_id),
 CHECK(issue_receiver IS NULL OR issue_receiver<>issued_by),
 CHECK(status NOT IN ('ISSUED','ADMINISTERED','COMPLETED','RETURNED') OR (issued_by IS NOT NULL AND issue_receiver IS NOT NULL AND issued_at IS NOT NULL))
);
-- at most one open reservation chain per unit
CREATE UNIQUE INDEX blood_one_open_reservation ON medicuria_operations.blood_reservations(cell_id,facility_id,unit_id)
 WHERE status IN ('ACTIVE','ISSUED','ADMINISTERED');
CREATE INDEX blood_reservation_patient ON medicuria_operations.blood_reservations(cell_id,facility_id,patient_ref);

CREATE TABLE medicuria_operations.blood_bedside_checks (
 check_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 reservation_id uuid NOT NULL,
 unit_id uuid NOT NULL,
 check_no smallint CHECK(check_no IN (1,2)),
 actor_id uuid NOT NULL,
 scanned_patient_ref uuid NOT NULL,
 scanned_unit_ref varchar(160) NOT NULL CHECK(scanned_unit_ref ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 outcome varchar(10) NOT NULL CHECK(outcome IN ('PASS','MISMATCH')),
 checked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,reservation_id) REFERENCES medicuria_operations.blood_reservations(cell_id,facility_id,reservation_id),
 CHECK((outcome='PASS') = (check_no IS NOT NULL))
);
CREATE UNIQUE INDEX blood_bedside_pass_actor ON medicuria_operations.blood_bedside_checks(cell_id,facility_id,reservation_id,actor_id) WHERE outcome='PASS';
CREATE UNIQUE INDEX blood_bedside_pass_no ON medicuria_operations.blood_bedside_checks(cell_id,facility_id,reservation_id,check_no) WHERE outcome='PASS';

CREATE TABLE medicuria_operations.blood_transfusion_events (
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 reservation_id uuid NOT NULL,
 unit_id uuid NOT NULL,
 kind varchar(16) NOT NULL CHECK(kind IN ('START','OBSERVATION','REACTION','REACTION_REVIEW','COMPLETE')),
 observation_code varchar(80) CHECK(observation_code IS NULL OR observation_code ~ '^[A-Za-z0-9_.:/-]{1,80}$'),
 observation_ref varchar(160) CHECK(observation_ref IS NULL OR observation_ref ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 actor_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,reservation_id) REFERENCES medicuria_operations.blood_reservations(cell_id,facility_id,reservation_id),
 CHECK(kind IN ('START','COMPLETE') OR observation_code IS NOT NULL)
);
CREATE INDEX blood_transfusion_timeline ON medicuria_operations.blood_transfusion_events(cell_id,facility_id,reservation_id,recorded_at);

CREATE TABLE medicuria_operations.blood_commands (
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_sha256 char(64) NOT NULL CHECK(request_sha256 ~ '^[a-f0-9]{64}$'),
 unit_id uuid,
 result_version bigint CHECK(result_version>=1),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,actor_id,command_id),
 FOREIGN KEY(cell_id,facility_id,unit_id) REFERENCES medicuria_operations.blood_units(cell_id,facility_id,unit_id),
 CHECK((unit_id IS NULL)=(result_version IS NULL))
);

CREATE TABLE medicuria_operations.blood_audit_events (
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 unit_id uuid NOT NULL,
 unit_version bigint NOT NULL CHECK(unit_version>=1),
 action varchar(32) NOT NULL,
 from_state varchar(16),
 to_state varchar(16) NOT NULL,
 actor_id uuid NOT NULL,
 patient_ref uuid,
 reservation_id uuid,
 command_id uuid NOT NULL,
 evidence_hash char(64) NOT NULL CHECK(evidence_hash ~ '^[a-f0-9]{64}$'),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,unit_id) REFERENCES medicuria_operations.blood_units(cell_id,facility_id,unit_id),
 UNIQUE(cell_id,facility_id,unit_id,unit_version),
 UNIQUE(cell_id,facility_id,event_id)
);
CREATE TABLE medicuria_operations.blood_outbox (
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 unit_id uuid NOT NULL,
 unit_version bigint NOT NULL,
 event_type varchar(32) NOT NULL,
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 published_at timestamptz,
 FOREIGN KEY(cell_id,facility_id,event_id) REFERENCES medicuria_operations.blood_audit_events(cell_id,facility_id,event_id)
);
CREATE INDEX blood_pending_events ON medicuria_operations.blood_outbox(created_at,event_id) WHERE published_at IS NULL;

-- ---------- database-level lifecycle and immutability guards (apply to every writer, not only the Java API) ----------
CREATE FUNCTION medicuria_operations.blood_unit_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE ok boolean;
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.state<>'RECEIVED' OR NEW.version<>1 OR NEW.storage_code IS NOT NULL OR NEW.last_actor<>NEW.intake_actor THEN
   RAISE EXCEPTION 'blood_unit_intake_state_invalid' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.state IN ('DISCARDED','ADMINISTERED') AND NEW.state IS DISTINCT FROM OLD.state THEN
  RAISE EXCEPTION 'blood_unit_terminal_state' USING ERRCODE='23514'; END IF;
 IF ROW(NEW.unit_id,NEW.cell_id,NEW.facility_id,NEW.unit_ref,NEW.product_code,NEW.group_code,NEW.origin_ref,NEW.collected_at,NEW.received_at,NEW.expires_at,NEW.intake_actor)
    IS DISTINCT FROM
    ROW(OLD.unit_id,OLD.cell_id,OLD.facility_id,OLD.unit_ref,OLD.product_code,OLD.group_code,OLD.origin_ref,OLD.collected_at,OLD.received_at,OLD.expires_at,OLD.intake_actor) THEN
  RAISE EXCEPTION 'blood_unit_identity_immutable' USING ERRCODE='23514'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'blood_unit_version_invalid' USING ERRCODE='23514'; END IF;
 ok := (OLD.state=NEW.state)
  OR (OLD.state='RECEIVED' AND NEW.state IN ('AVAILABLE','QUARANTINED','DISCARDED'))
  OR (OLD.state='QUARANTINED' AND NEW.state='DISCARDED')
  OR (OLD.state='AVAILABLE' AND NEW.state IN ('RESERVED','QUARANTINED','DISCARDED'))
  OR (OLD.state='RESERVED' AND NEW.state IN ('AVAILABLE','ISSUED'))
  OR (OLD.state='ISSUED' AND NEW.state IN ('ADMINISTERED','RETURNED'))
  OR (OLD.state='RETURNED' AND NEW.state IN ('AVAILABLE','DISCARDED'));
 IF NOT ok THEN RAISE EXCEPTION 'blood_unit_illegal_transition' USING ERRCODE='23514'; END IF;
 IF NEW.state IN ('RESERVED','ISSUED','ADMINISTERED') AND OLD.state<>NEW.state AND NEW.expires_at<=clock_timestamp() THEN
  RAISE EXCEPTION 'blood_unit_expired' USING ERRCODE='23514'; END IF;
 IF NEW.state='AVAILABLE' AND OLD.state NOT IN ('AVAILABLE','RESERVED') AND NEW.expires_at<=clock_timestamp() THEN
  RAISE EXCEPTION 'blood_unit_expired' USING ERRCODE='23514'; END IF;
 IF NEW.state='AVAILABLE' AND OLD.state='RECEIVED' AND (NEW.last_actor=NEW.intake_actor
    OR EXISTS(SELECT 1 FROM medicuria_operations.blood_screening_results r WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.unit_id=NEW.unit_id AND r.recorded_by=NEW.last_actor)) THEN
  RAISE EXCEPTION 'blood_screening_reviewer_not_independent' USING ERRCODE='23514'; END IF;
 NEW.updated_at := clock_timestamp();
 RETURN NEW;
END $g$;
CREATE TRIGGER blood_unit_guard BEFORE INSERT OR UPDATE ON medicuria_operations.blood_units
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_unit_guard();

-- A unit may be marked ISSUED only against an ACTIVE reservation; ADMINISTERED only with two independent PASS bedside checks.
CREATE FUNCTION medicuria_operations.blood_unit_safety_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF NEW.state=OLD.state THEN RETURN NEW; END IF;
 IF NEW.state='ISSUED' AND NOT EXISTS(SELECT 1 FROM medicuria_operations.blood_reservations r
    WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.unit_id=NEW.unit_id AND r.status='ISSUED') THEN
  RAISE EXCEPTION 'blood_issue_without_reservation' USING ERRCODE='23514'; END IF;
 IF NEW.state='ADMINISTERED' AND (SELECT count(DISTINCT c.actor_id) FROM medicuria_operations.blood_bedside_checks c
    JOIN medicuria_operations.blood_reservations r ON r.cell_id=c.cell_id AND r.facility_id=c.facility_id AND r.reservation_id=c.reservation_id
    WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.unit_id=NEW.unit_id AND r.status='ADMINISTERED' AND c.outcome='PASS')<2 THEN
  RAISE EXCEPTION 'blood_administration_requires_two_checks' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $g$;
CREATE CONSTRAINT TRIGGER blood_unit_safety_guard AFTER UPDATE ON medicuria_operations.blood_units
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_unit_safety_guard();

CREATE FUNCTION medicuria_operations.blood_append_only() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN RAISE EXCEPTION 'blood_append_only_record' USING ERRCODE='23514'; END $g$;
CREATE TRIGGER blood_results_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.blood_screening_results
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_append_only();
CREATE TRIGGER blood_checks_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.blood_bedside_checks
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_append_only();
CREATE TRIGGER blood_tx_events_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.blood_transfusion_events
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_append_only();
CREATE TRIGGER blood_audit_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.blood_audit_events
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_append_only();

-- ---------- always-on isolation + least privilege ----------
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['blood_storage_locations','blood_screening_policy','blood_compat_policy','blood_units',
  'blood_screening_results','blood_patient_evidence','blood_reservations','blood_bedside_checks',
  'blood_transfusion_events','blood_commands','blood_audit_events','blood_outbox']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY blood_cell_facility ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT ON medicuria_operations.blood_storage_locations, medicuria_operations.blood_screening_policy,
 medicuria_operations.blood_compat_policy, medicuria_operations.blood_patient_evidence TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.blood_units TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.blood_screening_results TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.blood_reservations TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.blood_bedside_checks TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.blood_transfusion_events TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.blood_commands TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.blood_audit_events TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.blood_outbox TO medicuria_operations_runtime;
COMMIT;
