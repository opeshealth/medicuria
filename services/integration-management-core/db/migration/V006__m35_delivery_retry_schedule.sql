-- M35 V006: bounded retry/backoff schedule for outbound delivery attempts.
-- One schedule per approved replay. A worker claims a due row under a lease whose fencing counter
-- increases on every claim; only the holder of the current fence may record an attempt result.
-- The schedule never raises the cap of 3 attempts enforced by V005 and cannot outlive its deadline.
BEGIN;
CREATE TABLE medicuria_integration.delivery_schedules(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 replay_id uuid NOT NULL,message_id uuid NOT NULL,
 status varchar(14) NOT NULL DEFAULT 'PENDING'
  CHECK(status IN('PENDING','COMPLETED','DEAD_LETTERED','EXPIRED')),
 next_attempt_at timestamptz NOT NULL,deadline_at timestamptz NOT NULL,
 fence bigint NOT NULL DEFAULT 0 CHECK(fence>=0),
 lease_owner uuid,lease_expires_at timestamptz,
 attempts_made int NOT NULL DEFAULT 0 CHECK(attempts_made BETWEEN 0 AND 3),
 last_error_code varchar(64),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),UNIQUE(cell_id,facility_id,replay_id),
 FOREIGN KEY(cell_id,facility_id,replay_id) REFERENCES medicuria_integration.replay_requests(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,message_id) REFERENCES medicuria_integration.messages(cell_id,facility_id,id),
 CHECK(deadline_at>created_at AND deadline_at<=created_at+interval '24 hours'),
 CHECK((lease_owner IS NULL)=(lease_expires_at IS NULL))
);
CREATE INDEX m35_schedule_due ON medicuria_integration.delivery_schedules(cell_id,facility_id,next_attempt_at)
 WHERE status='PENDING';
CREATE FUNCTION medicuria_integration.schedule_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE r record;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm35_record_delete_denied' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'PENDING' OR NEW.version<>1 OR NEW.fence<>0 OR NEW.attempts_made<>0
   OR NEW.lease_owner IS NOT NULL THEN
   RAISE EXCEPTION 'm35_forged_initial_state' USING ERRCODE='23514';END IF;
  SELECT status,message_id INTO r FROM medicuria_integration.replay_requests
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND id=NEW.replay_id;
  IF NOT FOUND OR r.status<>'APPROVED_PENDING_DELIVERY' OR r.message_id<>NEW.message_id THEN
   RAISE EXCEPTION 'm35_delivery_not_approved' USING ERRCODE='23514';END IF;
  IF EXISTS(SELECT 1 FROM medicuria_integration.delivery_attempts WHERE cell_id=NEW.cell_id
    AND facility_id=NEW.facility_id AND replay_id=NEW.replay_id)
   OR EXISTS(SELECT 1 FROM medicuria_integration.dead_letters WHERE cell_id=NEW.cell_id
    AND facility_id=NEW.facility_id AND replay_id=NEW.replay_id) THEN
   RAISE EXCEPTION 'm35_delivery_closed' USING ERRCODE='23514';END IF;
  RETURN NEW;
 END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm35_version_mismatch' USING ERRCODE='23514';END IF;
 IF OLD.status<>'PENDING'
  OR (to_jsonb(NEW)-ARRAY['status','version','next_attempt_at','fence','lease_owner','lease_expires_at',
      'attempts_made','last_error_code','updated_at'])
     IS DISTINCT FROM
     (to_jsonb(OLD)-ARRAY['status','version','next_attempt_at','fence','lease_owner','lease_expires_at',
      'attempts_made','last_error_code','updated_at'])
  OR NEW.fence<OLD.fence OR NEW.fence>OLD.fence+1
  OR NEW.attempts_made<OLD.attempts_made OR NEW.attempts_made>OLD.attempts_made+1
  OR (NEW.fence=OLD.fence+1 AND (NEW.attempts_made<>OLD.attempts_made OR NEW.status<>'PENDING'
      OR NEW.lease_owner IS NULL))
 THEN RAISE EXCEPTION 'm35_mutation_denied' USING ERRCODE='23514';END IF;
 IF NEW.status='COMPLETED' AND NOT EXISTS(SELECT 1 FROM medicuria_integration.delivery_attempts
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND replay_id=NEW.replay_id AND outcome='DELIVERED')
 THEN RAISE EXCEPTION 'm35_schedule_completion_unsupported' USING ERRCODE='23514';END IF;
 IF NEW.status='DEAD_LETTERED' AND NOT EXISTS(SELECT 1 FROM medicuria_integration.dead_letters
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND replay_id=NEW.replay_id)
 THEN RAISE EXCEPTION 'm35_schedule_dead_letter_missing' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m35_delivery_schedules_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_integration.delivery_schedules
 FOR EACH ROW EXECUTE FUNCTION medicuria_integration.schedule_guard();
ALTER TABLE medicuria_integration.delivery_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_integration.delivery_schedules FORCE ROW LEVEL SECURITY;
CREATE POLICY hospital_scope ON medicuria_integration.delivery_schedules USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true)
  AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT,UPDATE ON medicuria_integration.delivery_schedules TO medicuria_integration_runtime;
REVOKE ALL ON FUNCTION medicuria_integration.schedule_guard() FROM PUBLIC;
COMMIT;
