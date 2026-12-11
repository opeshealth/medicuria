-- MEDICURIA V503 (M29, additive): the facility setting M29/emergency_status (EmergencyStatus) is a JSON object: level, kind, incident,
-- location, expected casualties, changed at and by. V200 allowed only numbers and arrays as a setting value. This widens the value check
-- for that one setting only; every other setting keeps numbers and arrays, and the 16 KiB limit, history, permanence, row level security
-- and grants of V200 stay as they are.
BEGIN;
ALTER TABLE medicuria_operations.facility_settings
 DROP CONSTRAINT facility_settings_value_check,
 ADD CONSTRAINT facility_settings_value_check CHECK(octet_length(value::text)<=16384 AND (jsonb_typeof(value) IN('number','array')
  OR (module_id='M29' AND setting_key='emergency_status' AND jsonb_typeof(value)='object')));
COMMIT;
