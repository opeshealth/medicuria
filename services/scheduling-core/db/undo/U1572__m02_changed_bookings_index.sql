-- MEDICURIA U1572 (scheduling-core) - takes V1572 back. Nothing is lost, the question is only slower. Run by a person, never by the migrator.
-- The migrator's list (medicuria_migrator.applied) still names V1572 afterwards: remove that line by hand, or it will not apply it again.
DROP INDEX medicuria_schedule.m02_outbox_booking_changes;
