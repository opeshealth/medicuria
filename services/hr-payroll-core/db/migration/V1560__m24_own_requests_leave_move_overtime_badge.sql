-- M24 V1560 (additive): what a member of staff can ask about themselves grows with four kinds (owner request, 25 December 2026):
--  RESIGNATION  the last working day (work_date). Approved by Human Resources it opens the leaving case.
--  TRANSFER     another department and post (to_department_id, to_position_id) from a day (work_date). Approved, it becomes the dated change.
--  OVERTIME     hours worked beyond the roster (work_date, clock_in, clock_out). Payroll may enter it for somebody; the hours are then
--               recorded as attendance, which a reviewer still approves.
--  BADGE_NEW    a new card or badge.
-- The person asked and somebody else approved: these are the two people of the change, so no third one is needed. The change names the request
-- (self_request_id) and the database checks that it is really the person's own open request for exactly this change.
-- Never settings: nobody decides a request about themselves, also when somebody else entered it. Apply after V1553.
BEGIN;
ALTER TABLE medicuria_hr.staff_self_requests DROP CONSTRAINT staff_self_requests_kind_check;
ALTER TABLE medicuria_hr.staff_self_requests
 ADD COLUMN to_department_id uuid, ADD COLUMN to_position_id uuid,
 ADD CONSTRAINT staff_self_requests_kind_check CHECK(kind IN ('CARD_LOST','ATTENDANCE_CORRECTION','PAY_QUERY','RESIGNATION','TRANSFER','OVERTIME','BADGE_NEW')),
 ADD CONSTRAINT staff_self_requests_target CHECK((kind='TRANSFER')=(to_department_id IS NOT NULL) AND (kind='TRANSFER')=(to_position_id IS NOT NULL)),
 ADD CONSTRAINT staff_self_requests_day CHECK(kind NOT IN ('RESIGNATION','TRANSFER','OVERTIME') OR work_date IS NOT NULL),
 ADD CONSTRAINT staff_self_requests_hours CHECK(kind<>'OVERTIME' OR (clock_in IS NOT NULL AND clock_out IS NOT NULL AND clock_in<>clock_out)),
 ADD CONSTRAINT staff_self_requests_scope UNIQUE(cell_id,facility_id,id),
 ADD CONSTRAINT staff_self_requests_department FOREIGN KEY(cell_id,facility_id,to_department_id) REFERENCES medicuria_hr.departments(cell_id,facility_id,id),
 ADD CONSTRAINT staff_self_requests_position FOREIGN KEY(cell_id,facility_id,to_position_id) REFERENCES medicuria_hr.positions(cell_id,facility_id,id);
-- One open request of these kinds for each person: a second one would only wait beside the first.
CREATE UNIQUE INDEX staff_self_requests_one_open ON medicuria_hr.staff_self_requests(cell_id,facility_id,staff_id,kind) WHERE status='SUBMITTED' AND kind IN ('RESIGNATION','TRANSFER','BADGE_NEW');

CREATE INDEX staff_self_requests_department_fk ON medicuria_hr.staff_self_requests(cell_id,facility_id,to_department_id) WHERE to_department_id IS NOT NULL;
CREATE INDEX staff_self_requests_position_fk ON medicuria_hr.staff_self_requests(cell_id,facility_id,to_position_id) WHERE to_position_id IS NOT NULL;

CREATE OR REPLACE FUNCTION medicuria_hr.protect_self_request() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' OR OLD.status<>'SUBMITTED' OR NEW.staff_id<>OLD.staff_id OR NEW.kind<>OLD.kind OR NEW.reason<>OLD.reason
    OR NEW.requested_by<>OLD.requested_by OR NEW.work_date IS DISTINCT FROM OLD.work_date OR NEW.clock_in IS DISTINCT FROM OLD.clock_in
    OR NEW.clock_out IS DISTINCT FROM OLD.clock_out OR NEW.to_department_id IS DISTINCT FROM OLD.to_department_id OR NEW.to_position_id IS DISTINCT FROM OLD.to_position_id
 THEN RAISE EXCEPTION 'm24_immutable_record: a decided self-service request is never changed or deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
-- Overtime can be entered by payroll for somebody, so the asker is no longer always the person: the person is compared as well (V1543).
CREATE TRIGGER staff_self_requests_decider_not_subject BEFORE UPDATE ON medicuria_hr.staff_self_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.refuse_decider_is_subject('decided_by');

ALTER TABLE medicuria_hr.staff_changes ADD COLUMN self_request_id uuid,
 ADD CONSTRAINT change_own_request FOREIGN KEY(cell_id,facility_id,self_request_id) REFERENCES medicuria_hr.staff_self_requests(cell_id,facility_id,id);
CREATE UNIQUE INDEX staff_changes_own_request ON medicuria_hr.staff_changes(cell_id,facility_id,self_request_id) WHERE self_request_id IS NOT NULL;
ALTER TABLE medicuria_hr.staff_changes DROP CONSTRAINT change_decided;
ALTER TABLE medicuria_hr.staff_changes ADD CONSTRAINT change_decided
 CHECK((status='REQUESTED')=(decided_by IS NULL) OR (single_person_allowed AND decided_by IS NULL AND (kind='TERMINATE' OR (kind='TRANSFER' AND self_request_id IS NOT NULL))));

-- V1539's rule, with the person's own request as the other way to need no further person.
CREATE OR REPLACE FUNCTION medicuria_hr.leaving_guard_change() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE needs text; asked boolean := false;
BEGIN
 IF NEW.kind<>'TERMINATE' AND NEW.single_person_allowed AND NOT (NEW.kind='TRANSFER' AND NEW.self_request_id IS NOT NULL) THEN
  RAISE EXCEPTION 'm24_leaving: only a leaving may be decided by one person' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF current_user<>'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.self_request_id IS DISTINCT FROM OLD.self_request_id OR (NEW.single_person_allowed IS DISTINCT FROM OLD.single_person_allowed) THEN
   RAISE EXCEPTION 'm24_immutable_record: the approval rule is stamped once' USING ERRCODE='integrity_constraint_violation'; END IF;
 ELSIF NEW.self_request_id IS NOT NULL THEN
  -- Asked by the person, from their own sign-in, still open, for exactly this day and post, and carried out by somebody else.
  asked := EXISTS(SELECT 1 FROM medicuria_hr.staff_self_requests q JOIN medicuria_hr.staff s ON s.id=q.staff_id
   WHERE q.id=NEW.self_request_id AND q.staff_id=NEW.staff_id AND q.status='SUBMITTED' AND q.requested_by=s.user_ref AND q.requested_by<>NEW.requested_by
    AND q.work_date=NEW.effective_date AND ((NEW.kind='TERMINATE' AND q.kind='RESIGNATION')
     OR (NEW.kind='TRANSFER' AND q.kind='TRANSFER' AND q.to_department_id=NEW.to_department_id AND q.to_position_id=NEW.to_position_id)));
  IF NOT asked THEN RAISE EXCEPTION 'm24_own_request: this is not the person''s own open request for this change' USING ERRCODE='integrity_constraint_violation'; END IF;
 END IF;
 IF NEW.kind<>'TERMINATE' THEN
  IF TG_OP='INSERT' THEN NEW.single_person_allowed := asked; END IF;
  RETURN NEW;
 END IF;
 IF medicuria_hr.leaving_is_own(NEW.staff_id) THEN
  RAISE EXCEPTION 'm24_decider_is_subject: nobody records or decides their own leaving' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT f.value::text INTO needs FROM medicuria_hr.facility_settings f WHERE f.setting_key='leaving_second_person_required';
  NEW.single_person_allowed := asked OR COALESCE(needs,'1')='0';
 END IF;
 RETURN NEW;
END $t$;

-- V1551's list of work: a transfer the person asked for has no separate decider; whoever approved the request carries it out.
CREATE OR REPLACE FUNCTION medicuria_hr.leaving_work(p_limit int) RETURNS TABLE(cell_id uuid,facility_id uuid,work text,id uuid,on_behalf_of uuid)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $f$
 (SELECT c.cell_id,c.facility_id,'PLAN',c.id,COALESCE(c.decided_by,c.recorded_by) FROM medicuria_hr.leaving_cases c
   WHERE c.status='APPROVED' AND c.access_ends_at IS NULL ORDER BY c.recorded_at LIMIT p_limit)
 UNION ALL
 (SELECT c.cell_id,c.facility_id,'END',c.id,COALESCE(c.decided_by,c.recorded_by) FROM medicuria_hr.leaving_cases c JOIN medicuria_hr.staff_changes h ON h.id=c.change_id
   WHERE c.status='APPROVED' AND h.status='SCHEDULED' AND c.employment_ends_at<=clock_timestamp() ORDER BY c.employment_ends_at LIMIT p_limit)
 UNION ALL
 (SELECT h.cell_id,h.facility_id,'CHANGE',h.id,COALESCE(h.decided_by,h.requested_by) FROM medicuria_hr.staff_changes h
   WHERE h.status='SCHEDULED' AND h.kind<>'TERMINATE' AND (h.decided_by IS NOT NULL OR h.single_person_allowed) AND h.effective_date<=(clock_timestamp()+interval '14 hours')::date ORDER BY h.effective_date DESC,h.id LIMIT p_limit)
 UNION ALL
 (SELECT o.cell_id,o.facility_id,'SEND',o.id,o.authorised_by FROM medicuria_hr.leaving_access_orders o
   WHERE o.state='WAITING' AND o.due_at<=clock_timestamp() AND o.next_attempt_at<=clock_timestamp() ORDER BY (o.action='REOPEN'),o.next_attempt_at LIMIT p_limit)
 UNION ALL
 -- An access is asked back only after the suspension before it was answered.
 (SELECT o.cell_id,o.facility_id,'ACCESS',o.id,o.authorised_by FROM medicuria_hr.staff_access_orders o
   WHERE o.state='WAITING' AND o.next_attempt_at<=clock_timestamp() AND (o.action='SUSPEND' OR NOT EXISTS(SELECT 1 FROM medicuria_hr.staff_access_orders e
     WHERE e.staff_id=o.staff_id AND e.action='SUSPEND' AND e.state='WAITING')) ORDER BY (o.action='REOPEN'),o.next_attempt_at LIMIT p_limit)
$f$;
COMMIT;
