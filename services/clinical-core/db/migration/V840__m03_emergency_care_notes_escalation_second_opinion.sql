-- MEDICURIA V840 - M03 emergency case events: care notes, escalation and second opinion on priority (drawing 10-emergency.html, patient file
-- "Care notes" card with "Add note", actions "Escalate" and "Second opinion on priority"). Additive: widens the V710 kind list; rows stay
-- append-only (V710 guard trigger), audited and outboxed in the same transaction by org.medicuria.triage.EmergencyCaseEvents.
--   kind CARE_NOTE       note = the care note (code empty)
--   kind ESCALATION      code = DOCTOR | CHARGE (who is called), note = what worries the nurse
--   kind SECOND_OPINION  code = the triage level proposed by the second person, note = the reason
-- Grants and row policies are unchanged (R710 covers every kind); R840 re-asserts them.
ALTER TABLE emergency_case_events DROP CONSTRAINT emergency_case_events_kind_check;
ALTER TABLE emergency_case_events ADD CONSTRAINT emergency_case_events_kind_check
 CHECK (kind IN ('ARRIVAL_MODE','STAGE','OBS_BED','OBS_REVIEW','OUTCOME','DOCUMENT','CARE_NOTE','ESCALATION','SECOND_OPINION'));
ALTER TABLE emergency_case_events ADD CONSTRAINT emergency_case_events_v840_shape CHECK (
 (kind <> 'CARE_NOTE' OR (code IS NULL AND note IS NOT NULL))
 AND (kind <> 'ESCALATION' OR (code IN ('DOCTOR','CHARGE') AND note IS NOT NULL))
 AND (kind <> 'SECOND_OPINION' OR (code IS NOT NULL AND note IS NOT NULL)));
