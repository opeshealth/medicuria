-- MEDICURIA V160 - M06 local critical-observation alerts (decision 22). Additive and authority-free; grants and policies live in db/runtime-authority/R160.
-- An alert is written in the SAME transaction as the measurement it concerns, with its outbox event. It is resolved only when an acknowledgement AND a documented
-- action both exist. M37 accepting the message (handoff_status) is neither. It holds identifiers only: no value, no code and no free text. Nothing is seeded.
CREATE TABLE observation_alerts (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 alert_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 observation_id uuid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('CRITICAL','INTERPRETATION_UNAVAILABLE')),
 reason_code text CHECK (reason_code IS NULL OR reason_code IN ('TERMINOLOGY_UNAVAILABLE','POLICY_UNAVAILABLE')),
 direction text CHECK (direction IS NULL OR direction IN ('LOW','HIGH')),
 policy_id uuid,
 policy_version integer CHECK (policy_version IS NULL OR policy_version >= 1),
 recipient_id uuid,
 route text NOT NULL CHECK (route IN ('RESPONSIBLE_CLINICIAN','ON_DUTY_TEAM')),
 raised_by uuid NOT NULL,
 raised_at timestamptz NOT NULL,
 handoff_event uuid,
 handoff_status text NOT NULL CHECK (handoff_status IN ('NOT_SENT','PENDING','ACCEPTED')),
 handoff_ref text CHECK (handoff_ref IS NULL OR handoff_ref ~ '^m37:[a-z0-9:\-]{1,100}$'),
 handoff_at timestamptz,
 escalated_by uuid,
 escalated_at timestamptz,
 acknowledged_by uuid,
 acknowledged_at timestamptz,
 ack_command uuid,
 action_by uuid,
 action_at timestamptz,
 action_code text CHECK (action_code IS NULL OR action_code IN ('PATIENT_ASSESSED','MEASUREMENT_REPEATED','CARE_CHANGED','SENIOR_REVIEW_REQUESTED','MEASUREMENT_ENTERED_IN_ERROR')),
 action_note_id uuid,
 action_command uuid,
 version bigint NOT NULL CHECK (version >= 1),
 PRIMARY KEY (tenant_id, facility_id, alert_id),
 UNIQUE (tenant_id, facility_id, observation_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, facility_id, policy_id) REFERENCES observation_policy_versions(tenant_id, facility_id, policy_id),
 CHECK ((kind = 'CRITICAL') = (direction IS NOT NULL AND policy_id IS NOT NULL AND policy_version IS NOT NULL)),
 CHECK (kind = 'CRITICAL' OR reason_code IS NOT NULL),
 CHECK ((kind = 'CRITICAL') = (handoff_event IS NOT NULL)),
 CHECK ((handoff_status = 'NOT_SENT') = (handoff_event IS NULL)),
 CHECK ((handoff_status = 'ACCEPTED') = (handoff_ref IS NOT NULL AND handoff_at IS NOT NULL)),
 CHECK (route = 'ON_DUTY_TEAM' OR recipient_id IS NOT NULL),
 CHECK ((escalated_by IS NULL) = (escalated_at IS NULL)),
 CHECK ((acknowledged_by IS NULL) = (acknowledged_at IS NULL) AND (acknowledged_by IS NULL) = (ack_command IS NULL)),
 CHECK ((action_by IS NULL) = (action_at IS NULL) AND (action_by IS NULL) = (action_code IS NULL) AND (action_by IS NULL) = (action_command IS NULL)),
 CHECK (action_note_id IS NULL OR action_by IS NOT NULL),
 CHECK (acknowledged_by IS NULL OR acknowledged_by <> raised_by)
);
CREATE INDEX observation_alerts_open_idx ON observation_alerts(tenant_id, facility_id, raised_at, alert_id) WHERE acknowledged_by IS NULL OR action_by IS NULL;
CREATE INDEX observation_alerts_patient_idx ON observation_alerts(tenant_id, patient_id, raised_at);
ALTER TABLE observation_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE observation_alerts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON observation_alerts FROM PUBLIC;

CREATE FUNCTION observation_alerts_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE handoff boolean; clinical boolean; who uuid := NULLIF(current_setting('app.actor_id',true),'')::uuid;
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'observation alerts are never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.version <> 1 OR NEW.acknowledged_by IS NOT NULL OR NEW.action_by IS NOT NULL OR NEW.escalated_by IS NOT NULL OR NEW.handoff_status = 'ACCEPTED' THEN
   RAISE EXCEPTION 'an alert starts open' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.alert_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.observation_id,NEW.kind,NEW.reason_code,NEW.direction,NEW.policy_id,NEW.policy_version,NEW.recipient_id,NEW.raised_by,NEW.raised_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.alert_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.observation_id,OLD.kind,OLD.reason_code,OLD.direction,OLD.policy_id,OLD.policy_version,OLD.recipient_id,OLD.raised_by,OLD.raised_at) THEN
  RAISE EXCEPTION 'alert content is immutable' USING ERRCODE = '23514';
 END IF;
 IF OLD.acknowledged_by IS NOT NULL AND ROW(NEW.acknowledged_by,NEW.acknowledged_at,NEW.ack_command) IS DISTINCT FROM ROW(OLD.acknowledged_by,OLD.acknowledged_at,OLD.ack_command) THEN
  RAISE EXCEPTION 'an acknowledgement is final' USING ERRCODE = '23514';
 END IF;
 IF OLD.action_by IS NOT NULL AND ROW(NEW.action_by,NEW.action_at,NEW.action_code,NEW.action_note_id,NEW.action_command) IS DISTINCT FROM ROW(OLD.action_by,OLD.action_at,OLD.action_code,OLD.action_note_id,OLD.action_command) THEN
  RAISE EXCEPTION 'a documented action is final' USING ERRCODE = '23514';
 END IF;
 -- the acting person is the signed-in one, whoever the statement names
 IF (NEW.acknowledged_by IS DISTINCT FROM OLD.acknowledged_by AND NEW.acknowledged_by IS DISTINCT FROM who)
  OR (NEW.action_by IS DISTINCT FROM OLD.action_by AND NEW.action_by IS DISTINCT FROM who)
  OR (NEW.escalated_at IS DISTINCT FROM OLD.escalated_at AND NEW.escalated_by IS DISTINCT FROM who) THEN
  RAISE EXCEPTION 'the acting person must be the signed-in one' USING ERRCODE = '42501';
 END IF;
 -- M37 answered for the message that is still the current one. This is the only change that keeps the version.
 handoff := OLD.handoff_status = 'PENDING' AND NEW.handoff_status = 'ACCEPTED' AND NEW.handoff_event = OLD.handoff_event AND NEW.version = OLD.version
   AND ROW(NEW.route,NEW.escalated_by,NEW.escalated_at,NEW.acknowledged_by,NEW.action_by) IS NOT DISTINCT FROM ROW(OLD.route,OLD.escalated_by,OLD.escalated_at,OLD.acknowledged_by,OLD.action_by);
 clinical := NEW.version = OLD.version + 1 AND (
   -- exactly one of: acknowledgement, documented action, a new message to the on-duty team
   (ROW(NEW.route,NEW.escalated_by,NEW.escalated_at,NEW.handoff_event,NEW.handoff_status,NEW.handoff_ref,NEW.handoff_at) IS NOT DISTINCT FROM ROW(OLD.route,OLD.escalated_by,OLD.escalated_at,OLD.handoff_event,OLD.handoff_status,OLD.handoff_ref,OLD.handoff_at)
    AND (NEW.acknowledged_by IS DISTINCT FROM OLD.acknowledged_by) <> (NEW.action_by IS DISTINCT FROM OLD.action_by))
   OR (NEW.kind = 'CRITICAL' AND NEW.route = 'ON_DUTY_TEAM' AND NEW.escalated_by IS NOT NULL AND NEW.handoff_event <> OLD.handoff_event AND NEW.handoff_status = 'PENDING'
    AND (OLD.acknowledged_by IS NULL OR OLD.action_by IS NULL)
    AND NEW.acknowledged_by IS NOT DISTINCT FROM OLD.acknowledged_by AND NEW.action_by IS NOT DISTINCT FROM OLD.action_by));
 IF NOT (handoff OR clinical) THEN RAISE EXCEPTION 'invalid alert change' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER observation_alerts_guard BEFORE INSERT OR UPDATE OR DELETE ON observation_alerts FOR EACH ROW EXECUTE FUNCTION observation_alerts_guard();

-- V145 (M39 cell write fence) may or may not be present. When it is, this later table must be covered by it.
DO $fence$
BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END
$fence$;
