-- MEDICURIA U018 (M26) - takes V018 back. Run by a person, never by the migrator, after the earlier service runs again. No stored row changes.
BEGIN;
DROP TRIGGER facility_settings_fewer_people ON medicuria_nutrition.facility_settings;
DROP FUNCTION medicuria_nutrition.fewer_people_need_two();
COMMIT;
