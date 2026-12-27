-- MEDICURIA U1666 (operations-core) - takes V1666 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Afterwards one person may switch off a second-person rule again. Nothing is lost: settings, history and proposals stay.
-- The migrator's list (medicuria_migrator.applied) still names V1666 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
DROP TRIGGER facility_settings_switch_off ON medicuria_operations.facility_settings;
DROP FUNCTION medicuria_operations.facility_settings_switch_off_rule();
-- NOT VALID: a proposed address that was stored meanwhile stays; new ones are refused again.
ALTER TABLE medicuria_operations.facility_setting_proposals DROP CONSTRAINT facility_setting_proposals_value_check;
ALTER TABLE medicuria_operations.facility_setting_proposals ADD CONSTRAINT facility_setting_proposals_value_check CHECK(jsonb_typeof(value) IN('number','array') AND octet_length(value::text)<=16384) NOT VALID;
COMMIT;
