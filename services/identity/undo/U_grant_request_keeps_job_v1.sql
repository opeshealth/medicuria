-- Takes grant_request_keeps_job_v1.sql back. An approved request then replaces the rights of the person's job again.
BEGIN;
DROP TRIGGER IF EXISTS grant_request_keeps_job ON medicuria_identity.grant_requests;
DROP FUNCTION IF EXISTS medicuria_identity.grant_request_keeps_job();
COMMIT;
