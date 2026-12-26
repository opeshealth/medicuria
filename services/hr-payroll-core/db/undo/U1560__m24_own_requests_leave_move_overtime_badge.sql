-- Undo of V1560. Put the earlier service back first. Refuses while a request of the new kinds exists: nothing is thrown away.
BEGIN;
-- A login that row-level security applies to stops here with an error, instead of finding no request and dropping the columns.
SET LOCAL row_security = off;
DO $c$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_hr.staff_self_requests WHERE kind IN ('RESIGNATION','TRANSFER','OVERTIME','BADGE_NEW'))
  OR EXISTS(SELECT 1 FROM medicuria_hr.staff_changes WHERE self_request_id IS NOT NULL) THEN RAISE EXCEPTION 'staff asked with the new kinds: keep V1560'; END IF;
END $c$;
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
CREATE OR REPLACE FUNCTION medicuria_hr.leaving_guard_change() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE needs text;
BEGIN
 IF NEW.kind<>'TERMINATE' THEN
  IF NEW.single_person_allowed THEN RAISE EXCEPTION 'm24_leaving: only a leaving may be decided by one person' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF current_user<>'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 IF medicuria_hr.leaving_is_own(NEW.staff_id) THEN
  RAISE EXCEPTION 'm24_decider_is_subject: nobody records or decides their own leaving' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT f.value::text INTO needs FROM medicuria_hr.facility_settings f WHERE f.setting_key='leaving_second_person_required';
  NEW.single_person_allowed := COALESCE(needs,'1')='0';
 ELSIF NEW.single_person_allowed IS DISTINCT FROM OLD.single_person_allowed THEN
  RAISE EXCEPTION 'm24_immutable_record: the approval rule is stamped once' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
ALTER TABLE medicuria_hr.staff_changes DROP CONSTRAINT change_decided;
ALTER TABLE medicuria_hr.staff_changes ADD CONSTRAINT change_decided
 CHECK((status='REQUESTED')=(decided_by IS NULL) OR (single_person_allowed AND kind='TERMINATE' AND decided_by IS NULL));
ALTER TABLE medicuria_hr.staff_changes DROP COLUMN self_request_id;
DROP TRIGGER staff_self_requests_decider_not_subject ON medicuria_hr.staff_self_requests;
CREATE OR REPLACE FUNCTION medicuria_hr.protect_self_request() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' OR OLD.status<>'SUBMITTED' OR NEW.staff_id<>OLD.staff_id OR NEW.kind<>OLD.kind OR NEW.reason<>OLD.reason
    OR NEW.requested_by<>OLD.requested_by OR NEW.work_date IS DISTINCT FROM OLD.work_date
 THEN RAISE EXCEPTION 'm24_immutable_record: a decided self-service request is never changed or deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
DROP INDEX medicuria_hr.staff_self_requests_one_open;
ALTER TABLE medicuria_hr.staff_self_requests DROP CONSTRAINT staff_self_requests_kind_check, DROP CONSTRAINT staff_self_requests_target, DROP CONSTRAINT staff_self_requests_day,
 DROP CONSTRAINT staff_self_requests_hours, DROP CONSTRAINT staff_self_requests_scope, DROP COLUMN to_department_id, DROP COLUMN to_position_id;
ALTER TABLE medicuria_hr.staff_self_requests ADD CONSTRAINT staff_self_requests_kind_check CHECK(kind IN ('CARD_LOST','ATTENDANCE_CORRECTION','PAY_QUERY'));
COMMIT;
