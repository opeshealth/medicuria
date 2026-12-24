-- MEDICURIA V1333 (M37, additive): urgent alerts find people by the job they hold and the rota HR published, and an unanswered one calls a second time.
--  * notification_settings.role_jobs: for each alert role, the jobs that answer it, where the hospital differs from the installed list (service code).
--    {} = the installed list. With no route for a role, the holders of these jobs who are on HR's published rota receive the message; when the rota names
--    none of them, every holder does, so that an alert always reaches somebody.
--  * notification_settings.escalation_jobs: the jobs told as well when nobody has answered a CRITICAL message in time (default: doctors and the medical
--    director). Everybody already told keeps the message.
-- Both are changed on the notification settings page and audited by the V194 trigger. The previous version ignores the new columns.
BEGIN;
ALTER TABLE medicuria_operations.notification_settings
 ADD COLUMN role_jobs jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(role_jobs)='object' AND length(role_jobs::text)<=4000),
 ADD COLUMN escalation_jobs text[] NOT NULL DEFAULT ARRAY['JOB_DOCTOR','JOB_MEDICAL_DIRECTOR']
  CHECK(cardinality(escalation_jobs) BETWEEN 1 AND 10 AND array_position(escalation_jobs,NULL) IS NULL
   AND array_to_string(escalation_jobs,',') ~ '^[A-Z][A-Z0-9_]{2,47}(,[A-Z][A-Z0-9_]{2,47})*$');
COMMIT;
