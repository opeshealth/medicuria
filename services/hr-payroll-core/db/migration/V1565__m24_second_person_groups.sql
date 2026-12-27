-- M24 V1565 (additive): whether a second person must decide is a hospital setting for three groups; "yes" by default, as before.
--   people_second_person_required   onboarding checklist, planned headcount, end of a contract, closing of a department
--   roster_second_person_required   rosters, and the hours people worked
--   pay_second_person_required      bank file layouts, salary grades, the grade of a person, allowance types, overtime rates, and that salaries were paid
-- The database stamps the choice on the row when it is made, from the setting and never from the writer. Rows that already wait keep the second person.
-- Never settings: nobody decides alone what changes their own pay, access or leave. alone_refused() says when a row concerns the decider, or when that
-- cannot be known because a staff file has no linked account; a second person then decides that row, whatever the setting says.
-- Untouched: approval of a pay run, pay rules, advances, settlements, overtime of a person, leave, account links, swaps.
-- Apply before the HR service of the same release; the earlier service keeps working. Undo: U1565.
BEGIN;
SET LOCAL lock_timeout='15s';
ALTER TABLE medicuria_hr.rosters ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_hr.rosters DROP CONSTRAINT roster_reviewer_independent;
ALTER TABLE medicuria_hr.rosters ADD CONSTRAINT roster_reviewer_independent CHECK(reviewed_by IS NULL OR reviewed_by<>created_by OR single_person_allowed);
ALTER TABLE medicuria_hr.attendance_records ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_hr.attendance_records DROP CONSTRAINT attendance_reviewer_independent;
ALTER TABLE medicuria_hr.attendance_records ADD CONSTRAINT attendance_reviewer_independent CHECK(decided_by IS NULL OR decided_by<>captured_by OR single_person_allowed);
ALTER TABLE medicuria_hr.onboarding_checklists ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_hr.onboarding_checklists DROP CONSTRAINT onboarding_confirm_independent;
ALTER TABLE medicuria_hr.onboarding_checklists ADD CONSTRAINT onboarding_confirm_independent CHECK(confirmed_by IS NULL OR confirmed_by<>prepared_by OR single_person_allowed);
ALTER TABLE medicuria_hr.position_headcount_plans ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
DO $c$ DECLARE c text; BEGIN   -- V781 gave this check no name of its own
 SELECT conname INTO STRICT c FROM pg_constraint WHERE conrelid='medicuria_hr.position_headcount_plans'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%decided_by <> proposed_by%';
 EXECUTE format('ALTER TABLE medicuria_hr.position_headcount_plans DROP CONSTRAINT %I',c);
END $c$;
ALTER TABLE medicuria_hr.position_headcount_plans ADD CONSTRAINT headcount_checker_independent CHECK(decided_by IS NULL OR decided_by<>proposed_by OR single_person_allowed);
ALTER TABLE medicuria_hr.domain_step_requests ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_hr.domain_step_requests DROP CONSTRAINT domain_step_checker_independent;
ALTER TABLE medicuria_hr.domain_step_requests ADD CONSTRAINT domain_step_checker_independent CHECK(decided_by IS NULL OR decided_by<>requested_by OR single_person_allowed);
ALTER TABLE medicuria_hr.bank_file_layouts ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_hr.bank_file_layouts DROP CONSTRAINT layout_checker_independent;
ALTER TABLE medicuria_hr.bank_file_layouts ADD CONSTRAINT layout_checker_independent CHECK(decided_by IS NULL OR decided_by<>requested_by OR single_person_allowed);
ALTER TABLE medicuria_hr.pay_grades ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_hr.pay_grades DROP CONSTRAINT grade_checker_independent;
ALTER TABLE medicuria_hr.pay_grades ADD CONSTRAINT grade_checker_independent CHECK(decided_by IS NULL OR decided_by<>requested_by OR single_person_allowed);
ALTER TABLE medicuria_hr.staff_grade_assignments ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_hr.staff_grade_assignments DROP CONSTRAINT grade_assignment_checker_independent;
ALTER TABLE medicuria_hr.staff_grade_assignments ADD CONSTRAINT grade_assignment_checker_independent CHECK(decided_by IS NULL OR decided_by<>requested_by OR single_person_allowed);
ALTER TABLE medicuria_hr.allowance_types ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_hr.allowance_types DROP CONSTRAINT allowance_type_independent;
ALTER TABLE medicuria_hr.allowance_types ADD CONSTRAINT allowance_type_independent CHECK(decided_by IS NULL OR decided_by<>proposed_by OR single_person_allowed);
ALTER TABLE medicuria_hr.overtime_rates ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_hr.overtime_rates DROP CONSTRAINT overtime_rate_independent;
ALTER TABLE medicuria_hr.overtime_rates ADD CONSTRAINT overtime_rate_independent CHECK(decided_by IS NULL OR decided_by<>proposed_by OR single_person_allowed);
ALTER TABLE medicuria_hr.payment_instructions ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_hr.payment_instructions DROP CONSTRAINT confirm_independent;
ALTER TABLE medicuria_hr.payment_instructions ADD CONSTRAINT confirm_independent CHECK(confirmed_by IS NULL OR confirmed_by<>instructed_by OR single_person_allowed);
ALTER TABLE medicuria_hr.rosters DROP CONSTRAINT roster_reviewer_not_submitter;
ALTER TABLE medicuria_hr.rosters ADD CONSTRAINT roster_reviewer_not_submitter CHECK(reviewed_by IS NULL OR submitted_by IS NULL OR reviewed_by<>submitted_by OR single_person_allowed);

-- NULL: the person at work may decide this row alone. OWN: it concerns them. NO_ACCOUNT: nobody can tell. A confidential file counts too.
CREATE FUNCTION medicuria_hr.alone_refused(p_table text,p_row jsonb) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $f$
DECLARE cell uuid := NULLIF(current_setting('medicuria.cell',true),'')::uuid; fac uuid := NULLIF(current_setting('medicuria.facility',true),'')::uuid; me uuid; about uuid;
BEGIN
 -- A roster, a planned number of posts, a bank's column order and a closed department change nobody's pay, access or leave.
 IF p_table IN ('rosters','position_headcount_plans','bank_file_layouts') OR (p_table='domain_step_requests' AND p_row->>'kind'='UNIT_CLOSE') THEN RETURN NULL; END IF;
 SELECT s.id INTO me FROM medicuria_hr.staff s WHERE s.cell_id=cell AND s.facility_id=fac AND s.user_ref=medicuria_hr.session_actor() AND s.status<>'TERMINATED' LIMIT 1;
 IF me IS NULL THEN RETURN 'NO_ACCOUNT'; END IF;
 IF p_table IN ('attendance_records','staff_grade_assignments','onboarding_checklists') THEN about := (p_row->>'staff_id')::uuid;
 ELSIF p_table='domain_step_requests' THEN
  SELECT c.staff_id INTO about FROM medicuria_hr.contracts c WHERE c.cell_id=cell AND c.facility_id=fac AND c.id=(p_row->>'target_id')::uuid;
  IF about IS NULL THEN RETURN 'NO_ACCOUNT'; END IF;
 END IF;
 IF about IS NOT NULL THEN
  IF about=me THEN RETURN 'OWN'; END IF;
  -- A checklist changes no pay or access, and a new person often has no account yet: knowing who decides is enough there.
  IF p_table<>'onboarding_checklists' AND NOT EXISTS(SELECT 1 FROM medicuria_hr.staff s WHERE s.cell_id=cell AND s.facility_id=fac AND s.id=about AND s.user_ref IS NOT NULL) THEN RETURN 'NO_ACCOUNT'; END IF;
  RETURN NULL;
 END IF;
 IF p_table='pay_grades' THEN
  IF EXISTS(SELECT 1 FROM medicuria_hr.staff_grade_assignments a JOIN medicuria_hr.pay_grades g ON g.cell_id=a.cell_id AND g.facility_id=a.facility_id AND g.id=a.grade_id
    WHERE a.cell_id=cell AND a.facility_id=fac AND a.staff_id=me AND a.status IN ('PROPOSED','APPROVED') AND g.code=p_row->>'code') THEN RETURN 'OWN'; END IF;
 ELSIF p_table='allowance_types' THEN
  IF EXISTS(SELECT 1 FROM medicuria_hr.pay_adjustments x WHERE x.cell_id=cell AND x.facility_id=fac AND x.staff_id=me AND x.kind='ALLOWANCE' AND x.status IN ('REQUESTED','APPROVED')) THEN RETURN 'OWN'; END IF;
 ELSIF p_table='overtime_rates' THEN
  -- A rate counts for everybody who is paid here.
  IF EXISTS(SELECT 1 FROM medicuria_hr.contracts c WHERE c.cell_id=cell AND c.facility_id=fac AND c.staff_id=me AND c.status='ACTIVE') THEN RETURN 'OWN'; END IF;
 ELSIF p_table='payment_instructions' THEN
  IF EXISTS(SELECT 1 FROM medicuria_hr.payroll_lines l WHERE l.cell_id=cell AND l.facility_id=fac AND l.run_id=(p_row->>'run_id')::uuid AND l.staff_id=me) THEN RETURN 'OWN'; END IF;
 ELSE RETURN 'NO_ACCOUNT';   -- an unknown kind is never decided alone
 END IF;
 RETURN NULL;
END $f$;
REVOKE ALL ON FUNCTION medicuria_hr.alone_refused(text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.alone_refused(text,jsonb) TO medicuria_hr_runtime;

-- TG_ARGV: the setting, the column of the person who made the row, the column of the person who decides.
CREATE FUNCTION medicuria_hr.one_person_rule() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE needs text; n jsonb; decider text;
BEGIN
 IF TG_OP='INSERT' THEN
  SELECT f.value #>> '{}' INTO needs FROM medicuria_hr.facility_settings f WHERE f.cell_id=NEW.cell_id AND f.facility_id=NEW.facility_id AND f.setting_key=TG_ARGV[0];
  NEW.single_person_allowed := COALESCE(needs,'1')='0';
  RETURN NEW;
 END IF;
 IF NEW.single_person_allowed IS DISTINCT FROM OLD.single_person_allowed THEN
  RAISE EXCEPTION 'm24_immutable_record: the approval rule is stamped once' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF current_user<>'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 n := to_jsonb(NEW); decider := n->>TG_ARGV[2];
 IF decider IS NULL OR (to_jsonb(OLD)->>TG_ARGV[2]) IS NOT NULL THEN RETURN NEW; END IF;
 IF decider<>medicuria_hr.session_actor()::text THEN
  RAISE EXCEPTION 'm24_maker_checker: % must be the authenticated actor on %',TG_ARGV[2],TG_TABLE_NAME USING ERRCODE='insufficient_privilege'; END IF;
 IF decider=n->>TG_ARGV[1] AND (NOT NEW.single_person_allowed OR medicuria_hr.alone_refused(TG_TABLE_NAME::text,n) IS NOT NULL) THEN
  RAISE EXCEPTION 'm24_second_person: a second person decides this row on %',TG_TABLE_NAME USING ERRCODE='insufficient_privilege'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.one_person_rule() FROM PUBLIC;
CREATE TRIGGER rosters_03_one_person BEFORE INSERT OR UPDATE ON medicuria_hr.rosters
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.one_person_rule('roster_second_person_required','created_by','reviewed_by');
CREATE TRIGGER attendance_records_03_one_person BEFORE INSERT OR UPDATE ON medicuria_hr.attendance_records
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.one_person_rule('roster_second_person_required','captured_by','decided_by');
CREATE TRIGGER onboarding_checklists_03_one_person BEFORE INSERT OR UPDATE ON medicuria_hr.onboarding_checklists
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.one_person_rule('people_second_person_required','prepared_by','confirmed_by');
CREATE TRIGGER position_headcount_plans_03_one_person BEFORE INSERT OR UPDATE ON medicuria_hr.position_headcount_plans
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.one_person_rule('people_second_person_required','proposed_by','decided_by');
CREATE TRIGGER domain_step_requests_03_one_person BEFORE INSERT OR UPDATE ON medicuria_hr.domain_step_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.one_person_rule('people_second_person_required','requested_by','decided_by');
CREATE TRIGGER bank_file_layouts_03_one_person BEFORE INSERT OR UPDATE ON medicuria_hr.bank_file_layouts
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.one_person_rule('pay_second_person_required','requested_by','decided_by');
CREATE TRIGGER pay_grades_03_one_person BEFORE INSERT OR UPDATE ON medicuria_hr.pay_grades
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.one_person_rule('pay_second_person_required','requested_by','decided_by');
CREATE TRIGGER staff_grade_assignments_03_one_person BEFORE INSERT OR UPDATE ON medicuria_hr.staff_grade_assignments
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.one_person_rule('pay_second_person_required','requested_by','decided_by');
CREATE TRIGGER allowance_types_03_one_person BEFORE INSERT OR UPDATE ON medicuria_hr.allowance_types
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.one_person_rule('pay_second_person_required','proposed_by','decided_by');
CREATE TRIGGER overtime_rates_03_one_person BEFORE INSERT OR UPDATE ON medicuria_hr.overtime_rates
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.one_person_rule('pay_second_person_required','proposed_by','decided_by');
CREATE TRIGGER payment_instructions_03_one_person BEFORE INSERT OR UPDATE ON medicuria_hr.payment_instructions
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.one_person_rule('pay_second_person_required','instructed_by','confirmed_by');

-- V1563's function with the tables above added.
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
  -- V1563, V1565: the same person may decide only where the hospital chose so when the row was made; the leaving has its own rule (V1539).
  IF (n->>checker) = (n->>maker) AND NOT (TG_TABLE_NAME IN ('staff_changes','contracts','staff_credentials',
     'rosters','attendance_records','domain_step_requests','bank_file_layouts','pay_grades','staff_grade_assignments','allowance_types','overtime_rates','payment_instructions')
     AND COALESCE((n->>'single_person_allowed')::boolean,false) AND COALESCE(n->>'kind','')<>'TERMINATE') THEN RAISE EXCEPTION 'm24_maker_checker: % cannot decide what % made on %', checker, maker, TG_TABLE_NAME USING ERRCODE='insufficient_privilege'; END IF;
 END IF;
 RETURN NEW;
END $t$;

-- V1538's function. Changed: whoever prepared the roster may publish it where the row is stamped so.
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
  IF NOT NEW.single_person_allowed AND NEW.reviewed_by IS NOT NULL AND OLD.reviewed_by IS NULL AND (NEW.reviewed_by=NEW.submitted_by OR EXISTS(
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
COMMIT;
