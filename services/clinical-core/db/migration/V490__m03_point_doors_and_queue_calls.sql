-- MEDICURIA V490 - M03 calling (owner request 2026-12-09). The door a patient is called to comes from the consultation point the administrator
-- configured, and every call (triage call for vital signs, doctor's call into consultation, call again, no answer) is recorded with who called,
-- when, the patient's queue number and the door. Additive and authority-free; the grants and policies are in R490.
-- The queue number itself is issued by the arrival record (V484 consultation_arrivals, one number per facility per day); this table copies the
-- number the patient held at the moment of the call. A call made before any number was issued keeps queue_number empty: nothing is invented.
-- Privacy: a queue number and a door are the only things a waiting-room display or a patient message may show. Nothing here holds a name, a
-- contact address or clinical content.
-- Rollback: DROP TABLE consultation_queue_calls; DROP FUNCTION consultation_queue_calls_guard(); ALTER TABLE consultation_points DROP COLUMN door_label;

-- The room or door of a consultation point, typed by the administrator ("3B", "Room 4"). Empty until set: no door is assumed.
ALTER TABLE consultation_points ADD COLUMN door_label text
 CHECK (door_label IS NULL OR (length(btrim(door_label)) BETWEEN 1 AND 24 AND door_label = btrim(door_label) AND door_label !~ '[[:cntrl:]<>]'));

-- Append-only. stage TRIAGE: subject_id is the triage case; CONSULTATION: the consultation queue entry (V421).
-- door_label is the door as configured at the moment of the call, so a later change of the point does not rewrite what the patient was told.
CREATE TABLE consultation_queue_calls (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 call_id uuid NOT NULL,
 command_id uuid NOT NULL,
 stage text NOT NULL CHECK (stage IN ('TRIAGE','CONSULTATION')),
 subject_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 point_id uuid,
 queue_number integer CHECK (queue_number IS NULL OR queue_number BETWEEN 1 AND 99999),
 door_label text CHECK (door_label IS NULL OR (length(btrim(door_label)) BETWEEN 1 AND 24 AND door_label !~ '[[:cntrl:]<>]')),
 outcome text NOT NULL CHECK (outcome IN ('CALLED','RECALLED','NO_ANSWER')),
 called_by uuid NOT NULL,
 called_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, call_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, point_id) REFERENCES consultation_points(tenant_id, facility_id, point_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id)
);
CREATE INDEX consultation_queue_calls_point ON consultation_queue_calls (tenant_id, facility_id, point_id, called_at DESC);
CREATE INDEX consultation_queue_calls_patient ON consultation_queue_calls (tenant_id, facility_id, patient_id, called_at DESC);
CREATE INDEX consultation_queue_calls_subject ON consultation_queue_calls (tenant_id, facility_id, subject_id, called_at DESC);
CREATE FUNCTION consultation_queue_calls_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'queue calls are append-only' USING ERRCODE = '23514';
END
$guard$;
CREATE TRIGGER consultation_queue_calls_guard BEFORE UPDATE OR DELETE ON consultation_queue_calls FOR EACH ROW EXECUTE FUNCTION consultation_queue_calls_guard();
CREATE TRIGGER consultation_queue_calls_no_truncate BEFORE TRUNCATE ON consultation_queue_calls FOR EACH STATEMENT EXECUTE FUNCTION consultation_queue_calls_guard();

ALTER TABLE consultation_queue_calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE consultation_queue_calls FORCE ROW LEVEL SECURITY;
REVOKE ALL ON consultation_queue_calls FROM PUBLIC;
DO $fence$
BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END
$fence$;
