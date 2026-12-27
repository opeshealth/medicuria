-- MEDICURIA U1670 (operations-core) - takes V1670 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- The service still refuses the author. Lost: who put each version in use; the texts themselves stay.
-- The migrator's list (medicuria_migrator.applied) still names V1670 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
DROP TRIGGER notification_template_other_person ON medicuria_operations.notification_templates;
DROP FUNCTION medicuria_operations.notification_template_other_person();
ALTER TABLE medicuria_operations.notification_templates DROP COLUMN activated_by;
COMMIT;
