-- MEDICURIA U1611 - takes V1611 back. Run by a person, never by the migrator, and only right before V1590 is taken back: without V1611 a backup cannot be restored.
-- The migrator's list (medicuria_migrator.applied) still names V1611 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout = '10s';
ALTER FUNCTION clinical_workflow_rule_protected(text) RESET search_path;
ALTER FUNCTION clinical_second_person_flag(text) RESET search_path;
ALTER FUNCTION clinical_second_person_flags() RESET search_path;
COMMIT;
