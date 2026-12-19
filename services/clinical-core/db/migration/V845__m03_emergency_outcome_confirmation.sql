-- MEDICURIA V845 - M03 emergency outcome confirmed by a second person (drawing 10-emergency.html, case card "Outcome" > "Confirm outcome",
-- My work "Outcomes to confirm"). Additive: widens the V710/V840 kind list with OUTCOME_CONFIRMED (code = the outcome confirmed). The
-- confirmation names the latest recorded outcome and is never by the person who recorded it (not a setting: AGENTS.md section 5). A case
-- is confirmed once; a corrected outcome (a new OUTCOME row) needs its own confirmation. Rows stay append-only (V710 guard).
ALTER TABLE emergency_case_events DROP CONSTRAINT emergency_case_events_kind_check;
ALTER TABLE emergency_case_events ADD CONSTRAINT emergency_case_events_kind_check
 CHECK (kind IN ('ARRIVAL_MODE','STAGE','OBS_BED','OBS_REVIEW','OUTCOME','DOCUMENT','CARE_NOTE','ESCALATION','SECOND_OPINION','OUTCOME_CONFIRMED'));
ALTER TABLE emergency_case_events ADD CONSTRAINT emergency_case_events_v845_shape CHECK (
 kind <> 'OUTCOME_CONFIRMED' OR code IN ('DISCHARGED','ADMITTED','TRANSFERRED','DECEASED','LEFT_AGAINST_ADVICE','LEFT_UNSEEN','ABSCONDED'));

CREATE FUNCTION emergency_outcome_confirmation_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE o record;
BEGIN
 IF NEW.kind <> 'OUTCOME_CONFIRMED' THEN RETURN NEW; END IF;
 SELECT e.code, e.recorded_by, e.recorded_at INTO o FROM emergency_case_events e
  WHERE e.tenant_id = NEW.tenant_id AND e.facility_id = NEW.facility_id AND e.case_id = NEW.case_id AND e.kind = 'OUTCOME'
  ORDER BY e.recorded_at DESC, e.event_id DESC LIMIT 1;
 IF o.code IS NULL THEN RAISE EXCEPTION 'no outcome to confirm' USING ERRCODE = '23514'; END IF;
 IF o.code <> NEW.code THEN RAISE EXCEPTION 'confirmation must name the latest outcome' USING ERRCODE = '23514'; END IF;
 IF o.recorded_by = NEW.recorded_by THEN RAISE EXCEPTION 'an outcome is confirmed by a second person' USING ERRCODE = '23514'; END IF;
 IF EXISTS (SELECT 1 FROM emergency_case_events c WHERE c.tenant_id = NEW.tenant_id AND c.facility_id = NEW.facility_id AND c.case_id = NEW.case_id
   AND c.kind = 'OUTCOME_CONFIRMED' AND c.recorded_at >= o.recorded_at) THEN
  RAISE EXCEPTION 'outcome already confirmed' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER emergency_outcome_confirmation_guard BEFORE INSERT ON emergency_case_events
 FOR EACH ROW EXECUTE FUNCTION emergency_outcome_confirmation_guard();
REVOKE ALL ON FUNCTION emergency_outcome_confirmation_guard() FROM PUBLIC;
