-- MEDICURIA V1241 - M01: a patient who died is marked, and registration, triage, appointments and orders respect the mark (audit of 22 December 2026, REC-8).
-- patient_death_marks: append-only revisions per patient. DECEASED is written by the database in the transaction that records the death (the doctor's
-- death confirmation, a confirmed DECEASED outcome of a stay, a confirmed DECEASED or DEAD_ON_ARRIVAL outcome of an emergency
-- case) or by a person with the right to verify identities (a death outside the hospital). CORRECTED takes the mark back with a reason; the earlier rows stay. The latest revision decides.
-- While the mark is in force the database refuses a new visit, triage case, arrival, queue entry and new medicine, laboratory or imaging orders.
-- Late entries on the visits that exist (notes, observations, results, doses given, documents, bills) stay possible.
-- Each mark writes one event, patient.death_marked, that carries the mark to scheduling (future appointments and reminders are cancelled there).
-- Grants and policies: R1241. Apply after V1240. Rollback: a CORRECTED revision per patient.
BEGIN;
CREATE TABLE patient_death_marks (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 revision integer NOT NULL CHECK (revision >= 1),
 state text NOT NULL CHECK (state IN ('DECEASED','CORRECTED')),
 source text NOT NULL CHECK (source IN ('DEATH_CONFIRMATION','STAY_OUTCOME','EMERGENCY_OUTCOME','RECORDS')),
 source_id uuid NOT NULL,
 reason text CHECK (reason IS NULL OR length(btrim(reason)) BETWEEN 3 AND 500),
 occurred_at timestamptz NOT NULL,
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, patient_id, revision),
 UNIQUE (tenant_id, facility_id, patient_id, source, source_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CONSTRAINT patient_death_marks_reason CHECK (source <> 'RECORDS' OR reason IS NOT NULL),
 CONSTRAINT patient_death_marks_corrected_by_records CHECK (state <> 'CORRECTED' OR source = 'RECORDS')
);
ALTER TABLE patient_death_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_death_marks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON patient_death_marks FROM PUBLIC;
CREATE FUNCTION patient_death_marks_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE last patient_death_marks%ROWTYPE;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'death marks are append-only' USING ERRCODE = '23514'; END IF;
 SELECT * INTO last FROM patient_death_marks m WHERE m.tenant_id = NEW.tenant_id AND m.patient_id = NEW.patient_id ORDER BY m.revision DESC LIMIT 1;
 IF NEW.revision <> COALESCE(last.revision, 0) + 1 THEN RAISE EXCEPTION 'death mark revisions advance by one' USING ERRCODE = '23514'; END IF;
 IF NEW.state = COALESCE(last.state, 'CORRECTED') THEN RAISE EXCEPTION 'the death mark already says this' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION patient_death_marks_guard() FROM PUBLIC;
CREATE TRIGGER patient_death_marks_guard BEFORE INSERT OR UPDATE OR DELETE ON patient_death_marks FOR EACH ROW EXECUTE FUNCTION patient_death_marks_guard();

-- The record itself or a record merged into it.
CREATE FUNCTION patient_is_deceased(t uuid, p uuid) RETURNS boolean LANGUAGE sql STABLE AS $dead$
 SELECT EXISTS (SELECT 1 FROM (SELECT DISTINCT ON (m.patient_id) m.state FROM patient_death_marks m
   WHERE m.tenant_id = t AND (m.patient_id = p OR m.patient_id IN (SELECT i.patient_id FROM patient_master_index i WHERE i.tenant_id = t AND i.merged_into_patient_id = p))
   ORDER BY m.patient_id, m.revision DESC) latest WHERE latest.state = 'DECEASED')
$dead$;
REVOKE ALL ON FUNCTION patient_is_deceased(uuid, uuid) FROM PUBLIC;

CREATE FUNCTION patient_death_mark_event() RETURNS trigger LANGUAGE plpgsql AS $event$
BEGIN
 INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload)
 VALUES (NEW.tenant_id,NEW.facility_id,gen_random_uuid(),'patient_death',NEW.patient_id,NEW.revision,
  CASE NEW.state WHEN 'DECEASED' THEN 'patient.death_marked' ELSE 'patient.death_mark_corrected' END,1,NEW.source_id,jsonb_build_object('patientId',NEW.patient_id,'revision',NEW.revision));
 RETURN NULL;
END $event$;
REVOKE ALL ON FUNCTION patient_death_mark_event() FROM PUBLIC;

-- Deaths already recorded: the first one of each patient. Written before the event trigger exists, so no old death sends an event.
INSERT INTO patient_death_marks (tenant_id,facility_id,patient_id,revision,state,source,source_id,occurred_at,recorded_by,recorded_at)
SELECT DISTINCT ON (x.tenant_id, x.patient_id) x.tenant_id,x.facility_id,x.patient_id,1,'DECEASED',x.source,x.id,x.at,x.who,x.at FROM (
 SELECT tenant_id,facility_id,patient_id,'DEATH_CONFIRMATION' AS source,confirmation_id AS id,confirmed_at AS at,confirmed_by AS who FROM death_confirmations
 UNION ALL SELECT tenant_id,facility_id,patient_id,'STAY_OUTCOME',outcome_id,confirmed_at,confirmed_by FROM encounter_outcomes WHERE outcome = 'DECEASED' AND status = 'CONFIRMED'
 UNION ALL SELECT tenant_id,facility_id,patient_id,'EMERGENCY_OUTCOME',event_id,recorded_at,recorded_by FROM emergency_case_events WHERE kind = 'OUTCOME_CONFIRMED' AND code IN ('DECEASED','DEAD_ON_ARRIVAL')) x
ORDER BY x.tenant_id, x.patient_id, x.at;
CREATE TRIGGER patient_death_mark_event AFTER INSERT ON patient_death_marks FOR EACH ROW EXECUTE FUNCTION patient_death_mark_event();

CREATE FUNCTION patient_mark_deceased(t uuid, f uuid, p uuid, src text, src_id uuid, at timestamptz, who uuid) RETURNS void LANGUAGE plpgsql AS $mark$
DECLARE last patient_death_marks%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('patient-death|' || t || '|' || p, 0));
 SELECT * INTO last FROM patient_death_marks m WHERE m.tenant_id = t AND m.patient_id = p ORDER BY m.revision DESC LIMIT 1;
 IF last.state = 'DECEASED' THEN RETURN; END IF;
 INSERT INTO patient_death_marks (tenant_id,facility_id,patient_id,revision,state,source,source_id,occurred_at,recorded_by,recorded_at)
 VALUES (t,f,p,COALESCE(last.revision,0)+1,'DECEASED',src,src_id,at,who,at);
END $mark$;
REVOKE ALL ON FUNCTION patient_mark_deceased(uuid, uuid, uuid, text, uuid, timestamptz, uuid) FROM PUBLIC;
CREATE FUNCTION patient_death_from_confirmation() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN PERFORM patient_mark_deceased(NEW.tenant_id,NEW.facility_id,NEW.patient_id,'DEATH_CONFIRMATION',NEW.confirmation_id,NEW.confirmed_at,NEW.confirmed_by); RETURN NULL; END $t$;
CREATE FUNCTION patient_death_from_outcome() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN PERFORM patient_mark_deceased(NEW.tenant_id,NEW.facility_id,NEW.patient_id,'STAY_OUTCOME',NEW.outcome_id,NEW.confirmed_at,NEW.confirmed_by); RETURN NULL; END $t$;
CREATE FUNCTION patient_death_from_emergency() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN PERFORM patient_mark_deceased(NEW.tenant_id,NEW.facility_id,NEW.patient_id,'EMERGENCY_OUTCOME',NEW.event_id,NEW.recorded_at,NEW.recorded_by); RETURN NULL; END $t$;
REVOKE ALL ON FUNCTION patient_death_from_confirmation(), patient_death_from_outcome(), patient_death_from_emergency() FROM PUBLIC;
CREATE TRIGGER patient_death_from_confirmation AFTER INSERT ON death_confirmations FOR EACH ROW EXECUTE FUNCTION patient_death_from_confirmation();
CREATE TRIGGER patient_death_from_outcome AFTER UPDATE ON encounter_outcomes FOR EACH ROW
 WHEN (NEW.outcome = 'DECEASED' AND NEW.status = 'CONFIRMED' AND OLD.status <> 'CONFIRMED') EXECUTE FUNCTION patient_death_from_outcome();
CREATE TRIGGER patient_death_from_emergency AFTER INSERT ON emergency_case_events FOR EACH ROW
 WHEN (NEW.kind = 'OUTCOME_CONFIRMED' AND NEW.code IN ('DECEASED','DEAD_ON_ARRIVAL')) EXECUTE FUNCTION patient_death_from_emergency();

-- The services refuse first, with words for the person; this is the same rule in the database.
CREATE FUNCTION patient_deceased_refused() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.patient_id IS NOT NULL AND patient_is_deceased(NEW.tenant_id, NEW.patient_id) THEN
  RAISE EXCEPTION 'patient_deceased' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION patient_deceased_refused() FROM PUBLIC;
CREATE TRIGGER z_patient_deceased_refused BEFORE INSERT ON medicuria_longitudinal_cases_quarantine FOR EACH ROW EXECUTE FUNCTION patient_deceased_refused();
CREATE TRIGGER z_patient_deceased_refused BEFORE INSERT ON consultation_arrivals FOR EACH ROW EXECUTE FUNCTION patient_deceased_refused();
CREATE TRIGGER z_patient_deceased_refused BEFORE INSERT ON consultation_queue_entries FOR EACH ROW EXECUTE FUNCTION patient_deceased_refused();
CREATE TRIGGER z_patient_deceased_refused BEFORE INSERT ON medication_orders FOR EACH ROW EXECUTE FUNCTION patient_deceased_refused();
CREATE TRIGGER z_patient_deceased_refused BEFORE INSERT ON lab_orders FOR EACH ROW EXECUTE FUNCTION patient_deceased_refused();
CREATE TRIGGER z_patient_deceased_refused BEFORE INSERT ON imaging_requests FOR EACH ROW EXECUTE FUNCTION patient_deceased_refused();
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
