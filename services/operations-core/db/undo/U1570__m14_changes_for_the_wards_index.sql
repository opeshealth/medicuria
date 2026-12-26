-- MEDICURIA U1570 (operations-core) - takes V1570 back. Run by a person, never by the migrator. Nothing is lost: the question works without the index, only slower.
-- The migrator's list (medicuria_migrator.applied) still names V1570 afterwards: remove that line by hand, or it will not apply it again.
DROP INDEX medicuria_operations.m14_audit_ward_changes;
