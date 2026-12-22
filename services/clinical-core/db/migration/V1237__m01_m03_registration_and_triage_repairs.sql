-- MEDICURIA V1237 - M01 registration and M03 triage: repairs of the workflow review of 22 December 2026. Additive; no recorded row changes.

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
  IF o.code <> 'DECEASED' OR NOT EXISTS (SELECT 1 FROM emergency_case_events c WHERE c.tenant_id = NEW.tenant_id AND c.facility_id = NEW.facility_id
     AND c.case_id = NEW.case_id AND c.kind = 'OUTCOME_CONFIRMED' AND c.code = 'DECEASED' AND c.recorded_at >= o.recorded_at) THEN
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
