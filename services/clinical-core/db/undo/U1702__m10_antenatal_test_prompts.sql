-- MEDICURIA U1702 - takes V1702 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- What was measured stays; the prompts are gone. It refuses once the hospital changed its limits: who changed them and why is kept.
-- The migrator's list (medicuria_migrator.applied) still names V1702 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
DO $keep$ BEGIN
 IF EXISTS (SELECT 1 FROM maternity_antenatal_test_settings) THEN RAISE EXCEPTION 'U1702 stopped: the hospital changed its antenatal test limits'; END IF;
END $keep$;
DROP TRIGGER maternity_visits_test_prompts ON maternity_antenatal_visits;
DROP FUNCTION maternity_visits_test_prompts();
ALTER TABLE maternity_antenatal_visits DROP COLUMN IF EXISTS low_haemoglobin, DROP COLUMN IF EXISTS protein_found, DROP COLUMN IF EXISTS test_settings_version;
DROP POLICY IF EXISTS m10_maternity_v1702_outbox_insert ON clinical_outbox;
DROP FUNCTION maternity_antenatal_test_settings_current(uuid, uuid);
DROP TABLE maternity_antenatal_test_settings;
DROP FUNCTION maternity_antenatal_test_settings_guard();
DROP FUNCTION maternity_default_haemoglobin_low_g_l();
DROP FUNCTION maternity_default_haemoglobin_low_second_trimester_g_l();
DROP FUNCTION maternity_default_urine_protein_from();
COMMIT;
