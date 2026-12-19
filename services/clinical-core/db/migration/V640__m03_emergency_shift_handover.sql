-- MEDICURIA V640 - M03 emergency shift handover (drawing 10-emergency.html: screen "Shift handover", form "Write handover", action
-- "Accept handover"). Additive; grants and row policies are R640.
--   emergency_shift_handovers           one written handover: the outgoing person's message (1-4000 characters); never updated or deleted
--   emergency_shift_handover_patients   the patients it hands over (emergency case + patient), written with it; never updated or deleted
--   emergency_shift_handover_accepts    at most one acceptance per handover, by somebody other than the writer; never updated or deleted
-- The command audit (consultation_audit) and the outbox event are written in the same transaction by org.medicuria.triage.ShiftHandovers.

CREATE TABLE emergency_shift_handovers (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 handover_id uuid NOT NULL,
 command_id uuid NOT NULL,
 reference text NOT NULL CHECK (reference ~ '^HO-[0-9]{8}-[0-9A-F]{6}$'),
 message text NOT NULL CHECK (message = btrim(message) AND length(message) BETWEEN 1 AND 4000),
 content_digest text NOT NULL CHECK (content_digest ~ '^[0-9a-f]{64}$'),
 written_by uuid NOT NULL,
 written_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, handover_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, reference),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE INDEX emergency_shift_handovers_time_idx ON emergency_shift_handovers (tenant_id, facility_id, written_at DESC);

CREATE TABLE emergency_shift_handover_patients (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 handover_id uuid NOT NULL,
 case_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 position integer NOT NULL CHECK (position BETWEEN 1 AND 100),
 PRIMARY KEY (tenant_id, facility_id, handover_id, case_id),
 UNIQUE (tenant_id, facility_id, handover_id, position),
 FOREIGN KEY (tenant_id, facility_id, handover_id) REFERENCES emergency_shift_handovers(tenant_id, facility_id, handover_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id)
);
CREATE INDEX emergency_shift_handover_patients_patient_idx ON emergency_shift_handover_patients (tenant_id, patient_id);

CREATE TABLE emergency_shift_handover_accepts (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 handover_id uuid NOT NULL,
 command_id uuid NOT NULL,
 written_by uuid NOT NULL,
 accepted_by uuid NOT NULL,
 accepted_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, handover_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, handover_id) REFERENCES emergency_shift_handovers(tenant_id, facility_id, handover_id),
 -- Not a setting (AGENTS.md section 5): nobody accepts their own handover.
 CHECK (accepted_by <> written_by)
);

ALTER TABLE emergency_shift_handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_shift_handovers FORCE ROW LEVEL SECURITY;
ALTER TABLE emergency_shift_handover_patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_shift_handover_patients FORCE ROW LEVEL SECURITY;
ALTER TABLE emergency_shift_handover_accepts ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_shift_handover_accepts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON emergency_shift_handovers, emergency_shift_handover_patients, emergency_shift_handover_accepts FROM PUBLIC;

-- Append-only whatever the application does; an acceptance names the real writer and is not earlier than the handover.
CREATE FUNCTION emergency_shift_handover_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE w record;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'shift handovers are append-only' USING ERRCODE = '23514'; END IF;
 IF TG_TABLE_NAME = 'emergency_shift_handover_accepts' THEN
  SELECT h.written_by, h.written_at INTO w FROM emergency_shift_handovers h
   WHERE h.tenant_id = NEW.tenant_id AND h.facility_id = NEW.facility_id AND h.handover_id = NEW.handover_id;
  IF w.written_by IS NULL OR w.written_by <> NEW.written_by THEN RAISE EXCEPTION 'acceptance must name the writer' USING ERRCODE = '23514'; END IF;
  IF NEW.accepted_at < w.written_at THEN RAISE EXCEPTION 'acceptance before the handover' USING ERRCODE = '23514'; END IF;
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER emergency_shift_handovers_guard BEFORE INSERT OR UPDATE OR DELETE ON emergency_shift_handovers
 FOR EACH ROW EXECUTE FUNCTION emergency_shift_handover_guard();
CREATE TRIGGER emergency_shift_handover_patients_guard BEFORE INSERT OR UPDATE OR DELETE ON emergency_shift_handover_patients
 FOR EACH ROW EXECUTE FUNCTION emergency_shift_handover_guard();
CREATE TRIGGER emergency_shift_handover_accepts_guard BEFORE INSERT OR UPDATE OR DELETE ON emergency_shift_handover_accepts
 FOR EACH ROW EXECUTE FUNCTION emergency_shift_handover_guard();
REVOKE ALL ON FUNCTION emergency_shift_handover_guard() FROM PUBLIC;

-- The new tables are covered by the M39 cell write fence (V145).
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
