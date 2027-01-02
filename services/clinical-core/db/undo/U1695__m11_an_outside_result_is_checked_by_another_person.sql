-- MEDICURIA U1695 - takes V1695 back. Run by a person, never by the migrator. No data is lost; the check is gone.
-- The migrator's list (medicuria_migrator.applied) still names V1695 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
DROP TRIGGER lab_sendout_events_another_person ON lab_sendout_events;
DROP FUNCTION lab_sendout_events_another_person();
COMMIT;
