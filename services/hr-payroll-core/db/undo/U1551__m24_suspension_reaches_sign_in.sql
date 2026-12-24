-- Undo of V1551. Put the earlier HR service back first. Refused while an order still waits: that suspension would never reach the sign-in.
BEGIN;
DO $c$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_hr.staff_access_orders WHERE state='WAITING') THEN RAISE EXCEPTION 'V1551: access orders are still waiting'; END IF;
END $c$;
CREATE OR REPLACE FUNCTION medicuria_hr.leaving_work(p_limit int) RETURNS TABLE(cell_id uuid,facility_id uuid,work text,id uuid,on_behalf_of uuid)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $f$
 (SELECT c.cell_id,c.facility_id,'PLAN',c.id,COALESCE(c.decided_by,c.recorded_by) FROM medicuria_hr.leaving_cases c
   WHERE c.status='APPROVED' AND c.access_ends_at IS NULL ORDER BY c.recorded_at LIMIT p_limit)
 UNION ALL
 (SELECT c.cell_id,c.facility_id,'END',c.id,COALESCE(c.decided_by,c.recorded_by) FROM medicuria_hr.leaving_cases c JOIN medicuria_hr.staff_changes h ON h.id=c.change_id
   WHERE c.status='APPROVED' AND h.status='SCHEDULED' AND c.employment_ends_at<=clock_timestamp() ORDER BY c.employment_ends_at LIMIT p_limit)
 UNION ALL
 (SELECT o.cell_id,o.facility_id,'SEND',o.id,o.authorised_by FROM medicuria_hr.leaving_access_orders o
   WHERE o.state='WAITING' AND o.due_at<=clock_timestamp() AND o.next_attempt_at<=clock_timestamp() ORDER BY (o.action='REOPEN'),o.next_attempt_at LIMIT p_limit)
$f$;
DROP TABLE medicuria_hr.staff_access_orders;
DROP FUNCTION medicuria_hr.access_order_guard();
COMMIT;
