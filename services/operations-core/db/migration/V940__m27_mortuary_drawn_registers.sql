-- MEDICURIA V940: mortuary registers as drawn (M27, drawing 16: Mortuary register, Mortuary intake, Storage and custody transfer,
-- Release review, Handover record). The existing evidence-based mortuary cases (V005-V211) stay untouched; these registers record what the
-- drawn forms carry. Records are never deleted; what was written never changes; status moves forward only, one version at a time.
-- Second person (database-enforced, never a setting): a custody move is confirmed by someone other than who recorded it; a release is
-- authorised (or refused) by someone other than who asked for it and who checked the documents. A handover is signed only against an
-- authorised release, once. Every change writes an append-only event and an outbox row (opaque ids only) in the same transaction. FORCE RLS.
BEGIN;

CREATE TABLE medicuria_operations.mortuary_register_records(
 record_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 kind varchar(8) NOT NULL CHECK(kind IN('INTAKE','MOVE','RELEASE','HANDOVER')),
 record_ref varchar(12) NOT NULL CHECK(record_ref ~ '^(MIN|CUS|REL|HND)-[0-9A-F]{8}$'),
 -- The drawn form's values (names, places, documents, belongings, time). Bounded; never read by rules.
 fields jsonb NOT NULL CHECK(jsonb_typeof(fields)='object' AND octet_length(fields::text)<=16384),
 status varchar(10) NOT NULL CHECK(status IN('NEW','PENDING','PROGRESS','OK','DONE','REJECTED')),
 identification varchar(12) CHECK(identification IS NULL OR identification IN('IDENTIFIED','UNIDENTIFIED')),
 police_notified_at timestamptz, police_notified_by uuid,
 release_record_id uuid,
 death_confirmation_ref uuid,
 daily_storage_fee bigint CHECK(daily_storage_fee IS NULL OR daily_storage_fee>=0),
 created_by uuid NOT NULL, command_id uuid NOT NULL,
 checked_by uuid, decided_by uuid, decision_reason varchar(500),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,record_id),
 UNIQUE(cell_id,facility_id,record_ref),
 UNIQUE(cell_id,facility_id,created_by,command_id),
 FOREIGN KEY(cell_id,facility_id,release_record_id) REFERENCES medicuria_operations.mortuary_register_records(cell_id,facility_id,record_id),
 CHECK((kind='INTAKE' AND status IN('NEW','DONE','REJECTED'))
    OR (kind='MOVE' AND status IN('PENDING','DONE'))
    OR (kind='RELEASE' AND status IN('PENDING','PROGRESS','OK','REJECTED'))
    OR (kind='HANDOVER' AND status IN('NEW','DONE'))),
 CHECK(kind<>'INTAKE' OR identification IS NOT NULL),
 CHECK(kind='HANDOVER' OR release_record_id IS NULL),
 CHECK(kind<>'HANDOVER' OR release_record_id IS NOT NULL),
 -- Second person, not a setting.
 CHECK(kind<>'MOVE' OR status<>'DONE' OR (decided_by IS NOT NULL AND decided_by<>created_by)),
 CHECK(kind<>'RELEASE' OR status NOT IN('PROGRESS','OK') OR checked_by IS NOT NULL),
 CHECK(kind<>'RELEASE' OR status<>'OK' OR (decided_by IS NOT NULL AND decided_by<>created_by AND decided_by<>checked_by)),
 CHECK(kind<>'RELEASE' OR status<>'REJECTED' OR (decided_by IS NOT NULL AND decided_by<>created_by AND length(btrim(COALESCE(decision_reason,'')))>=3)),
 CHECK(kind<>'INTAKE' OR status<>'REJECTED' OR length(btrim(COALESCE(decision_reason,'')))>=3)
);
CREATE INDEX mortuary_register_recent ON medicuria_operations.mortuary_register_records(cell_id,facility_id,kind,created_at DESC,record_id DESC);
-- One handover per authorised release.
CREATE UNIQUE INDEX mortuary_register_one_handover ON medicuria_operations.mortuary_register_records(cell_id,facility_id,release_record_id)
 WHERE kind='HANDOVER';

CREATE TABLE medicuria_operations.mortuary_register_events(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 record_id uuid NOT NULL,
 record_version bigint NOT NULL,
 action varchar(20) NOT NULL CHECK(action ~ '^[A-Z_]{3,20}$'),
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,record_id) REFERENCES medicuria_operations.mortuary_register_records(cell_id,facility_id,record_id),
 UNIQUE(cell_id,facility_id,record_id,record_version),
 UNIQUE(cell_id,facility_id,record_id,actor_id,command_id),
 UNIQUE(cell_id,facility_id,event_id)
);
CREATE TABLE medicuria_operations.mortuary_register_outbox(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 event_type varchar(48) NOT NULL,
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 published_at timestamptz,
 FOREIGN KEY(cell_id,facility_id,event_id) REFERENCES medicuria_operations.mortuary_register_events(cell_id,facility_id,event_id)
);
CREATE INDEX mortuary_register_pending ON medicuria_operations.mortuary_register_outbox(created_at,event_id) WHERE published_at IS NULL;

CREATE FUNCTION medicuria_operations.mortuary_register_append_only() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN RAISE EXCEPTION 'mortuary_register_append_only' USING ERRCODE='23514'; END $g$;

CREATE FUNCTION medicuria_operations.mortuary_register_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE rel_status text;
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.kind='HANDOVER' THEN
   SELECT status INTO rel_status FROM medicuria_operations.mortuary_register_records
    WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND record_id=NEW.release_record_id AND kind='RELEASE';
   IF rel_status IS DISTINCT FROM 'OK' THEN RAISE EXCEPTION 'mortuary_release_not_authorised' USING ERRCODE='23514'; END IF;
  END IF;
  IF NEW.version<>1 THEN RAISE EXCEPTION 'mortuary_register_version_invalid' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW.record_id,NEW.cell_id,NEW.facility_id,NEW.kind,NEW.record_ref,NEW.fields,NEW.release_record_id,NEW.death_confirmation_ref,
        NEW.created_by,NEW.command_id,NEW.created_at) IS DISTINCT FROM
    ROW(OLD.record_id,OLD.cell_id,OLD.facility_id,OLD.kind,OLD.record_ref,OLD.fields,OLD.release_record_id,OLD.death_confirmation_ref,
        OLD.created_by,OLD.command_id,OLD.created_at) THEN
  RAISE EXCEPTION 'mortuary_register_immutable' USING ERRCODE='23514'; END IF;
 -- Once written, a decision, a check, a fee or a police notice is never rewritten.
 IF (OLD.checked_by IS NOT NULL AND NEW.checked_by IS DISTINCT FROM OLD.checked_by)
  OR (OLD.decided_by IS NOT NULL AND NEW.decided_by IS DISTINCT FROM OLD.decided_by)
  OR (OLD.decision_reason IS NOT NULL AND NEW.decision_reason IS DISTINCT FROM OLD.decision_reason)
  OR (OLD.daily_storage_fee IS NOT NULL AND NEW.daily_storage_fee IS DISTINCT FROM OLD.daily_storage_fee)
  OR (OLD.police_notified_at IS NOT NULL AND NEW.police_notified_at IS DISTINCT FROM OLD.police_notified_at)
  OR (OLD.identification='IDENTIFIED' AND NEW.identification<>'IDENTIFIED') THEN
  RAISE EXCEPTION 'mortuary_register_immutable' USING ERRCODE='23514'; END IF;
 IF NEW.status<>OLD.status AND NOT (
     (OLD.kind='INTAKE' AND OLD.status='NEW' AND NEW.status IN('DONE','REJECTED'))
  OR (OLD.kind='MOVE' AND OLD.status='PENDING' AND NEW.status='DONE')
  OR (OLD.kind='RELEASE' AND OLD.status='PENDING' AND NEW.status IN('PROGRESS','REJECTED'))
  OR (OLD.kind='RELEASE' AND OLD.status='PROGRESS' AND NEW.status IN('OK','REJECTED'))
  OR (OLD.kind='HANDOVER' AND OLD.status='NEW' AND NEW.status='DONE')) THEN
  RAISE EXCEPTION 'mortuary_register_transition_invalid' USING ERRCODE='23514'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'mortuary_register_version_invalid' USING ERRCODE='23514'; END IF;
 NEW.updated_at := clock_timestamp();
 RETURN NEW;
END $g$;
CREATE TRIGGER mortuary_register_guard BEFORE INSERT OR UPDATE ON medicuria_operations.mortuary_register_records
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.mortuary_register_guard();
CREATE TRIGGER mortuary_register_no_delete BEFORE DELETE ON medicuria_operations.mortuary_register_records
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.mortuary_register_append_only();
CREATE TRIGGER mortuary_register_events_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.mortuary_register_events
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.mortuary_register_append_only();
CREATE TRIGGER mortuary_register_no_truncate BEFORE TRUNCATE ON medicuria_operations.mortuary_register_records
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.mortuary_register_append_only();
CREATE TRIGGER mortuary_register_events_no_truncate BEFORE TRUNCATE ON medicuria_operations.mortuary_register_events
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.mortuary_register_append_only();

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['mortuary_register_records','mortuary_register_events','mortuary_register_outbox']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format(
   'CREATE POLICY operations_scoped_access ON medicuria_operations.%I ' ||
   'FOR ALL TO medicuria_operations_runtime ' ||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) ' ||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.mortuary_register_records TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.mortuary_register_events TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.mortuary_register_outbox TO medicuria_operations_runtime;
REVOKE ALL ON FUNCTION medicuria_operations.mortuary_register_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_operations.mortuary_register_append_only() FROM PUBLIC;

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
