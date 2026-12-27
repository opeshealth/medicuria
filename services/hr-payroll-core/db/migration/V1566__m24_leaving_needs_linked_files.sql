-- M24 V1566: a leaving decided by one person (leaving_second_person_required = 0) needs a linked account on both staff files, as V1563 asks for the other
-- changes. Without one nobody can tell whether it is their own leaving: the request then waits for a second person, and nothing is refused.
-- A person's own resignation (V1560) keeps its rule: the person asked and somebody else approves. Apply after V1563. Undo: U1566.
BEGIN;
SET LOCAL lock_timeout='15s';
CREATE OR REPLACE FUNCTION medicuria_hr.leaving_guard_change() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE needs text; asked boolean := false;
BEGIN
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
  IF TG_OP='INSERT' THEN
   SELECT f.value #>> '{}' INTO needs FROM medicuria_hr.facility_settings f WHERE f.cell_id=NEW.cell_id AND f.facility_id=NEW.facility_id AND f.setting_key=
    CASE WHEN NEW.kind='TRANSFER' THEN 'transfer_second_person_required' WHEN NEW.kind IN ('SUSPEND','REINSTATE') THEN 'suspension_second_person_required' ELSE 'start_work_second_person_required' END;
   NEW.single_person_allowed := asked OR COALESCE(needs,'1')='0';
  ELSIF OLD.decided_by IS NULL AND NEW.decided_by IS NOT NULL AND medicuria_hr.leaving_is_own(NEW.staff_id) THEN
   RAISE EXCEPTION 'm24_decider_is_subject: nobody decides a change of their own employment' USING ERRCODE='integrity_constraint_violation';
  ELSIF OLD.decided_by IS NULL AND NEW.decided_by=NEW.requested_by AND NOT medicuria_hr.one_person_may_decide(NEW.staff_id) THEN
   RAISE EXCEPTION 'm24_second_person: without a linked account on both files a second person decides' USING ERRCODE='integrity_constraint_violation';
  END IF;
  RETURN NEW;
 END IF;
 IF medicuria_hr.leaving_is_own(NEW.staff_id) THEN
  RAISE EXCEPTION 'm24_decider_is_subject: nobody records or decides their own leaving' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT f.value::text INTO needs FROM medicuria_hr.facility_settings f WHERE f.setting_key='leaving_second_person_required';
  NEW.single_person_allowed := asked OR (COALESCE(needs,'1')='0' AND medicuria_hr.one_person_may_decide(NEW.staff_id));
 ELSIF OLD.status='REQUESTED' AND NEW.status='SCHEDULED' AND NEW.decided_by IS NULL AND NEW.self_request_id IS NULL AND NOT medicuria_hr.one_person_may_decide(NEW.staff_id) THEN
  RAISE EXCEPTION 'm24_second_person: without a linked account on both files a second person decides a leaving' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
COMMIT;
