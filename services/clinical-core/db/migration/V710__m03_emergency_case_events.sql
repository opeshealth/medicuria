-- MEDICURIA V710 - M03 emergency case events (drawing 10-emergency.html: "Observation beds", list stages Treatment / Observation / Leaving,
-- the case cards Observation, Outcome, Documents and Timeline, "Arrivals by mode", "Outcomes by sex", "Deaths register"). Additive; grants and
-- row policies are R710. One append-only row per recorded step of an emergency case; the latest row of a kind is the current value.
-- The command audit (consultation_audit) and the references-only outbox event are written in the same transaction by
-- org.medicuria.triage.EmergencyCaseEvents. A correction is a new row; nothing is updated or deleted.
--   kind ARRIVAL_MODE   code = the hospital's arrival mode code (setting emergency.arrival_modes)
--   kind STAGE          code = TREATMENT | OBSERVATION | LEAVING
--   kind OBS_BED        code = the observation bed label (setting emergency.observation_beds)
--   kind OBS_REVIEW     note = the observation review
--   kind OUTCOME        code = DISCHARGED | ADMITTED | TRANSFERRED | DECEASED | LEFT_AGAINST_ADVICE | LEFT_UNSEEN | ABSCONDED, note = optional
--   kind DOCUMENT       note = the document title or reference
CREATE TABLE emergency_case_events (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 event_id uuid NOT NULL,
 command_id uuid NOT NULL,
 case_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('ARRIVAL_MODE','STAGE','OBS_BED','OBS_REVIEW','OUTCOME','DOCUMENT')),
 code text CHECK (code IS NULL OR code ~ '^[A-Za-z0-9][A-Za-z0-9 _./-]{0,39}$'),
 note text CHECK (note IS NULL OR (note = btrim(note) AND length(note) BETWEEN 1 AND 2000)),
 content_digest text NOT NULL CHECK (content_digest ~ '^[0-9a-f]{64}$'),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, event_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK (kind <> 'STAGE' OR code IN ('TREATMENT','OBSERVATION','LEAVING')),
 CHECK (kind <> 'OUTCOME' OR code IN ('DISCHARGED','ADMITTED','TRANSFERRED','DECEASED','LEFT_AGAINST_ADVICE','LEFT_UNSEEN','ABSCONDED')),
 CHECK (kind NOT IN ('ARRIVAL_MODE','STAGE','OBS_BED','OUTCOME') OR code IS NOT NULL),
 CHECK (kind NOT IN ('OBS_REVIEW','DOCUMENT') OR note IS NOT NULL)
);
CREATE INDEX emergency_case_events_case_idx ON emergency_case_events (tenant_id, facility_id, case_id, recorded_at);
CREATE INDEX emergency_case_events_time_idx ON emergency_case_events (tenant_id, facility_id, recorded_at DESC);
CREATE INDEX emergency_case_events_patient_idx ON emergency_case_events (tenant_id, patient_id);
ALTER TABLE emergency_case_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_case_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON emergency_case_events FROM PUBLIC;

CREATE FUNCTION emergency_case_event_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'emergency case events are append-only' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER emergency_case_events_guard BEFORE INSERT OR UPDATE OR DELETE ON emergency_case_events
 FOR EACH ROW EXECUTE FUNCTION emergency_case_event_guard();
REVOKE ALL ON FUNCTION emergency_case_event_guard() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
