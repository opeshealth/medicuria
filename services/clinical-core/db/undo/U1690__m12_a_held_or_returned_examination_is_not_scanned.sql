-- MEDICURIA U1690 - takes V1690 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again. No row is changed.
-- The migrator's list (medicuria_migrator.applied) still names V1690 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
DROP TRIGGER imaging_arrival_screenings_cleared ON imaging_arrival_screenings;
DROP FUNCTION imaging_arrival_screenings_cleared_guard();
DROP TRIGGER imaging_requests_returned_order_waits ON imaging_requests;
DROP FUNCTION imaging_returned_order_waits_guard();
COMMIT;
