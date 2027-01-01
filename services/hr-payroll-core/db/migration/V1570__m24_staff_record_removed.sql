-- M24 V1570 (additive): a staff record made by mistake can be removed (owner, 28 December 2026).
-- A person with recorded work is never erased: they leave through the leaving case (V1539), and every record stays. A record that was a
-- mistake (a duplicate, the wrong person, a trial entry) and carries no recorded work is REMOVED: the row stays, with who, when and why,
-- and no list, picker, roster or count shows it any more. Its staff number and staff ID are never given to anybody else.
--  * staff.status gains REMOVED, with removed_at, removed_by and removal_reason.
--  * staff_recorded_work(staff): the groups of recorded work this service keeps for the person. The service asks it, and the trigger below
--    asks it again, so the rule cannot be passed by. What the sign-in service knows (whether the person ever signed in) is asked by the
--    service before it writes; the database cannot see it.
--  * staff_removal_requests: the proposal, when the hospital asks for a second person (setting staff_removal_second_person_required,
--    0 by default). The database reads the setting itself: with it on, a record is removed only by a person other than the one who asked.
--  * hr_removed_staff: a removed record is read only by a transaction that says so (medicuria.hr_removed = on): the removal itself and
--    the closing of its sign-in. Every other reading of this service leaves it out.
--  * staff_access_orders takes CLOSE without a dated change: the sign-in of the removed record is closed like that of a person who leaves.
-- Never a setting: nobody removes their own record, and a record with recorded work is not removed.
-- Apply before the HR service of the same release; the earlier service keeps working and never writes REMOVED. Undo: U1570.
BEGIN;
SET LOCAL lock_timeout='15s';

ALTER TABLE medicuria_hr.staff DROP CONSTRAINT staff_status_check;
ALTER TABLE medicuria_hr.staff ADD CONSTRAINT staff_status_check CHECK(status IN ('ONBOARDING','ACTIVE','SUSPENDED','TERMINATED','REMOVED'));
ALTER TABLE medicuria_hr.staff ADD COLUMN removed_at timestamptz, ADD COLUMN removed_by uuid,
 ADD COLUMN removal_reason varchar(500) CHECK(removal_reason IS NULL OR length(btrim(removal_reason))>=5);
ALTER TABLE medicuria_hr.staff ADD CONSTRAINT staff_removed_whole
 CHECK((status='REMOVED')=(removed_at IS NOT NULL) AND (removed_at IS NULL)=(removed_by IS NULL) AND (removed_at IS NULL)=(removal_reason IS NULL));
COMMENT ON COLUMN medicuria_hr.staff.removed_at IS 'When a record made by mistake was removed (status REMOVED). The row is kept; no list shows it';

CREATE TABLE medicuria_hr.staff_removal_requests(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, staff_id uuid NOT NULL,
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=5),
 status varchar(10) NOT NULL DEFAULT 'PROPOSED' CHECK(status IN ('PROPOSED','APPROVED','REFUSED')),
 requested_by uuid NOT NULL, requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid, decided_at timestamptz, decision_note varchar(300),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 CONSTRAINT staff_removal_decided CHECK((status='PROPOSED')=(decided_by IS NULL) AND (decided_by IS NULL)=(decided_at IS NULL)),
 CONSTRAINT staff_removal_checker_independent CHECK(decided_by IS NULL OR decided_by<>requested_by));
CREATE UNIQUE INDEX one_open_staff_removal ON medicuria_hr.staff_removal_requests(cell_id,facility_id,staff_id) WHERE status='PROPOSED';
CREATE INDEX staff_removal_requests_staff ON medicuria_hr.staff_removal_requests(cell_id,facility_id,staff_id,requested_at DESC);

-- The groups of recorded work, read with the caller's own rights inside its hospital. Empty: nothing recorded.
-- File contents written by Human Resources about the person (notes, attached file names, family, education, skills, earlier jobs, courses)
-- are not work. An active staff card and a request that still waits are named too: they are put right first.
CREATE FUNCTION medicuria_hr.staff_recorded_work(p_staff uuid) RETURNS text[] LANGUAGE sql STABLE SET search_path=pg_catalog AS $f$
 SELECT COALESCE(array_agg(g ORDER BY g),'{}'::text[]) FROM (
  SELECT 'EMPLOYMENT' AS g WHERE EXISTS(SELECT 1 FROM medicuria_hr.staff s WHERE s.id=p_staff AND s.status IN ('SUSPENDED','TERMINATED'))
   OR EXISTS(SELECT 1 FROM medicuria_hr.staff_changes c WHERE c.staff_id=p_staff AND c.status='APPLIED' AND c.kind<>'ACTIVATE')
   OR EXISTS(SELECT 1 FROM medicuria_hr.leaving_cases c WHERE c.staff_id=p_staff)
  UNION ALL SELECT 'OPEN_REQUEST' WHERE EXISTS(SELECT 1 FROM medicuria_hr.staff_changes c WHERE c.staff_id=p_staff AND c.status IN ('REQUESTED','SCHEDULED'))
  UNION ALL SELECT 'ACTED' WHERE EXISTS(SELECT 1 FROM medicuria_hr.staff s JOIN medicuria_hr.audit_events e ON e.actor_id=s.user_ref WHERE s.id=p_staff)
   OR EXISTS(SELECT 1 FROM medicuria_hr.staff_self_requests r WHERE r.staff_id=p_staff)
   OR EXISTS(SELECT 1 FROM medicuria_hr.staff_workspace_choices w WHERE w.staff_id=p_staff)
  UNION ALL SELECT 'ATTENDANCE' WHERE EXISTS(SELECT 1 FROM medicuria_hr.attendance_records a WHERE a.staff_id=p_staff)
   OR EXISTS(SELECT 1 FROM medicuria_hr.gate_visits v WHERE v.staff_id=p_staff)
  UNION ALL SELECT 'ROSTER' WHERE EXISTS(SELECT 1 FROM medicuria_hr.roster_shifts r WHERE r.staff_id=p_staff)
   OR EXISTS(SELECT 1 FROM medicuria_hr.roster_swap_requests r WHERE r.staff_id=p_staff OR r.colleague_staff_id=p_staff)
  UNION ALL SELECT 'LEAVE' WHERE EXISTS(SELECT 1 FROM medicuria_hr.leave_requests l WHERE l.staff_id=p_staff)
  UNION ALL SELECT 'PAY' WHERE EXISTS(SELECT 1 FROM medicuria_hr.payroll_lines l WHERE l.staff_id=p_staff)
   OR EXISTS(SELECT 1 FROM medicuria_hr.payment_instructions i WHERE i.staff_id=p_staff)
   OR EXISTS(SELECT 1 FROM medicuria_hr.pay_adjustments a WHERE a.staff_id=p_staff)
   OR EXISTS(SELECT 1 FROM medicuria_hr.pay_advances a WHERE a.staff_id=p_staff)
   OR EXISTS(SELECT 1 FROM medicuria_hr.final_settlements f WHERE f.staff_id=p_staff)
   OR EXISTS(SELECT 1 FROM medicuria_hr.part_month_pay p WHERE p.staff_id=p_staff)
   OR EXISTS(SELECT 1 FROM medicuria_hr.pay_questions q WHERE q.staff_id=p_staff)
  UNION ALL SELECT 'CONTRACT' WHERE EXISTS(SELECT 1 FROM medicuria_hr.contracts c WHERE c.staff_id=p_staff AND c.status IN ('ACTIVE','SUPERSEDED','ENDED'))
  UNION ALL SELECT 'DEPARTMENT_ROLE' WHERE EXISTS(SELECT 1 FROM medicuria_hr.department_head_changes h WHERE h.head_staff_id=p_staff AND h.status IN ('PROPOSED','APPLIED'))
   OR EXISTS(SELECT 1 FROM medicuria_hr.department_assistant_changes h WHERE h.assistant_staff_id=p_staff AND h.status IN ('PROPOSED','APPLIED'))
  UNION ALL SELECT 'RECORDS' WHERE EXISTS(SELECT 1 FROM medicuria_hr.staff_records r WHERE r.staff_id=p_staff
    AND r.kind NOT IN ('note','attachment','fam','edu','skill','past','course'))
  UNION ALL SELECT 'STAFF_CARD' WHERE EXISTS(SELECT 1 FROM medicuria_hr.staff_cards c WHERE c.staff_id=p_staff AND c.status='ACTIVE')
 ) x
$f$;
REVOKE ALL ON FUNCTION medicuria_hr.staff_recorded_work(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.staff_recorded_work(uuid) TO medicuria_hr_runtime;

-- The removal itself. The owner of the tables (a repair by hand, the tests) is not held by it.
CREATE FUNCTION medicuria_hr.staff_removal_guard() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE work text[]; two text;
BEGIN
 IF OLD.status='REMOVED' THEN
  IF current_user='medicuria_hr_runtime' THEN RAISE EXCEPTION 'm24_immutable_record: a removed staff record does not change' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.status<>'REMOVED' OR current_user<>'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 IF NEW.removed_by IS DISTINCT FROM medicuria_hr.session_actor() THEN
  RAISE EXCEPTION 'm24_maker_checker: removed_by must be the authenticated actor' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.user_ref IS NOT NULL AND OLD.user_ref=medicuria_hr.session_actor() THEN
  RAISE EXCEPTION 'm24_decider_is_subject: nobody removes their own staff record' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (NEW.id,NEW.staff_number,NEW.given_name,NEW.family_name,NEW.department_id,NEW.position_id,NEW.user_ref,NEW.hire_date,NEW.termination_date)
    IS DISTINCT FROM (OLD.id,OLD.staff_number,OLD.given_name,OLD.family_name,OLD.department_id,OLD.position_id,OLD.user_ref,OLD.hire_date,OLD.termination_date) THEN
  RAISE EXCEPTION 'm24_immutable_record: a removal changes nothing else of the record' USING ERRCODE='integrity_constraint_violation'; END IF;
 work := medicuria_hr.staff_recorded_work(OLD.id);
 IF cardinality(work)>0 THEN
  RAISE EXCEPTION 'm24_staff_has_recorded_work: % (the person leaves through a leaving case)',array_to_string(work,',') USING ERRCODE='integrity_constraint_violation'; END IF;
 SELECT btrim(f.value::text,'"') INTO two FROM medicuria_hr.facility_settings f WHERE f.setting_key='staff_removal_second_person_required';
 IF COALESCE(two,'0') NOT IN ('0','false') AND NOT EXISTS(SELECT 1 FROM medicuria_hr.staff_removal_requests r
   WHERE r.staff_id=OLD.id AND r.status='APPROVED' AND r.decided_by=NEW.removed_by AND r.requested_by<>r.decided_by) THEN
  RAISE EXCEPTION 'm24_maker_checker: this hospital asks for a second person to remove a staff record' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.staff_removal_guard() FROM PUBLIC;
CREATE TRIGGER staff_removal_guard BEFORE UPDATE ON medicuria_hr.staff FOR EACH ROW EXECUTE FUNCTION medicuria_hr.staff_removal_guard();

CREATE FUNCTION medicuria_hr.staff_removal_request_guard() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: removal requests are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF current_user<>'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 IF medicuria_hr.leaving_is_own(NEW.staff_id) THEN
  RAISE EXCEPTION 'm24_decider_is_subject: nobody asks for or decides the removal of their own staff record' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'PROPOSED' OR NEW.requested_by IS DISTINCT FROM medicuria_hr.session_actor() THEN
   RAISE EXCEPTION 'm24_maker_checker: a removal request starts PROPOSED, by the authenticated actor' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.status<>'PROPOSED' OR NEW.status NOT IN ('APPROVED','REFUSED')
    OR (NEW.id,NEW.staff_id,NEW.reason,NEW.requested_by,NEW.requested_at) IS DISTINCT FROM (OLD.id,OLD.staff_id,OLD.reason,OLD.requested_by,OLD.requested_at) THEN
  RAISE EXCEPTION 'm24_immutable_record: a removal request is decided once' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.decided_by IS DISTINCT FROM medicuria_hr.session_actor() THEN
  RAISE EXCEPTION 'm24_maker_checker: decided_by must be the authenticated actor' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.staff_removal_request_guard() FROM PUBLIC;
CREATE TRIGGER staff_removal_requests_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.staff_removal_requests FOR EACH ROW EXECUTE FUNCTION medicuria_hr.staff_removal_request_guard();

ALTER TABLE medicuria_hr.staff_removal_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.staff_removal_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_hr.staff_removal_requests FROM PUBLIC;
CREATE POLICY hr_scoped_access ON medicuria_hr.staff_removal_requests FOR ALL TO medicuria_hr_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_hr.staff_removal_requests TO medicuria_hr_runtime;

-- A removed record is out of every reading of the service. Only a transaction that asks for it reads it (the removal, the closing of its sign-in).
CREATE POLICY hr_removed_staff ON medicuria_hr.staff AS RESTRICTIVE FOR SELECT TO medicuria_hr_runtime
 USING (removed_at IS NULL OR current_setting('medicuria.hr_removed',true)='on');

-- The sign-in of a removed record is closed like that of a person who leaves; no dated change stands behind it.
ALTER TABLE medicuria_hr.staff_access_orders ALTER COLUMN change_id DROP NOT NULL;
ALTER TABLE medicuria_hr.staff_access_orders DROP CONSTRAINT staff_access_orders_action_check;
ALTER TABLE medicuria_hr.staff_access_orders ADD CONSTRAINT staff_access_orders_action_check CHECK(action IN ('SUSPEND','REOPEN','CLOSE'));
ALTER TABLE medicuria_hr.staff_access_orders ADD CONSTRAINT staff_access_orders_change_or_close CHECK((action='CLOSE')=(change_id IS NULL));

DO $fence$
BEGIN
 IF to_regprocedure('medicuria_hr_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_hr_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
