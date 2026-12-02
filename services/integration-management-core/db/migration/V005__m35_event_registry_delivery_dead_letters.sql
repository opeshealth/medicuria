-- M35 V005: closed event-type registry (inbound admission fails closed for unregistered types),
-- append-only delivery attempts through fail-closed outbound adapters, and dead letters.
-- No network delivery is performed by this schema; an attempt is only evidence of an adapter result.
BEGIN;
CREATE TABLE medicuria_integration.event_types(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 event_type varchar(64) NOT NULL CHECK(event_type ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 direction varchar(8) NOT NULL CHECK(direction IN('INBOUND','OUTBOUND')),
 mapping_version_id uuid,
 adapter_code varchar(64) CHECK(adapter_code IS NULL OR adapter_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 status varchar(10) NOT NULL DEFAULT 'DRAFT' CHECK(status IN('DRAFT','ACTIVE','RETIRED')),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_by uuid NOT NULL,activated_by uuid,retired_by uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),UNIQUE(cell_id,facility_id,event_type,direction),
 FOREIGN KEY(cell_id,facility_id,mapping_version_id) REFERENCES medicuria_integration.mapping_versions(cell_id,facility_id,id),
 CHECK(activated_by IS NULL OR activated_by<>created_by)
);
CREATE TABLE medicuria_integration.delivery_attempts(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 replay_id uuid NOT NULL,message_id uuid NOT NULL,
 attempt_no int NOT NULL CHECK(attempt_no BETWEEN 1 AND 3),
 adapter_code varchar(64) NOT NULL,
 outcome varchar(20) NOT NULL CHECK(outcome IN('DELIVERED','TRANSIENT_FAILURE','PERMANENT_FAILURE','NOT_CONFIGURED')),
 ack_ref varchar(128),error_code varchar(64),dispatched_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),UNIQUE(cell_id,facility_id,replay_id,attempt_no),
 FOREIGN KEY(cell_id,facility_id,replay_id) REFERENCES medicuria_integration.replay_requests(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,message_id) REFERENCES medicuria_integration.messages(cell_id,facility_id,id),
 CHECK((outcome='DELIVERED')=(ack_ref IS NOT NULL)),
 CHECK((outcome='DELIVERED')=(error_code IS NULL))
);
CREATE UNIQUE INDEX m35_one_delivery_per_replay ON medicuria_integration.delivery_attempts(cell_id,facility_id,replay_id)
 WHERE outcome='DELIVERED';
CREATE TABLE medicuria_integration.dead_letters(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 replay_id uuid NOT NULL,message_id uuid NOT NULL,
 reason_code varchar(64) NOT NULL,attempt_count int NOT NULL CHECK(attempt_count BETWEEN 1 AND 3),
 status varchar(10) NOT NULL DEFAULT 'OPEN' CHECK(status IN('OPEN','RESOLVED')),
 resolution varchar(24) CHECK(resolution IN('DISCARDED','REPLAY_RECOMMENDED')),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_by uuid NOT NULL,resolved_by uuid,resolved_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),UNIQUE(cell_id,facility_id,replay_id),
 FOREIGN KEY(cell_id,facility_id,replay_id) REFERENCES medicuria_integration.replay_requests(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,message_id) REFERENCES medicuria_integration.messages(cell_id,facility_id,id),
 CHECK((status='RESOLVED')=(resolution IS NOT NULL AND resolved_by IS NOT NULL AND resolved_at IS NOT NULL)),
 CHECK(resolved_by IS NULL OR resolved_by<>created_by)
);
CREATE FUNCTION medicuria_integration.registry_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE m record;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm35_record_delete_denied' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'DRAFT' OR NEW.version<>1 THEN
   RAISE EXCEPTION 'm35_forged_initial_state' USING ERRCODE='23514';END IF;
  RETURN NEW;
 END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm35_version_mismatch' USING ERRCODE='23514';END IF;
 IF NOT((OLD.status='DRAFT' AND NEW.status='ACTIVE') OR (OLD.status='ACTIVE' AND NEW.status='RETIRED'))
  OR (to_jsonb(NEW)-ARRAY['status','version','activated_by','retired_by'])
     IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version','activated_by','retired_by'])
 THEN RAISE EXCEPTION 'm35_mutation_denied' USING ERRCODE='23514';END IF;
 IF NEW.status='ACTIVE' AND NEW.mapping_version_id IS NOT NULL THEN
  SELECT status INTO m FROM medicuria_integration.mapping_versions
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND id=NEW.mapping_version_id;
  IF NOT FOUND OR m.status<>'APPROVED' THEN
   RAISE EXCEPTION 'm35_mapping_not_approved' USING ERRCODE='23514';END IF;
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m35_event_types_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_integration.event_types
 FOR EACH ROW EXECUTE FUNCTION medicuria_integration.registry_guard();
CREATE FUNCTION medicuria_integration.attempt_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE r record; expected int;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm35_immutable_audit' USING ERRCODE='23514';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.replay_id::text,35));
 SELECT status,message_id INTO r FROM medicuria_integration.replay_requests
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND id=NEW.replay_id;
 IF NOT FOUND OR r.status<>'APPROVED_PENDING_DELIVERY' OR r.message_id<>NEW.message_id THEN
  RAISE EXCEPTION 'm35_delivery_not_approved' USING ERRCODE='23514';END IF;
 IF EXISTS(SELECT 1 FROM medicuria_integration.delivery_attempts WHERE cell_id=NEW.cell_id
   AND facility_id=NEW.facility_id AND replay_id=NEW.replay_id AND outcome='DELIVERED')
  OR EXISTS(SELECT 1 FROM medicuria_integration.dead_letters WHERE cell_id=NEW.cell_id
   AND facility_id=NEW.facility_id AND replay_id=NEW.replay_id) THEN
  RAISE EXCEPTION 'm35_delivery_closed' USING ERRCODE='23514';END IF;
 SELECT COALESCE(max(attempt_no),0)+1 INTO expected FROM medicuria_integration.delivery_attempts
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND replay_id=NEW.replay_id;
 IF NEW.attempt_no<>expected THEN
  RAISE EXCEPTION 'm35_attempt_sequence' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m35_attempt_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_integration.delivery_attempts
 FOR EACH ROW EXECUTE FUNCTION medicuria_integration.attempt_guard();
CREATE FUNCTION medicuria_integration.dead_letter_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm35_record_delete_denied' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'OPEN' OR NEW.version<>1 THEN
   RAISE EXCEPTION 'm35_forged_initial_state' USING ERRCODE='23514';END IF;
  IF (SELECT count(*) FROM medicuria_integration.delivery_attempts WHERE cell_id=NEW.cell_id
    AND facility_id=NEW.facility_id AND replay_id=NEW.replay_id AND outcome<>'DELIVERED')<>NEW.attempt_count
   OR EXISTS(SELECT 1 FROM medicuria_integration.delivery_attempts WHERE cell_id=NEW.cell_id
    AND facility_id=NEW.facility_id AND replay_id=NEW.replay_id AND outcome='DELIVERED')
  THEN RAISE EXCEPTION 'm35_dead_letter_unsupported' USING ERRCODE='23514';END IF;
  RETURN NEW;
 END IF;
 IF NEW.version<>OLD.version+1 OR OLD.status<>'OPEN' OR NEW.status<>'RESOLVED'
  OR (to_jsonb(NEW)-ARRAY['status','version','resolution','resolved_by','resolved_at'])
     IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version','resolution','resolved_by','resolved_at'])
 THEN RAISE EXCEPTION 'm35_mutation_denied' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m35_dead_letters_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_integration.dead_letters
 FOR EACH ROW EXECUTE FUNCTION medicuria_integration.dead_letter_guard();
-- Inbound admission is closed: the event type must be an ACTIVE INBOUND registry entry.
CREATE OR REPLACE FUNCTION medicuria_integration.message_admission() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE p record;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.source_proof_id::text,35));
 SELECT proof.proof_id,proof.external_actor INTO p FROM medicuria_integration.partner_proofs proof
 JOIN medicuria_integration.partners partner
  ON partner.cell_id=proof.cell_id AND partner.facility_id=proof.facility_id
   AND partner.partner_code=proof.partner_code
 WHERE proof.cell_id=NEW.cell_id AND proof.facility_id=NEW.facility_id
  AND proof.proof_id=NEW.source_proof_id AND proof.proof_type='SOURCE_MESSAGE'
  AND proof.source_event_id=NEW.external_event_id
  AND proof.source_payload_sha256=NEW.payload_sha256
  AND proof.source_event_type=NEW.event_type
  AND proof.external_actor<>NEW.received_by
  AND proof.revoked_at IS NULL AND proof.valid_from<=clock_timestamp()
  AND proof.valid_until>clock_timestamp()
  AND partner.id=NEW.partner_id AND partner.status='ENABLED';
 IF NOT FOUND THEN
  RAISE EXCEPTION 'm35_message_issuer_proof_missing' USING ERRCODE='23514';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_integration.event_types e WHERE e.cell_id=NEW.cell_id
   AND e.facility_id=NEW.facility_id AND e.event_type=NEW.event_type
   AND e.direction='INBOUND' AND e.status='ACTIVE') THEN
  RAISE EXCEPTION 'm35_event_type_not_registered' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
DO $policy$ DECLARE tbl text;BEGIN
 FOREACH tbl IN ARRAY ARRAY['event_types','delivery_attempts','dead_letters'] LOOP
  EXECUTE format('ALTER TABLE medicuria_integration.%I ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('ALTER TABLE medicuria_integration.%I FORCE ROW LEVEL SECURITY',tbl);
  EXECUTE format('CREATE POLICY hospital_scope ON medicuria_integration.%I USING
   (cell_id::text=current_setting(''medicuria.cell'',true)
    AND facility_id::text=current_setting(''medicuria.facility'',true))
   WITH CHECK(cell_id::text=current_setting(''medicuria.cell'',true)
    AND facility_id::text=current_setting(''medicuria.facility'',true))',tbl);
 END LOOP;
END $policy$;
GRANT SELECT ON medicuria_integration.event_types,medicuria_integration.delivery_attempts,
 medicuria_integration.dead_letters TO medicuria_integration_runtime;
GRANT INSERT,UPDATE ON medicuria_integration.event_types,medicuria_integration.dead_letters TO medicuria_integration_runtime;
GRANT INSERT ON medicuria_integration.delivery_attempts TO medicuria_integration_runtime;
REVOKE ALL ON FUNCTION medicuria_integration.registry_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_integration.attempt_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_integration.dead_letter_guard() FROM PUBLIC;
COMMIT;
