-- M24 V1551 (additive): a suspension approved in HR reaches the sign-in, and approved changes are applied on their day.
-- staff_access_orders: the hand-off to the sign-in service (SUSPEND, or REOPEN when the suspension ends). The row id is the command id of every
-- try, as for the orders of people who leave (V1539). REOPEN is a proposal that a second person approves in Administration.
-- People suspended before this file get no order: whether their access is still open is for the administrator to look at.
BEGIN;
CREATE TABLE medicuria_hr.staff_access_orders(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, change_id uuid NOT NULL, staff_id uuid NOT NULL,
 action varchar(8) NOT NULL CHECK(action IN ('SUSPEND','REOPEN')),
 authorised_by uuid NOT NULL, ordered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 state varchar(10) NOT NULL DEFAULT 'WAITING' CHECK(state IN ('WAITING','CONFIRMED','WITHDRAWN')),
 attempts int NOT NULL DEFAULT 0 CHECK(attempts>=0), next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 last_error varchar(60), result varchar(20), confirmed_at timestamptz,
 UNIQUE(cell_id,facility_id,id), UNIQUE(cell_id,facility_id,change_id),
 FOREIGN KEY(cell_id,facility_id,change_id) REFERENCES medicuria_hr.staff_changes(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 CONSTRAINT access_order_confirmed CHECK((state='CONFIRMED')=(confirmed_at IS NOT NULL) AND (confirmed_at IS NULL)=(result IS NULL)));
CREATE INDEX staff_access_orders_staff ON medicuria_hr.staff_access_orders(cell_id,facility_id,staff_id,ordered_at DESC);
CREATE INDEX staff_access_orders_waiting ON medicuria_hr.staff_access_orders(next_attempt_at) WHERE state='WAITING';

CREATE FUNCTION medicuria_hr.access_order_guard() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: access orders are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF current_user<>'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 IF medicuria_hr.leaving_is_own(NEW.staff_id) THEN
  RAISE EXCEPTION 'm24_decider_is_subject: nobody changes their own access' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.authorised_by IS DISTINCT FROM medicuria_hr.session_actor() THEN RAISE EXCEPTION 'm24_maker_checker: authorised_by must be the authenticated actor' USING ERRCODE='integrity_constraint_violation'; END IF;
 ELSIF OLD.state<>'WAITING' OR (NEW.id,NEW.change_id,NEW.staff_id,NEW.action,NEW.authorised_by,NEW.ordered_at) IS DISTINCT FROM (OLD.id,OLD.change_id,OLD.staff_id,OLD.action,OLD.authorised_by,OLD.ordered_at) THEN
  RAISE EXCEPTION 'm24_immutable_record: an answered access order does not change' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.access_order_guard() FROM PUBLIC;
CREATE TRIGGER staff_access_orders_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.staff_access_orders FOR EACH ROW EXECUTE FUNCTION medicuria_hr.access_order_guard();

ALTER TABLE medicuria_hr.staff_access_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.staff_access_orders FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_hr.staff_access_orders FROM PUBLIC;
CREATE POLICY hr_scoped_access ON medicuria_hr.staff_access_orders FOR ALL TO medicuria_hr_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_hr.staff_access_orders TO medicuria_hr_runtime;

-- V1539's list of work, with two more kinds: ACCESS, an order above is due; CHANGE, an approved change whose day has come (the service
-- compares the day in the hospital's time zone again, so one day early here is harmless).
CREATE OR REPLACE FUNCTION medicuria_hr.leaving_work(p_limit int) RETURNS TABLE(cell_id uuid,facility_id uuid,work text,id uuid,on_behalf_of uuid)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $f$
 (SELECT c.cell_id,c.facility_id,'PLAN',c.id,COALESCE(c.decided_by,c.recorded_by) FROM medicuria_hr.leaving_cases c
   WHERE c.status='APPROVED' AND c.access_ends_at IS NULL ORDER BY c.recorded_at LIMIT p_limit)
 UNION ALL
 (SELECT c.cell_id,c.facility_id,'END',c.id,COALESCE(c.decided_by,c.recorded_by) FROM medicuria_hr.leaving_cases c JOIN medicuria_hr.staff_changes h ON h.id=c.change_id
   WHERE c.status='APPROVED' AND h.status='SCHEDULED' AND c.employment_ends_at<=clock_timestamp() ORDER BY c.employment_ends_at LIMIT p_limit)
 UNION ALL
 (SELECT h.cell_id,h.facility_id,'CHANGE',h.id,h.decided_by FROM medicuria_hr.staff_changes h
   WHERE h.status='SCHEDULED' AND h.kind<>'TERMINATE' AND h.decided_by IS NOT NULL AND h.effective_date<=(clock_timestamp()+interval '14 hours')::date ORDER BY h.effective_date DESC,h.id LIMIT p_limit)
 UNION ALL
 (SELECT o.cell_id,o.facility_id,'SEND',o.id,o.authorised_by FROM medicuria_hr.leaving_access_orders o
   WHERE o.state='WAITING' AND o.due_at<=clock_timestamp() AND o.next_attempt_at<=clock_timestamp() ORDER BY (o.action='REOPEN'),o.next_attempt_at LIMIT p_limit)
 UNION ALL
 -- An access is asked back only after the suspension before it was answered.
 (SELECT o.cell_id,o.facility_id,'ACCESS',o.id,o.authorised_by FROM medicuria_hr.staff_access_orders o
   WHERE o.state='WAITING' AND o.next_attempt_at<=clock_timestamp() AND (o.action='SUSPEND' OR NOT EXISTS(SELECT 1 FROM medicuria_hr.staff_access_orders e
     WHERE e.staff_id=o.staff_id AND e.action='SUSPEND' AND e.state='WAITING')) ORDER BY (o.action='REOPEN'),o.next_attempt_at LIMIT p_limit)
$f$;
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_hr_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_hr_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
