-- Undo of V1548. Put the earlier service back first. Notices to a job cannot be kept without the column; the requests themselves stay and are
-- still listed on their pages.
BEGIN;
DELETE FROM medicuria_hr.decision_notices WHERE recipient IS NULL;
ALTER TABLE medicuria_hr.decision_notices DROP CONSTRAINT decision_notices_one_receiver, DROP COLUMN recipient_job;
ALTER TABLE medicuria_hr.decision_notices ALTER COLUMN recipient SET NOT NULL;
COMMENT ON COLUMN medicuria_hr.decision_notices.decided_by IS NULL;
COMMIT;
