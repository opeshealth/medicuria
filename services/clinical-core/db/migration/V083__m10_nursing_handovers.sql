-- MEDICURIA V083 - M10 nursing shift handover (SBAR-structured: Situation, Background, Assessment, Recommendation), GATED BUILD (Issue #71).
-- Additive, authority-free (R083 holds grants/policies). A handover is COMPLETE only after the designated receiving nurse acknowledges it:
-- SUBMITTED -> ACKNOWLEDGED | REJECTED (receiver) | WITHDRAWN (sender). Maker-checker is enforced HERE: sender <> receiver and the acknowledger
-- is the designated receiver and never the sender. The SBAR text is clinician-entered; the system generates and defaults none of it.

CREATE TABLE nursing_handovers (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 handover_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 sender_id uuid NOT NULL,
 receiver_id uuid NOT NULL,
 sender_shift_id uuid NOT NULL,
 situation text NOT NULL CHECK (length(btrim(situation)) BETWEEN 1 AND 1000),
 background text NOT NULL CHECK (length(btrim(background)) BETWEEN 1 AND 1000),
 assessment text NOT NULL CHECK (length(btrim(assessment)) BETWEEN 1 AND 1000),
 recommendation text NOT NULL CHECK (length(btrim(recommendation)) BETWEEN 1 AND 1000),
 outstanding_task_ids jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(outstanding_task_ids) = 'array' AND jsonb_array_length(outstanding_task_ids) <= 50),
 status text NOT NULL CHECK (status IN ('SUBMITTED','ACKNOWLEDGED','REJECTED','WITHDRAWN')),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 submitted_at timestamptz NOT NULL,
 decision_command_id uuid,
 decided_by uuid,
 decided_at timestamptz,
 decision_shift_id uuid,
 decision_reason_code text CHECK (decision_reason_code IS NULL OR decision_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 decision_authorization_ref text CHECK (decision_authorization_ref IS NULL OR length(btrim(decision_authorization_ref)) BETWEEN 3 AND 128),
 PRIMARY KEY (tenant_id, facility_id, handover_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, decision_command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK (sender_id <> receiver_id),
 CHECK ((status = 'SUBMITTED') = (decided_by IS NULL AND decided_at IS NULL AND decision_command_id IS NULL AND decision_authorization_ref IS NULL)),
 CHECK (status <> 'ACKNOWLEDGED' OR (decided_by = receiver_id AND decided_by <> sender_id AND decision_shift_id IS NOT NULL)),
 CHECK (status <> 'REJECTED' OR (decided_by = receiver_id AND decision_reason_code IS NOT NULL)),
 CHECK (status <> 'WITHDRAWN' OR (decided_by = sender_id AND decision_reason_code IS NOT NULL))
);
-- at most one open handover per encounter: the previous one must be acknowledged, rejected or withdrawn first
CREATE UNIQUE INDEX nursing_handover_one_open ON nursing_handovers(tenant_id, facility_id, encounter_id) WHERE status = 'SUBMITTED';
CREATE INDEX nursing_handover_receiver_idx ON nursing_handovers(tenant_id, facility_id, receiver_id, status);
CREATE INDEX nursing_handover_patient_idx ON nursing_handovers(tenant_id, facility_id, patient_id, submitted_at);
ALTER TABLE nursing_handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_handovers FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_handovers FROM PUBLIC;

CREATE FUNCTION nursing_handovers_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'handovers are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.status <> 'SUBMITTED' THEN RAISE EXCEPTION 'a decided handover is final' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'SUBMITTED' OR
    ROW(NEW.tenant_id,NEW.facility_id,NEW.handover_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.sender_id,NEW.receiver_id,NEW.sender_shift_id,NEW.situation,NEW.background,NEW.assessment,NEW.recommendation,NEW.outstanding_task_ids,NEW.authorization_ref,NEW.submitted_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.handover_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.sender_id,OLD.receiver_id,OLD.sender_shift_id,OLD.situation,OLD.background,OLD.assessment,OLD.recommendation,OLD.outstanding_task_ids,OLD.authorization_ref,OLD.submitted_at) THEN
  RAISE EXCEPTION 'handover content is immutable; only the single decision may be recorded' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER nursing_handovers_guard BEFORE UPDATE OR DELETE ON nursing_handovers FOR EACH ROW EXECUTE FUNCTION nursing_handovers_guard();
