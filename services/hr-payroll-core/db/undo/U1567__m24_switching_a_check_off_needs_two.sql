-- M24 U1567 - takes V1567 back. Run by a person, never by the migrator, and before U1566. No row stands in the way; the service keeps its own rule.
-- The migrator's list still names V1567 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
DROP TRIGGER facility_settings_off_needs_two ON medicuria_hr.facility_settings;
DROP FUNCTION medicuria_hr.switching_off_needs_two();
COMMIT;
