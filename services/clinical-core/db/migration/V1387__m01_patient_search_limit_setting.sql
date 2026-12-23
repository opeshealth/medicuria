-- MEDICURIA V1387 - M01 registration: how many patient searches one person may make in a minute is a hospital setting (23 December 2026). Additive.
-- Until now the number was fixed in the service (30) or in the installation file, and one registration at the desk can need up to eight searches
-- (same name, near names, same phone). m01.registration.patientSearchesPerMinute: 120 by default, 30 to 600. The limit protects the register against
-- reading it in bulk, so there is no value that switches it off. Every change is a new version of patient_reception_settings with its author and reason.
-- The service enforces the limit from this column; every search stays recorded in patient_search_audit. No grant is needed: SELECT and INSERT on
-- patient_reception_settings are table-wide (R1148). An earlier service version does not name the column and gets the default.
-- Rollback: ALTER TABLE patient_reception_settings DROP COLUMN patient_searches_per_minute.
BEGIN;
ALTER TABLE patient_reception_settings
 ADD COLUMN patient_searches_per_minute text NOT NULL DEFAULT '120'
 CONSTRAINT patient_reception_settings_searches_per_minute_check CHECK (patient_searches_per_minute ~ '^([3-9][0-9]|[1-5][0-9]{2}|600)$');
COMMENT ON COLUMN patient_reception_settings.patient_searches_per_minute IS 'm01.registration.patientSearchesPerMinute: patient searches one person may make in a minute, 30 to 600; never off';
COMMIT;
