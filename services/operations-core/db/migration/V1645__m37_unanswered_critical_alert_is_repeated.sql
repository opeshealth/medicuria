-- MEDICURIA V1645 (M37, additive): a critical alert nobody acknowledged is called again until somebody does.
--  * notification_jobs.last_called_at and call_count: when the alert was last repeated, and how often. The alert stays one message with one
--    acknowledgement; nothing is sent twice. Every repeat has its audit record (M37_CALLED_AGAIN), written by the service in the same transaction.
--  * notification_settings.critical_repeat_minutes: the hospital's interval, 5 to 60 minutes, default 10. Changes are audited by the V194 trigger.
--  * m37_sweep_scopes also names facilities with an unanswered internal message, so the sweep runs there. As before it returns ids only.
--  * Alerts delivered more than a day before this file and never repeated stay quiet: old ones do not all ring at once after the update.
-- The earlier service keeps working and does not read the new columns. Needs V194 and V1278.
BEGIN;
ALTER TABLE medicuria_operations.notification_jobs
 ADD COLUMN last_called_at timestamptz,
 ADD COLUMN call_count integer NOT NULL DEFAULT 0 CHECK(call_count>=0);
ALTER TABLE medicuria_operations.notification_settings
 ADD COLUMN critical_repeat_minutes integer NOT NULL DEFAULT 10 CHECK(critical_repeat_minutes BETWEEN 5 AND 60);
CREATE OR REPLACE FUNCTION medicuria_operations.m37_sweep_scopes() RETURNS TABLE(cell_id uuid,facility_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $f$
 SELECT DISTINCT j.cell_id,j.facility_id FROM medicuria_operations.notification_jobs j
 WHERE (j.state='DELIVERED' AND j.ack_deadline_at<clock_timestamp()) OR (j.state='DEAD_LETTERED' AND j.escalated_at IS NULL)
  OR (j.channel<>'internal' AND j.local_escalated_at IS NULL AND j.state IN('QUEUED','FAILED','RETRYING','SENT','DEAD_LETTERED'))
  -- An internal message nobody acknowledged: the sweep looks whether it is critical and due (5 minutes is the shortest interval).
  OR (j.channel='internal' AND j.state IN('DELIVERED','ESCALATED') AND COALESCE(j.last_called_at,j.delivered_at)<clock_timestamp()-interval '5 minutes'
   AND (j.last_called_at IS NOT NULL OR j.delivered_at>clock_timestamp()-interval '1 day'))
$f$;
COMMIT;
