-- MEDICURIA V612 - M10 per-patient stability on a handover, per shift (drawings tile "Unstable patients").
-- GATED BUILD (Issue #71). Additive, authority-free (R612 holds grants/policies).
-- The sender or the receiver of a handover records how stable the patient is for that shift (STABLE, WATCH, UNSTABLE: the same values
-- as nursing_handovers.stability from V515). Append-only: a new judgement is a new row; the latest row for the handover is current.
-- The patient is copied from the handover by the database (the guard refuses any other patient).
CREATE TABLE nursing_handover_stability_marks (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 mark_id uuid NOT NULL,
 command_id uuid NOT NULL,
 handover_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 shift_label text CHECK (shift_label IS NULL OR (shift_label = btrim(shift_label) AND length(shift_label) BETWEEN 1 AND 40 AND shift_label !~ '[[:cntrl:]]')),
 stability text NOT NULL CHECK (stability IN ('STABLE','WATCH','UNSTABLE')),
 note text CHECK (note IS NULL OR (note = btrim(note) AND length(note) BETWEEN 1 AND 500 AND note !~ '[[:cntrl:]]')),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 PRIMARY KEY (tenant_id, facility_id, mark_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, handover_id) REFERENCES nursing_handovers(tenant_id, facility_id, handover_id)
);
CREATE INDEX nursing_handover_stability_marks_ho_idx ON nursing_handover_stability_marks(tenant_id, facility_id, handover_id, recorded_at DESC);
CREATE INDEX nursing_handover_stability_marks_patient_idx ON nursing_handover_stability_marks(tenant_id, facility_id, patient_id, recorded_at DESC);
ALTER TABLE nursing_handover_stability_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_handover_stability_marks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_handover_stability_marks FROM PUBLIC;

CREATE FUNCTION nursing_handover_stability_marks_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE ho record;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'stability marks are only ever added to' USING ERRCODE = '23514'; END IF;
 SELECT sender_id, receiver_id, patient_id INTO ho FROM nursing_handovers
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND handover_id = NEW.handover_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'handover not found' USING ERRCODE = '23503'; END IF;
 IF NEW.patient_id <> ho.patient_id THEN RAISE EXCEPTION 'the mark must name the handover patient' USING ERRCODE = '23514'; END IF;
 IF NEW.recorded_by <> ho.sender_id AND NEW.recorded_by <> ho.receiver_id THEN
  RAISE EXCEPTION 'only the sender or the receiver of the handover records stability' USING ERRCODE = '42501';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER nursing_handover_stability_marks_guard BEFORE INSERT OR UPDATE OR DELETE ON nursing_handover_stability_marks FOR EACH ROW EXECUTE FUNCTION nursing_handover_stability_marks_guard();
REVOKE ALL ON FUNCTION nursing_handover_stability_marks_guard() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
