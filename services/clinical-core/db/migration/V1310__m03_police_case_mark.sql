-- MEDICURIA V1310 - M03 police case mark on an emergency case (assault, road accident, a patient brought in by the police). Additive: one more
-- step kind of the append-only emergency_case_events; no stored row changes and R710 already grants the reading and the writing.
--   kind POLICE_CASE  code = the reference of the police request, when there is one; note = what was brought and by whom (required).
-- Like a document, it may be added after the outcome: a police request often arrives when the patient has already left.
ALTER TABLE emergency_case_events DROP CONSTRAINT emergency_case_events_kind_check;
ALTER TABLE emergency_case_events ADD CONSTRAINT emergency_case_events_kind_check
 CHECK (kind IN ('ARRIVAL_MODE','STAGE','OBS_BED','OBS_REVIEW','OUTCOME','DOCUMENT','CARE_NOTE','ESCALATION','SECOND_OPINION','OUTCOME_CONFIRMED',
  'HANDOVER_SENT','HANDOVER_ACCEPTED','MORTUARY_SENT','POLICE_CASE'));
ALTER TABLE emergency_case_events ADD CONSTRAINT emergency_case_events_v1310_shape CHECK (kind <> 'POLICE_CASE' OR note IS NOT NULL);
