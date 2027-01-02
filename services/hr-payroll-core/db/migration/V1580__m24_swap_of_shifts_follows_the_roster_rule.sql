-- M24 V1580 (additive): a swap of two shifts follows the setting roster_second_person_required, like the roster itself (owner order, 2 January 2027).
-- "Yes" by default, as before: the person who asked for the swap does not decide it. "No": they may, when they hold the right, and never for a swap they
-- take part in. The database stamps the choice on the request when it is made (one_person_rule, V1565). Requests that already wait keep the second person.
-- Still no settings: one's own pay, leave and access, pay runs, pay rules, advances, settlements, overtime and account links.
-- Apply before the HR service of the same release; the earlier service keeps working. Undo: U1580.
BEGIN;
SET LOCAL lock_timeout='15s';
ALTER TABLE medicuria_hr.roster_swap_requests ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_hr.roster_swap_requests DROP CONSTRAINT swap_checker_independent;
ALTER TABLE medicuria_hr.roster_swap_requests ADD CONSTRAINT swap_checker_independent CHECK(decided_by IS NULL OR decided_by<>requested_by OR single_person_allowed);
-- V1565's functions with the swaps added.
CREATE OR REPLACE FUNCTION medicuria_hr.alone_refused(p_table text,p_row jsonb) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $f$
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
 -- A swap: never one's own, on either side.
 IF p_table='roster_swap_requests' THEN
  RETURN CASE WHEN me IN ((p_row->>'staff_id')::uuid,(p_row->>'colleague_staff_id')::uuid) THEN 'OWN' END;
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
     'rosters','roster_swap_requests','attendance_records','domain_step_requests','bank_file_layouts','pay_grades','staff_grade_assignments','allowance_types','overtime_rates','payment_instructions')
     AND COALESCE((n->>'single_person_allowed')::boolean,false) AND COALESCE(n->>'kind','')<>'TERMINATE') THEN RAISE EXCEPTION 'm24_maker_checker: % cannot decide what % made on %', checker, maker, TG_TABLE_NAME USING ERRCODE='insufficient_privilege'; END IF;
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER roster_swap_requests_03_one_person BEFORE INSERT OR UPDATE ON medicuria_hr.roster_swap_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.one_person_rule('roster_second_person_required','requested_by','decided_by');
COMMIT;
