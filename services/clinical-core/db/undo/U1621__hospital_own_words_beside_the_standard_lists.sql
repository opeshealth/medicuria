-- MEDICURIA U1621 - takes V1621 and R1621 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when a row carries a word of the hospital, or when the settings are longer than the earlier limit: that would be lost.
-- The migrator's list (medicuria_migrator.applied) still names V1621 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout = '10s';
LOCK TABLE consultation_arrival_settings, observation_alerts, medication_dose_checks, maternity_newborn_care IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM observation_alerts WHERE action_code NOT IN ('PATIENT_ASSESSED','MEASUREMENT_REPEATED','CARE_CHANGED','SENIOR_REVIEW_REQUESTED','MEASUREMENT_ENTERED_IN_ERROR'))
    OR EXISTS (SELECT 1 FROM medication_dose_checks WHERE scan_unavailable_reason NOT IN ('SCANNER_UNAVAILABLE','WRISTBAND_UNREADABLE','PRODUCT_CODE_UNREADABLE','VERIFICATION_SERVICE_UNAVAILABLE'))
    OR EXISTS (SELECT 1 FROM maternity_newborn_care WHERE care NOT IN ('VITAMIN_K','EYE_CARE','BREASTFEEDING','BCG','POLIO_0','HEPATITIS_B'))
    OR EXISTS (SELECT 1 FROM consultation_arrival_settings WHERE length(options::text) > 12000) THEN
  RAISE EXCEPTION 'a record carries a word of the hospital, or the settings are longer than before: keep V1621';
 END IF;
END $u$;
DROP TRIGGER observation_alerts_own_word ON observation_alerts;
DROP TRIGGER medication_dose_checks_own_word ON medication_dose_checks;
DROP TRIGGER maternity_newborn_care_own_word ON maternity_newborn_care;
DROP FUNCTION hospital_own_word_guard();
DROP FUNCTION hospital_own_word(uuid, uuid, text, text);
ALTER TABLE observation_alerts DROP CONSTRAINT observation_alerts_action_code_shape;
ALTER TABLE observation_alerts ADD CHECK (action_code IS NULL OR action_code IN ('PATIENT_ASSESSED','MEASUREMENT_REPEATED','CARE_CHANGED','SENIOR_REVIEW_REQUESTED','MEASUREMENT_ENTERED_IN_ERROR'));
ALTER TABLE medication_dose_checks DROP CONSTRAINT medication_dose_checks_scan_reason_shape;
ALTER TABLE medication_dose_checks ADD CHECK (scan_unavailable_reason IS NULL OR scan_unavailable_reason IN ('SCANNER_UNAVAILABLE','WRISTBAND_UNREADABLE','PRODUCT_CODE_UNREADABLE','VERIFICATION_SERVICE_UNAVAILABLE'));
ALTER TABLE maternity_newborn_care DROP CONSTRAINT maternity_newborn_care_care_shape;
ALTER TABLE maternity_newborn_care ADD CHECK (care IN ('VITAMIN_K','EYE_CARE','BREASTFEEDING','BCG','POLIO_0','HEPATITIS_B'));
ALTER TABLE consultation_arrival_settings DROP CONSTRAINT consultation_arrival_settings_options;
ALTER TABLE consultation_arrival_settings ADD CHECK (jsonb_typeof(options) = 'object' AND length(options::text) <= 12000);
COMMIT;
