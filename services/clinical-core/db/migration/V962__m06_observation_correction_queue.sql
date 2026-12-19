-- MEDICURIA V962 - M06 observation corrections waiting for a second person (drawing 21, Observation correction). The correction itself stays
-- in the patient's longitudinal record (observation.capture_correction makes a new PENDING observation that replaces the prior one; the original
-- is never edited; observation.verify_correction or observation.reject by a different person decides it). This table is the facility-wide
-- worklist projection of those commands, written in the same transaction as the command (ObservationCorrectionQueue). Content never changes;
-- the only update is the single decision PENDING -> VERIFIED | REJECTED by someone other than the author. Never deleted. FORCE RLS.
CREATE TABLE observation_correction_queue (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 correction_id uuid NOT NULL,
 prior_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 command_id uuid NOT NULL,
 observation_code text NOT NULL CHECK (length(btrim(observation_code)) BETWEEN 1 AND 128),
 unit text CHECK (unit IS NULL OR length(btrim(unit)) BETWEEN 1 AND 64),
 corrected_value text NOT NULL CHECK (length(corrected_value) BETWEEN 1 AND 64),
 measured_at timestamptz,
 status text NOT NULL CHECK (status IN ('PENDING','VERIFIED','REJECTED')),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 decided_by uuid,
 decided_at timestamptz,
 decision_reason text CHECK (decision_reason IS NULL OR length(btrim(decision_reason)) BETWEEN 1 AND 512),
 PRIMARY KEY (tenant_id, facility_id, correction_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK (correction_id <> prior_id),
 CHECK ((status = 'PENDING') = (decided_by IS NULL AND decided_at IS NULL)),
 -- Second person, never a setting: the author never decides their own correction.
 CHECK (decided_by IS NULL OR decided_by <> recorded_by),
 CHECK (status <> 'REJECTED' OR decision_reason IS NOT NULL)
);
CREATE INDEX observation_correction_queue_open ON observation_correction_queue (tenant_id, facility_id, recorded_at, correction_id) WHERE status = 'PENDING';
CREATE INDEX observation_correction_queue_patient ON observation_correction_queue (tenant_id, patient_id, recorded_at);
ALTER TABLE observation_correction_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE observation_correction_queue FORCE ROW LEVEL SECURITY;
REVOKE ALL ON observation_correction_queue FROM PUBLIC;

CREATE FUNCTION observation_correction_queue_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF TG_OP <> 'UPDATE' THEN RAISE EXCEPTION 'observation corrections are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.status <> 'PENDING' THEN RAISE EXCEPTION 'a decided correction is final' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'PENDING' OR
    ROW(NEW.tenant_id,NEW.facility_id,NEW.correction_id,NEW.prior_id,NEW.patient_id,NEW.encounter_id,NEW.command_id,NEW.observation_code,NEW.unit,NEW.corrected_value,NEW.measured_at,NEW.recorded_by,NEW.recorded_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.correction_id,OLD.prior_id,OLD.patient_id,OLD.encounter_id,OLD.command_id,OLD.observation_code,OLD.unit,OLD.corrected_value,OLD.measured_at,OLD.recorded_by,OLD.recorded_at) THEN
  RAISE EXCEPTION 'observation correction content is immutable' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER observation_correction_queue_guard BEFORE UPDATE OR DELETE ON observation_correction_queue FOR EACH ROW EXECUTE FUNCTION observation_correction_queue_guard();
CREATE TRIGGER observation_correction_queue_no_truncate BEFORE TRUNCATE ON observation_correction_queue FOR EACH STATEMENT EXECUTE FUNCTION observation_correction_queue_guard();
REVOKE ALL ON FUNCTION observation_correction_queue_guard() FROM PUBLIC;
