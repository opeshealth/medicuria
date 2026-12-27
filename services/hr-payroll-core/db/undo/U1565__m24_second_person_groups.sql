-- M24 U1565 - takes V1565 back. Run by a person, never by the migrator, after U1566 and only after the earlier HR service runs again.
-- It stops, before anything changes, when one person already decided what they made: the earlier checks refuse such a row, and a decision is never rewritten.
-- Then leave V1565 in place: the earlier service works with it and always asks for a second person.
-- A waiting row that was stamped for one person goes back to needing a second person.
-- The migrator's list still names V1565 afterwards: remove that line by hand, or it will not apply it again.
-- Saved settings stay; the earlier service does not read them, and they count again when V1565 is applied again: set them back to 1 first if that is not wanted.
BEGIN;
SET LOCAL lock_timeout='15s';
LOCK TABLE medicuria_hr.rosters, medicuria_hr.attendance_records, medicuria_hr.onboarding_checklists, medicuria_hr.position_headcount_plans, medicuria_hr.domain_step_requests, medicuria_hr.bank_file_layouts, medicuria_hr.pay_grades, medicuria_hr.staff_grade_assignments, medicuria_hr.allowance_types, medicuria_hr.overtime_rates, medicuria_hr.payment_instructions IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security = off;
DO $u$ DECLARE a bigint; b bigint; c bigint; BEGIN
 SELECT (SELECT count(*) FROM medicuria_hr.onboarding_checklists WHERE confirmed_by=prepared_by)+(SELECT count(*) FROM medicuria_hr.position_headcount_plans WHERE decided_by=proposed_by)+(SELECT count(*) FROM medicuria_hr.domain_step_requests WHERE decided_by=requested_by) INTO a;
 SELECT (SELECT count(*) FROM medicuria_hr.rosters WHERE reviewed_by=created_by OR reviewed_by=submitted_by)+(SELECT count(*) FROM medicuria_hr.attendance_records WHERE decided_by=captured_by) INTO b;
 SELECT (SELECT count(*) FROM medicuria_hr.bank_file_layouts WHERE decided_by=requested_by)+(SELECT count(*) FROM medicuria_hr.pay_grades WHERE decided_by=requested_by)+(SELECT count(*) FROM medicuria_hr.staff_grade_assignments WHERE decided_by=requested_by)+(SELECT count(*) FROM medicuria_hr.allowance_types WHERE decided_by=proposed_by)+(SELECT count(*) FROM medicuria_hr.overtime_rates WHERE decided_by=proposed_by)+(SELECT count(*) FROM medicuria_hr.payment_instructions WHERE confirmed_by=instructed_by) INTO c;
 IF a+b+c>0 THEN
  RAISE EXCEPTION 'U1565 stopped and changed nothing: one person alone decided % rows about people, % rosters or hours and % rows about pay',a,b,c
   USING HINT='Leave V1565 in place: the earlier HR service works with it and always asks for a second person. Do not change or delete these rows.';
 END IF;
END $u$;
CREATE OR REPLACE FUNCTION medicuria_hr.bind_maker_checker() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE maker text := TG_ARGV[0]; checker text := TG_ARGV[1]; actor uuid; n jsonb; o jsonb;
BEGIN
 IF current_user <> 'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 actor := medicuria_hr.session_actor();
 IF actor IS NULL THEN RAISE EXCEPTION 'm24_maker_checker: no authenticated actor in the session' USING ERRCODE='insufficient_privilege'; END IF;
 n := to_jsonb(NEW);
 IF TG_OP='INSERT' THEN
  IF (n->>maker) IS DISTINCT FROM actor::text THEN RAISE EXCEPTION 'm24_maker_checker: % must be the authenticated actor on %', maker, TG_TABLE_NAME USING ERRCODE='insufficient_privilege'; END IF;
  IF (n->>checker) IS NOT NULL THEN RAISE EXCEPTION 'm24_maker_checker: % cannot be created already decided', TG_TABLE_NAME USING ERRCODE='insufficient_privilege'; END IF;
  RETURN NEW;
 END IF;
 o := to_jsonb(OLD);
 IF (n->>maker) IS DISTINCT FROM (o->>maker) THEN RAISE EXCEPTION 'm24_maker_checker: % is immutable on %', maker, TG_TABLE_NAME USING ERRCODE='insufficient_privilege'; END IF;
 IF (o->>checker) IS NOT NULL THEN
  IF (n->>checker) IS DISTINCT FROM (o->>checker) THEN RAISE EXCEPTION 'm24_maker_checker: recorded % is immutable on %', checker, TG_TABLE_NAME USING ERRCODE='insufficient_privilege'; END IF;
 ELSIF (n->>checker) IS NOT NULL THEN
  IF (n->>checker) IS DISTINCT FROM actor::text THEN RAISE EXCEPTION 'm24_maker_checker: % must be the authenticated actor on %', checker, TG_TABLE_NAME USING ERRCODE='insufficient_privilege'; END IF;
  -- V1563: the same person may decide only where the hospital chose so when the row was made; the leaving has its own rule (V1539).
  IF (n->>checker) = (n->>maker) AND NOT (TG_TABLE_NAME IN ('staff_changes','contracts','staff_credentials')
     AND COALESCE((n->>'single_person_allowed')::boolean,false) AND COALESCE(n->>'kind','')<>'TERMINATE') THEN RAISE EXCEPTION 'm24_maker_checker: % cannot decide what % made on %', checker, maker, TG_TABLE_NAME USING ERRCODE='insufficient_privilege'; END IF;
 END IF;
 RETURN NEW;
END $t$;
CREATE OR REPLACE FUNCTION medicuria_hr.guard_roster_lead() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE actor uuid; capacity text; post record; setting text;
BEGIN
 IF current_user <> 'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 actor := medicuria_hr.session_actor();
 IF actor IS NULL THEN RAISE EXCEPTION 'm24_maker_checker: no authenticated actor in the session' USING ERRCODE='insufficient_privilege'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.submitted_by IS NOT NULL THEN RAISE EXCEPTION 'm24_maker_checker: a roster cannot be created already submitted' USING ERRCODE='insufficient_privilege'; END IF;
  capacity := NEW.created_as;
 ELSE
  IF NEW.created_as IS DISTINCT FROM OLD.created_as OR (OLD.submitted_by IS NOT NULL
     AND (NEW.submitted_by,NEW.submitted_at,NEW.submitted_as) IS DISTINCT FROM (OLD.submitted_by,OLD.submitted_at,OLD.submitted_as)) THEN
   RAISE EXCEPTION 'm24_maker_checker: who prepared and submitted a roster is recorded once' USING ERRCODE='insufficient_privilege'; END IF;
  IF NEW.status='SUBMITTED' AND OLD.status<>'SUBMITTED' THEN
   IF NEW.submitted_by IS DISTINCT FROM actor THEN RAISE EXCEPTION 'm24_maker_checker: submitted_by must be the authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
   capacity := NEW.submitted_as;
  END IF;
  -- The audit trail names everybody who worked on the roster, not only the person who opened it.
  IF NEW.reviewed_by IS NOT NULL AND OLD.reviewed_by IS NULL AND (NEW.reviewed_by=NEW.submitted_by OR EXISTS(
     SELECT 1 FROM medicuria_hr.audit_events e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.aggregate_type='ROSTER' AND e.aggregate_id=NEW.id
      AND e.actor_id=NEW.reviewed_by AND e.action IN ('CREATE','REVISE','ADD_SHIFT','COPY_LAST_WEEK','REMOVE_SHIFT','SUBMIT'))) THEN
   RAISE EXCEPTION 'm24_maker_checker: a person who prepared or submitted a roster cannot review it' USING ERRCODE='insufficient_privilege'; END IF;
 END IF;
 IF capacity IN ('HEAD','ASSISTANT','ACTING_HEAD') THEN
  SELECT * INTO post FROM medicuria_hr.department_leads(actor,current_date) l WHERE l.department_id=NEW.department_id;
  IF NOT FOUND OR NOT (CASE WHEN capacity='HEAD' THEN post.head_is_actor ELSE post.assistant_is_actor END) THEN
   RAISE EXCEPTION 'm24_department_lead: only the head or assistant of this department may prepare its roster' USING ERRCODE='insufficient_privilege'; END IF;
  IF capacity='ASSISTANT' THEN
   SELECT f.value::text INTO setting FROM medicuria_hr.facility_settings f WHERE f.setting_key='department_assistant_prepares_roster';
   IF setting='0' THEN RAISE EXCEPTION 'm24_department_lead: this hospital does not let the assistant prepare the roster' USING ERRCODE='insufficient_privilege'; END IF;
  END IF;
 END IF;
 IF TG_OP='UPDATE' AND NEW.status='SUBMITTED' AND OLD.status<>'SUBMITTED' THEN
  SELECT f.value::text INTO setting FROM medicuria_hr.facility_settings f WHERE f.setting_key='department_roster_needs_assistant';
  IF setting='1' AND NOT EXISTS(SELECT 1 FROM medicuria_hr.department_leads(actor,current_date) l WHERE l.department_id=NEW.department_id AND l.assistant_active) THEN
   RAISE EXCEPTION 'm24_department_lead: this hospital asks for an assistant head before a roster is submitted' USING ERRCODE='integrity_constraint_violation'; END IF;
 END IF;
 RETURN NEW;
END $t$;
DROP TRIGGER rosters_03_one_person ON medicuria_hr.rosters;
ALTER TABLE medicuria_hr.rosters DROP CONSTRAINT roster_reviewer_independent;
ALTER TABLE medicuria_hr.rosters ADD CONSTRAINT roster_reviewer_independent CHECK(reviewed_by IS NULL OR reviewed_by<>created_by);
ALTER TABLE medicuria_hr.rosters DROP CONSTRAINT roster_reviewer_not_submitter;
ALTER TABLE medicuria_hr.rosters ADD CONSTRAINT roster_reviewer_not_submitter CHECK(reviewed_by IS NULL OR submitted_by IS NULL OR reviewed_by<>submitted_by);
ALTER TABLE medicuria_hr.rosters DROP COLUMN single_person_allowed;
DROP TRIGGER attendance_records_03_one_person ON medicuria_hr.attendance_records;
ALTER TABLE medicuria_hr.attendance_records DROP CONSTRAINT attendance_reviewer_independent;
ALTER TABLE medicuria_hr.attendance_records ADD CONSTRAINT attendance_reviewer_independent CHECK(decided_by IS NULL OR decided_by<>captured_by);
ALTER TABLE medicuria_hr.attendance_records DROP COLUMN single_person_allowed;
DROP TRIGGER onboarding_checklists_03_one_person ON medicuria_hr.onboarding_checklists;
ALTER TABLE medicuria_hr.onboarding_checklists DROP CONSTRAINT onboarding_confirm_independent;
ALTER TABLE medicuria_hr.onboarding_checklists ADD CONSTRAINT onboarding_confirm_independent CHECK(confirmed_by IS NULL OR confirmed_by<>prepared_by);
ALTER TABLE medicuria_hr.onboarding_checklists DROP COLUMN single_person_allowed;
DROP TRIGGER position_headcount_plans_03_one_person ON medicuria_hr.position_headcount_plans;
ALTER TABLE medicuria_hr.position_headcount_plans DROP CONSTRAINT headcount_checker_independent;
ALTER TABLE medicuria_hr.position_headcount_plans ADD CHECK(decided_by IS NULL OR decided_by<>proposed_by);
ALTER TABLE medicuria_hr.position_headcount_plans DROP COLUMN single_person_allowed;
DROP TRIGGER domain_step_requests_03_one_person ON medicuria_hr.domain_step_requests;
ALTER TABLE medicuria_hr.domain_step_requests DROP CONSTRAINT domain_step_checker_independent;
ALTER TABLE medicuria_hr.domain_step_requests ADD CONSTRAINT domain_step_checker_independent CHECK(decided_by IS NULL OR decided_by<>requested_by);
ALTER TABLE medicuria_hr.domain_step_requests DROP COLUMN single_person_allowed;
DROP TRIGGER bank_file_layouts_03_one_person ON medicuria_hr.bank_file_layouts;
ALTER TABLE medicuria_hr.bank_file_layouts DROP CONSTRAINT layout_checker_independent;
ALTER TABLE medicuria_hr.bank_file_layouts ADD CONSTRAINT layout_checker_independent CHECK(decided_by IS NULL OR decided_by<>requested_by);
ALTER TABLE medicuria_hr.bank_file_layouts DROP COLUMN single_person_allowed;
DROP TRIGGER pay_grades_03_one_person ON medicuria_hr.pay_grades;
ALTER TABLE medicuria_hr.pay_grades DROP CONSTRAINT grade_checker_independent;
ALTER TABLE medicuria_hr.pay_grades ADD CONSTRAINT grade_checker_independent CHECK(decided_by IS NULL OR decided_by<>requested_by);
ALTER TABLE medicuria_hr.pay_grades DROP COLUMN single_person_allowed;
DROP TRIGGER staff_grade_assignments_03_one_person ON medicuria_hr.staff_grade_assignments;
ALTER TABLE medicuria_hr.staff_grade_assignments DROP CONSTRAINT grade_assignment_checker_independent;
ALTER TABLE medicuria_hr.staff_grade_assignments ADD CONSTRAINT grade_assignment_checker_independent CHECK(decided_by IS NULL OR decided_by<>requested_by);
ALTER TABLE medicuria_hr.staff_grade_assignments DROP COLUMN single_person_allowed;
DROP TRIGGER allowance_types_03_one_person ON medicuria_hr.allowance_types;
ALTER TABLE medicuria_hr.allowance_types DROP CONSTRAINT allowance_type_independent;
ALTER TABLE medicuria_hr.allowance_types ADD CONSTRAINT allowance_type_independent CHECK(decided_by IS NULL OR decided_by<>proposed_by);
ALTER TABLE medicuria_hr.allowance_types DROP COLUMN single_person_allowed;
DROP TRIGGER overtime_rates_03_one_person ON medicuria_hr.overtime_rates;
ALTER TABLE medicuria_hr.overtime_rates DROP CONSTRAINT overtime_rate_independent;
ALTER TABLE medicuria_hr.overtime_rates ADD CONSTRAINT overtime_rate_independent CHECK(decided_by IS NULL OR decided_by<>proposed_by);
ALTER TABLE medicuria_hr.overtime_rates DROP COLUMN single_person_allowed;
DROP TRIGGER payment_instructions_03_one_person ON medicuria_hr.payment_instructions;
ALTER TABLE medicuria_hr.payment_instructions DROP CONSTRAINT confirm_independent;
ALTER TABLE medicuria_hr.payment_instructions ADD CONSTRAINT confirm_independent CHECK(confirmed_by IS NULL OR confirmed_by<>instructed_by);
ALTER TABLE medicuria_hr.payment_instructions DROP COLUMN single_person_allowed;
DROP FUNCTION medicuria_hr.one_person_rule();
DROP FUNCTION medicuria_hr.alone_refused(text,jsonb);
COMMIT;
