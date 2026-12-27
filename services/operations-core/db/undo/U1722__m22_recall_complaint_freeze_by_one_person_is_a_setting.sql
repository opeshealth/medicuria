-- MEDICURIA U1722 (operations-core) - takes V1722 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Afterwards another person decides in every case again. Lost: the stamps; the records and their audit records stay.
-- NOT VALID: finished records one person decided while the setting allowed it are kept as they are; every new or changed row is checked.
-- The migrator's list (medicuria_migrator.applied) still names V1722 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
DROP TRIGGER a_stock_recall_person_rule ON medicuria_operations.stock_recalls;
DROP FUNCTION medicuria_operations.stock_recall_person_rule();
DROP TRIGGER a_stock_complaint_person_rule ON medicuria_operations.stock_quality_complaints;
DROP FUNCTION medicuria_operations.stock_complaint_person_rule();
DROP TRIGGER a_stock_freeze_person_rule ON medicuria_operations.stock_count_freezes;
DROP FUNCTION medicuria_operations.stock_freeze_person_rule();
ALTER TABLE medicuria_operations.stock_recalls
 DROP CONSTRAINT stock_recalls_other_person,
 DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.stock_quality_complaints
 DROP CONSTRAINT stock_quality_complaints_closed;
ALTER TABLE medicuria_operations.stock_quality_complaints
 ADD CONSTRAINT stock_quality_complaints_check CHECK(status<>'CLOSED' OR (closed_by IS NOT NULL AND closed_at IS NOT NULL AND closed_by<>created_by)) NOT VALID,
 DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.stock_count_freezes
 DROP CONSTRAINT stock_count_freezes_ended;
ALTER TABLE medicuria_operations.stock_count_freezes
 ADD CONSTRAINT stock_count_freezes_check CHECK((ended_by IS NULL AND ended_at IS NULL)
  OR (ended_by IS NOT NULL AND ended_at IS NOT NULL AND ended_by<>started_by)) NOT VALID,
 DROP COLUMN single_person_allowed;
COMMIT;
