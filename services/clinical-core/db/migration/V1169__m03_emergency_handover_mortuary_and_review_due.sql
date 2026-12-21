-- MEDICURIA V1169 - M03 emergency hand-offs (drawing 10-emergency.html, case card "Outcome": Handover, Mortuary; card "Observation": next review;
-- docs/knowledge/accounts/10-emergency.md hand-offs 10-H3, 10-H4, 10-H10). Additive: widens the V710/V840/V845 kind list and adds nullable
-- columns to the append-only emergency_case_events. Existing rows are unchanged. Grants are re-stated in R1169.
--   kind HANDOVER_SENT      party = the receiving ward or hospital, note = the handover note. Only after an ADMITTED or TRANSFERRED outcome.
--   kind HANDOVER_ACCEPTED  party = the name of the receiving person. Once per handover, never by the person who sent it.
--   kind MORTUARY_SENT      party = who received the body, seal_number, note = the belongings. Only after a DECEASED outcome confirmed by a second
--                           person (V845). Custody step only: the death certificate stays the signed M04 confirmation (V518, V1164).
--   due_at                  when the next observation review is due; on OBS_REVIEW, OBS_BED and STAGE OBSERVATION rows only.
ALTER TABLE emergency_case_events ADD COLUMN party text
 CHECK (party IS NULL OR (party = btrim(party) AND length(party) BETWEEN 1 AND 160));
ALTER TABLE emergency_case_events ADD COLUMN seal_number text
 CHECK (seal_number IS NULL OR (seal_number = btrim(seal_number) AND length(seal_number) BETWEEN 1 AND 60));
ALTER TABLE emergency_case_events ADD COLUMN due_at timestamptz;

ALTER TABLE emergency_case_events DROP CONSTRAINT emergency_case_events_kind_check;
ALTER TABLE emergency_case_events ADD CONSTRAINT emergency_case_events_kind_check
 CHECK (kind IN ('ARRIVAL_MODE','STAGE','OBS_BED','OBS_REVIEW','OUTCOME','DOCUMENT','CARE_NOTE','ESCALATION','SECOND_OPINION','OUTCOME_CONFIRMED',
  'HANDOVER_SENT','HANDOVER_ACCEPTED','MORTUARY_SENT'));
ALTER TABLE emergency_case_events ADD CONSTRAINT emergency_case_events_v1169_party CHECK (
 (kind IN ('HANDOVER_SENT','HANDOVER_ACCEPTED','MORTUARY_SENT')) = (party IS NOT NULL));
ALTER TABLE emergency_case_events ADD CONSTRAINT emergency_case_events_v1169_seal CHECK ((kind = 'MORTUARY_SENT') = (seal_number IS NOT NULL));
ALTER TABLE emergency_case_events ADD CONSTRAINT emergency_case_events_v1169_no_code CHECK (
 kind NOT IN ('HANDOVER_SENT','HANDOVER_ACCEPTED','MORTUARY_SENT') OR code IS NULL);
ALTER TABLE emergency_case_events ADD CONSTRAINT emergency_case_events_v1169_due CHECK (
 due_at IS NULL OR ((kind IN ('OBS_REVIEW','OBS_BED') OR (kind = 'STAGE' AND code = 'OBSERVATION'))
  AND due_at > recorded_at AND due_at <= recorded_at + interval '24 hours'));

-- The same rules as org.medicuria.triage.EmergencyCaseEvents, so no other writer can bypass them.
CREATE FUNCTION emergency_handoff_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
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
 IF s.recorded_by = NEW.recorded_by THEN RAISE EXCEPTION 'a handover is accepted by another person' USING ERRCODE = '23514'; END IF;
 IF EXISTS (SELECT 1 FROM emergency_case_events c WHERE c.tenant_id = NEW.tenant_id AND c.facility_id = NEW.facility_id AND c.case_id = NEW.case_id
   AND c.kind = 'HANDOVER_ACCEPTED' AND c.recorded_at >= s.recorded_at) THEN
  RAISE EXCEPTION 'handover already accepted' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER emergency_handoff_guard BEFORE INSERT ON emergency_case_events FOR EACH ROW EXECUTE FUNCTION emergency_handoff_guard();
REVOKE ALL ON FUNCTION emergency_handoff_guard() FROM PUBLIC;

-- Facility setting emergency.observation_review_minutes (default 60, as drawn): the time the observation form proposes until the next review.
-- A column of the versioned emergency settings, so it follows the same second-person approval (V844).
ALTER TABLE emergency_settings ADD COLUMN observation_review_minutes integer NOT NULL DEFAULT 60 CHECK (observation_review_minutes BETWEEN 5 AND 1440);
ALTER TABLE emergency_settings_proposals ADD COLUMN observation_review_minutes integer NOT NULL DEFAULT 60 CHECK (observation_review_minutes BETWEEN 5 AND 1440);
