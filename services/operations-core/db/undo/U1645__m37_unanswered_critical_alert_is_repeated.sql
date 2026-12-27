-- MEDICURIA U1645 (operations-core) - takes V1645 back: the function of V194 again, without the new columns. Run by a person, never by the migrator, and
-- only after the earlier operations-core runs again. Lost with it: when alerts were repeated (the audit records stay) and the chosen interval.
-- The migrator's list (medicuria_migrator.applied) still names V1645 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_operations.m37_sweep_scopes() RETURNS TABLE(cell_id uuid,facility_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $f$
 SELECT DISTINCT j.cell_id,j.facility_id FROM medicuria_operations.notification_jobs j
 WHERE (j.state='DELIVERED' AND j.ack_deadline_at<clock_timestamp()) OR (j.state='DEAD_LETTERED' AND j.escalated_at IS NULL)
  OR (j.channel<>'internal' AND j.local_escalated_at IS NULL AND j.state IN('QUEUED','FAILED','RETRYING','SENT','DEAD_LETTERED'))
$f$;
ALTER TABLE medicuria_operations.notification_settings DROP COLUMN critical_repeat_minutes;
ALTER TABLE medicuria_operations.notification_jobs DROP COLUMN call_count,DROP COLUMN last_called_at;
COMMIT;
