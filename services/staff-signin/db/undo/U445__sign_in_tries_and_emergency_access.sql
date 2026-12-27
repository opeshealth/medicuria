-- Takes V445 back. The tries are again the number the server was installed with; the identity database keeps the jobs and hours it last received.
BEGIN;
ALTER TABLE medicuria_signin.admin_settings DROP COLUMN sign_in_tries_per_minute,DROP COLUMN emergency_access_jobs,DROP COLUMN emergency_review_hours;
COMMIT;
