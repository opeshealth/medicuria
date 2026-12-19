-- MEDICURIA V531 - M03 emergency resuscitation record (drawing 10-emergency.html: tab "Resuscitation", forms "Start resuscitation", "Timed entry",
-- "End resuscitation", list "Resuscitation"; draft contract docs/drawings/contracts-needed/10-emergency.yaml). Additive; grants and row policies are R531.
-- One append-only table of timed events per emergency (triage) case:
--   START   (team leader)            opens an episode; refused while an episode of the same case is still open
--   AIRWAY | BREATHING | CIRCULATION | MEDICINE_GIVEN | READING | OTHER   a timed entry with what was done (1-1000 characters)
--   END     (STABILISED | TRANSFERRED_THEATRE_OR_ICU | DIED)                closes the open episode
-- Rows are never updated or deleted: a correction is a new entry. seq advances by one per case, so the order of events is the database's.
-- Who and when is on every row (recorded_by, recorded_at); the command audit (consultation_audit) and the outbox event are written in the
-- same transaction by org.medicuria.triage.Resuscitations.

CREATE TABLE emergency_resuscitation_events (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 event_id uuid NOT NULL,
 command_id uuid NOT NULL,
 case_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 episode_id uuid NOT NULL,
 seq bigint NOT NULL CHECK (seq >= 1),
 kind text NOT NULL CHECK (kind IN ('START','AIRWAY','BREATHING','CIRCULATION','MEDICINE_GIVEN','READING','OTHER','END')),
 leader_staff_id uuid,
 note text CHECK (note IS NULL OR (note = btrim(note) AND length(note) BETWEEN 1 AND 1000)),
 result text CHECK (result IS NULL OR result IN ('STABILISED','TRANSFERRED_THEATRE_OR_ICU','DIED')),
 content_digest text NOT NULL CHECK (content_digest ~ '^[0-9a-f]{64}$'),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, event_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, case_id, seq),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK ((kind = 'START') = (leader_staff_id IS NOT NULL)),
 CHECK ((kind = 'END') = (result IS NOT NULL)),
 CHECK ((kind IN ('START','END')) = (note IS NULL))
);
CREATE INDEX emergency_resuscitation_events_case_idx ON emergency_resuscitation_events (tenant_id, facility_id, case_id, seq);
CREATE INDEX emergency_resuscitation_events_time_idx ON emergency_resuscitation_events (tenant_id, facility_id, recorded_at) WHERE kind IN ('START','END');
CREATE INDEX emergency_resuscitation_events_patient_idx ON emergency_resuscitation_events (tenant_id, patient_id);
ALTER TABLE emergency_resuscitation_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_resuscitation_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON emergency_resuscitation_events FROM PUBLIC;

-- Append-only, ordered, and episode-consistent whatever the application does.
CREATE FUNCTION emergency_resuscitation_events_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE last record;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'resuscitation events are append-only' USING ERRCODE = '23514'; END IF;
 SELECT e.seq, e.kind, e.episode_id, e.patient_id INTO last FROM emergency_resuscitation_events e
  WHERE e.tenant_id = NEW.tenant_id AND e.facility_id = NEW.facility_id AND e.case_id = NEW.case_id ORDER BY e.seq DESC LIMIT 1;
 IF NEW.seq <> COALESCE(last.seq, 0) + 1 THEN RAISE EXCEPTION 'resuscitation seq must advance by one' USING ERRCODE = '40001'; END IF;
 IF last.patient_id IS NOT NULL AND last.patient_id <> NEW.patient_id THEN RAISE EXCEPTION 'one case belongs to one patient' USING ERRCODE = '23514'; END IF;
 IF NEW.kind = 'START' THEN
  IF last.kind IS NOT NULL AND last.kind <> 'END' THEN RAISE EXCEPTION 'a resuscitation is already running' USING ERRCODE = '23514'; END IF;
 ELSE
  IF last.kind IS NULL OR last.kind = 'END' THEN RAISE EXCEPTION 'no resuscitation is running' USING ERRCODE = '23514'; END IF;
  IF NEW.episode_id <> last.episode_id THEN RAISE EXCEPTION 'entry must belong to the running episode' USING ERRCODE = '23514'; END IF;
 END IF;
 IF NEW.kind = 'START' AND NEW.episode_id <> NEW.event_id THEN RAISE EXCEPTION 'an episode is named by its START event' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER emergency_resuscitation_events_guard BEFORE INSERT OR UPDATE OR DELETE ON emergency_resuscitation_events
 FOR EACH ROW EXECUTE FUNCTION emergency_resuscitation_events_guard();
REVOKE ALL ON FUNCTION emergency_resuscitation_events_guard() FROM PUBLIC;

-- The new table is covered by the M39 cell write fence (V145).
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
