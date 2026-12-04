-- V212 - M37 scope discovery for the scheduled delivery worker. Additive, M37-owned. Apply after V211.
-- The worker is not bound to one facility. It learns WHICH facilities have a message that is due for delivery through this function only (ids, no message
-- data), as V194 does for the escalation sweep. Delivery itself runs per facility under FORCE RLS as the restricted runtime role.
BEGIN;
CREATE FUNCTION medicuria_operations.m37_dispatch_scopes() RETURNS TABLE(cell_id uuid,facility_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $f$
 SELECT DISTINCT j.cell_id,j.facility_id FROM medicuria_operations.notification_jobs j
 WHERE j.state IN('QUEUED','FAILED','RETRYING') AND j.delivery_attempts<20
  AND (j.next_attempt_at IS NULL OR j.next_attempt_at<=clock_timestamp()) AND (j.lease_until IS NULL OR j.lease_until<clock_timestamp())
$f$;
REVOKE ALL ON FUNCTION medicuria_operations.m37_dispatch_scopes() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.m37_dispatch_scopes() TO medicuria_operations_runtime;
COMMIT;
