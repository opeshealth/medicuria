-- MEDICURIA V1237 - M01 registration and M03 triage: repairs of the workflow review of 22 December 2026. Additive; no recorded row changes.
BEGIN;

-- 1. Emergency handover: whether the person who sent it may also accept it is the hospital's workflow rule triage.emergency_handover_same_person
--    (V1231, on by default: on a night shift one person may do both). The rule in force is stamped on the acceptance. Everything else is V1169.
ALTER TABLE emergency_case_events ADD COLUMN same_person_allowed boolean;
CREATE OR REPLACE FUNCTION emergency_handoff_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE o record; s record;
BEGIN
 IF NEW.kind NOT IN ('HANDOVER_SENT','HANDOVER_ACCEPTED','MORTUARY_SENT') THEN RETURN NEW; END IF;
 SELECT e.code, e.recorded_at INTO o FROM emergency_case_events e
  WHERE e.tenant_id = NEW.tenant_id AND e.facility_id = NEW.facility_id AND e.case_id = NEW.case_id AND e.kind = 'OUTCOME'
  ORDER BY e.recorded_at DESC, e.event_id DESC LIMIT 1;
 IF o.code IS NULL THEN RAISE EXCEPTION 'no outcome recorded' USING ERRCODE = '23514'; END IF;
 IF NEW.kind = 'MORTUARY_SENT' THEN
  IF o.code NOT IN ('DECEASED','DEAD_ON_ARRIVAL') OR NOT EXISTS (SELECT 1 FROM emergency_case_events c WHERE c.tenant_id = NEW.tenant_id AND c.facility_id = NEW.facility_id
     AND c.case_id = NEW.case_id AND c.kind = 'OUTCOME_CONFIRMED' AND c.code = o.code AND c.recorded_at >= o.recorded_at) THEN
   RAISE EXCEPTION 'a confirmed death is needed first' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM emergency_case_events c WHERE c.tenant_id = NEW.tenant_id AND c.facility_id = NEW.facility_id
     AND c.case_id = NEW.case_id AND c.kind = 'MORTUARY_SENT') THEN
   RAISE EXCEPTION 'already sent to the mortuary' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 IF o.code NOT IN ('ADMITTED','TRANSFERRED') THEN RAISE EXCEPTION 'this outcome has no handover' USING ERRCODE = '23514'; END IF;
 -- The latest handover sent since the outcome in force.
 SELECT e.recorded_by, e.recorded_at INTO s FROM emergency_case_events e
  WHERE e.tenant_id = NEW.tenant_id AND e.facility_id = NEW.facility_id AND e.case_id = NEW.case_id AND e.kind = 'HANDOVER_SENT'
   AND e.recorded_at >= o.recorded_at
  ORDER BY e.recorded_at DESC, e.event_id DESC LIMIT 1;
 IF NEW.kind = 'HANDOVER_SENT' THEN
  IF s.recorded_by IS NOT NULL THEN RAISE EXCEPTION 'handover already sent' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF s.recorded_by IS NULL THEN RAISE EXCEPTION 'no handover to accept' USING ERRCODE = '23514'; END IF;
 NEW.same_person_allowed := clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'triage.emergency_handover_same_person');
 IF s.recorded_by = NEW.recorded_by AND NEW.same_person_allowed IS NOT TRUE THEN RAISE EXCEPTION 'a handover is accepted by another person' USING ERRCODE = '23514'; END IF;
 IF EXISTS (SELECT 1 FROM emergency_case_events c WHERE c.tenant_id = NEW.tenant_id AND c.facility_id = NEW.facility_id AND c.case_id = NEW.case_id
   AND c.kind = 'HANDOVER_ACCEPTED' AND c.recorded_at >= s.recorded_at) THEN
  RAISE EXCEPTION 'handover already accepted' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION emergency_handoff_guard() FROM PUBLIC;

-- 2. A held request that ran out is told apart from one that was no longer wanted, so reception can list it and send the patient again.
ALTER TABLE consultation_held_requests ADD COLUMN expired_at timestamptz;
ALTER TABLE consultation_held_requests ADD CONSTRAINT consultation_held_requests_expired_check
 CHECK (expired_at IS NULL OR (released_at IS NOT NULL AND expired_at >= held_at AND release_outcome = 'NOT_NEEDED'));
CREATE INDEX consultation_held_requests_visit ON consultation_held_requests (tenant_id, facility_id, patient_id, point_id, held_at);

-- 3. Further reception and triage settings by name (ArrivalOption), in the same append-only versions as the V1157 ones. A missing name follows the default.
ALTER TABLE consultation_arrival_settings ADD COLUMN options jsonb NOT NULL DEFAULT '{}'::jsonb
 CHECK (jsonb_typeof(options) = 'object' AND length(options::text) <= 12000);

-- 4. Work still open on a patient's record in this facility. A record closed by a merge takes no further step (sample, dose, call, transfer), so the
--    person who approves the merge sees this first. Counts only; the caller's rights and row-level security apply.
CREATE FUNCTION patient_open_work(p_patient uuid) RETURNS TABLE(work_kind text, open_count bigint) LANGUAGE sql STABLE AS $f$
 SELECT k, n FROM (
  SELECT 'BED_STAY' AS k, count(*) AS n FROM bed_assignments WHERE patient_id = p_patient AND released_at IS NULL
  UNION ALL SELECT 'QUEUE_TICKET', count(*) FROM consultation_queue_entries WHERE patient_id = p_patient AND state IN ('WAITING','CALLED','IN_CONSULTATION')
  UNION ALL SELECT 'QUEUE_REQUEST', count(*) FROM consultation_held_requests WHERE patient_id = p_patient AND released_at IS NULL
  UNION ALL SELECT 'TRIAGE', count(*) FROM medicuria_triage_open_patients WHERE patient_id = p_patient
  UNION ALL SELECT 'MEDICINE_ORDER', count(*) FROM medication_orders WHERE patient_id = p_patient AND status IN ('DRAFT','AUTHORIZED','HELD')
  UNION ALL SELECT 'LAB_ORDER', count(*) FROM lab_orders WHERE patient_id = p_patient AND status NOT IN ('VERIFIED','CANCELLED')
  UNION ALL SELECT 'IMAGING_REQUEST', count(*) FROM imaging_requests WHERE patient_id = p_patient AND cancelled_at IS NULL AND lifecycle_state <> 'VERIFIED'
 ) w WHERE n > 0
$f$;
REVOKE ALL ON FUNCTION patient_open_work(uuid) FROM PUBLIC;

-- 5. A critical limit may be entered for an age span (months of life, end excluded), because an adult limit is wrong for a baby. Existing limits stay for
--    every age. One active and one waiting version for each sign, unit and span.
ALTER TABLE observation_policy_versions
 ADD COLUMN age_from_months integer,
 ADD COLUMN age_to_months integer,
 ADD CONSTRAINT observation_policy_age_span CHECK ((age_from_months IS NULL) = (age_to_months IS NULL)
  AND (age_from_months IS NULL OR (policy_kind = 'CRITICAL' AND age_from_months >= 0 AND age_to_months > age_from_months AND age_to_months <= 1800)));
DROP INDEX observation_policy_one_active;
DROP INDEX observation_policy_one_proposed;
CREATE UNIQUE INDEX observation_policy_one_active ON observation_policy_versions(tenant_id, facility_id, policy_kind, observation_code, unit, COALESCE(age_from_months,-1), COALESCE(age_to_months,-1)) WHERE status = 'ACTIVE';
CREATE UNIQUE INDEX observation_policy_one_proposed ON observation_policy_versions(tenant_id, facility_id, policy_kind, observation_code, unit, COALESCE(age_from_months,-1), COALESCE(age_to_months,-1)) WHERE status = 'PROPOSED';

-- 6. Brought in dead: an outcome of its own, confirmed like the others.
DO $o$
DECLARE k record;
BEGIN
 FOR k IN SELECT conname FROM pg_constraint WHERE conrelid = 'emergency_case_events'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%LEFT_UNSEEN%' LOOP
  EXECUTE format('ALTER TABLE emergency_case_events DROP CONSTRAINT %I', k.conname);
 END LOOP;
END $o$;
ALTER TABLE emergency_case_events ADD CONSTRAINT emergency_case_event_outcome_codes CHECK (kind NOT IN ('OUTCOME','OUTCOME_CONFIRMED') OR (code IS NOT NULL
 AND code IN ('DISCHARGED','ADMITTED','TRANSFERRED','DECEASED','DEAD_ON_ARRIVAL','LEFT_AGAINST_ADVICE','LEFT_UNSEEN','ABSCONDED')));

-- end of V1237 repairs
COMMIT;
