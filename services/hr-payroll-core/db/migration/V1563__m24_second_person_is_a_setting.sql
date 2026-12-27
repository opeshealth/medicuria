-- M24 V1563 (additive): whether a second person must decide is a hospital setting, one for each matter; "yes" by default, as before.
--   start_work_second_person_required      start of work, and return after an ended employment (ACTIVATE, REHIRE)
--   transfer_second_person_required        another department or post
--   suspension_second_person_required      suspension and its end (SUSPEND, REINSTATE)
--   contract_second_person_required        contracts
--   qualification_second_person_required   licences and qualifications entered by Human Resources
-- The database stamps the choice on the row when it is made, from the setting and never from the writer; the checks read the stamp. Rows that already
-- wait keep the second person. With "no", the person who asked may also approve, if they hold the right to approve.
-- One person alone is enough only when the file and the person who decides both have a linked account (one_person_may_decide); else a second person decides.
-- Never settings: nobody decides about themselves (refused here too, also for a confidential file); account links and overtime keep their second person.
-- Apply before the HR service of the same release; the earlier service keeps working. Undo: U1563.
BEGIN;
ALTER TABLE medicuria_hr.staff_changes DROP CONSTRAINT change_checker_independent;
ALTER TABLE medicuria_hr.staff_changes ADD CONSTRAINT change_checker_independent
 CHECK(decided_by IS NULL OR decided_by<>requested_by OR (single_person_allowed AND kind<>'TERMINATE'));
ALTER TABLE medicuria_hr.contracts ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_hr.contracts DROP CONSTRAINT contract_checker_independent;
ALTER TABLE medicuria_hr.contracts ADD CONSTRAINT contract_checker_independent CHECK(approved_by IS NULL OR approved_by<>created_by OR single_person_allowed);
ALTER TABLE medicuria_hr.staff_credentials ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_hr.staff_credentials DROP CONSTRAINT credential_checker_independent;
ALTER TABLE medicuria_hr.staff_credentials ADD CONSTRAINT credential_checker_independent CHECK(decided_by IS NULL OR decided_by<>entered_by OR single_person_allowed);

-- Whether one person alone may decide about this staff file. Only when both can be told apart: the file has a linked account, and the person at work has a
-- linked staff file here. Without either, nobody can check that it is not their own file, and a second person is needed. A confidential file counts too.
CREATE FUNCTION medicuria_hr.one_person_may_decide(p_staff uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $f$
 SELECT EXISTS(SELECT 1 FROM medicuria_hr.staff s JOIN medicuria_hr.staff d ON d.cell_id=s.cell_id AND d.facility_id=s.facility_id
  WHERE s.id=p_staff AND s.user_ref IS NOT NULL AND d.user_ref=medicuria_hr.session_actor() AND d.status<>'TERMINATED' AND s.user_ref<>d.user_ref
  AND s.cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND s.facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
$f$;
REVOKE ALL ON FUNCTION medicuria_hr.one_person_may_decide(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.one_person_may_decide(uuid) TO medicuria_hr_runtime;

-- V002's rule for every table, with the one exception above.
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

-- V1560's rule. Changed: the other kinds are stamped from their own setting, and nobody decides a change of their own employment.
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
  NEW.single_person_allowed := asked OR COALESCE(needs,'1')='0';
 END IF;
 RETURN NEW;
END $t$;

-- TG_ARGV: the setting, the column of the person who decides, the column of the person who made the row.
CREATE FUNCTION medicuria_hr.second_person_stamp() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE needs text;
BEGIN
 IF TG_OP='INSERT' THEN
  SELECT f.value #>> '{}' INTO needs FROM medicuria_hr.facility_settings f WHERE f.cell_id=NEW.cell_id AND f.facility_id=NEW.facility_id AND f.setting_key=TG_ARGV[0];
  NEW.single_person_allowed := COALESCE(needs,'1')='0';
  RETURN NEW;
 END IF;
 IF NEW.single_person_allowed IS DISTINCT FROM OLD.single_person_allowed THEN
  RAISE EXCEPTION 'm24_immutable_record: the approval rule is stamped once' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF current_user='medicuria_hr_runtime' AND (to_jsonb(OLD)->>TG_ARGV[1]) IS NULL AND (to_jsonb(NEW)->>TG_ARGV[1]) IS NOT NULL AND medicuria_hr.leaving_is_own(NEW.staff_id) THEN
  RAISE EXCEPTION 'm24_decider_is_subject: nobody decides about themselves on %', TG_TABLE_NAME USING ERRCODE='integrity_constraint_violation'; END IF;
 IF current_user='medicuria_hr_runtime' AND (to_jsonb(OLD)->>TG_ARGV[1]) IS NULL AND (to_jsonb(NEW)->>TG_ARGV[1])=(to_jsonb(NEW)->>TG_ARGV[2]) AND NOT medicuria_hr.one_person_may_decide(NEW.staff_id) THEN
  RAISE EXCEPTION 'm24_second_person: without a linked account on both files a second person decides on %', TG_TABLE_NAME USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.second_person_stamp() FROM PUBLIC;
CREATE TRIGGER contracts_02_second_person BEFORE INSERT OR UPDATE ON medicuria_hr.contracts
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.second_person_stamp('contract_second_person_required','approved_by','created_by');
CREATE TRIGGER credential_second_person BEFORE INSERT OR UPDATE ON medicuria_hr.staff_credentials
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.second_person_stamp('qualification_second_person_required','decided_by','entered_by');
COMMIT;
