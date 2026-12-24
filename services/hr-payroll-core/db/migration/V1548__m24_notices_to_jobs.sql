-- MEDICURIA M24 V1548: a notice can also go to everybody who holds a job, not only to one person.
-- When somebody asks for something, the people who may decide it are told; when a transfer is applied, the administrators are asked to check the
-- person's job. HR knows no rights of other people, so it names the job and the notification service finds who holds it now.
-- Additive: the person may be empty when a job is named; exactly one of the two is given. Row-level security and grants of V1547 stay.
BEGIN;
ALTER TABLE medicuria_hr.decision_notices ALTER COLUMN recipient DROP NOT NULL;
ALTER TABLE medicuria_hr.decision_notices
 ADD COLUMN recipient_job varchar(48) CHECK(recipient_job ~ '^JOB_[A-Z0-9_]{2,44}$'),
 ADD CONSTRAINT decision_notices_one_receiver CHECK(num_nonnulls(recipient,recipient_job)=1);
COMMENT ON COLUMN medicuria_hr.decision_notices.decided_by IS 'Sign-in account of the person whose step wrote the notice: who decided, or who asked.';
COMMIT;
