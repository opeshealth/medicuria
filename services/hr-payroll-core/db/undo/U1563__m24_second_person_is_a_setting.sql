-- M24 U1563 - takes V1563 back. Run by a person, never by the migrator, and only after the earlier HR service runs again.
-- It stops, before anything changes, when one person already decided what they asked for: the earlier check refuses such a row, and a decision is never rewritten.
-- Then leave V1563 in place: the earlier service works with it and always asks for a second person.
-- Saved settings stay; the earlier service does not read them, and they count again when the migration is applied again: set them back first if that is not wanted.
-- Order of the undo files: U1567, U1566, U1565, U1564, U1563, U1562.
-- A change that waits and was stamped for one person goes back to needing a second person.
-- The migrator's list still names V1563 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_hr.staff_changes, medicuria_hr.contracts, medicuria_hr.staff_credentials IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security = off;
DO $u$ DECLARE a bigint; b bigint; c bigint; BEGIN
 SELECT count(*) INTO a FROM medicuria_hr.staff_changes WHERE decided_by=requested_by;
 SELECT count(*) INTO b FROM medicuria_hr.contracts WHERE approved_by=created_by;
 SELECT count(*) INTO c FROM medicuria_hr.staff_credentials WHERE decided_by=entered_by;
 IF a+b+c>0 THEN
  RAISE EXCEPTION 'U1563 stopped and changed nothing: one person alone decided % changes of employment, % contracts and % qualifications',a,b,c
   USING HINT='Leave V1563 in place: the earlier HR service works with it and always asks for a second person. Do not change or delete these rows.';
 END IF;
END $u$;
DROP TRIGGER contracts_02_second_person ON medicuria_hr.contracts;
DROP TRIGGER credential_second_person ON medicuria_hr.staff_credentials;
DROP FUNCTION medicuria_hr.second_person_stamp();
ALTER TABLE medicuria_hr.staff_changes DISABLE TRIGGER staff_changes_02_leaving;
UPDATE medicuria_hr.staff_changes SET single_person_allowed=false WHERE single_person_allowed AND kind<>'TERMINATE' AND self_request_id IS NULL;
ALTER TABLE medicuria_hr.staff_changes ENABLE TRIGGER staff_changes_02_leaving;
ALTER TABLE medicuria_hr.staff_changes DROP CONSTRAINT change_checker_independent;
ALTER TABLE medicuria_hr.staff_changes ADD CONSTRAINT change_checker_independent CHECK(decided_by IS NULL OR decided_by<>requested_by);
ALTER TABLE medicuria_hr.contracts DROP CONSTRAINT contract_checker_independent;
ALTER TABLE medicuria_hr.contracts ADD CONSTRAINT contract_checker_independent CHECK(approved_by IS NULL OR approved_by<>created_by);
ALTER TABLE medicuria_hr.contracts DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_hr.staff_credentials DROP CONSTRAINT credential_checker_independent;
ALTER TABLE medicuria_hr.staff_credentials ADD CONSTRAINT credential_checker_independent CHECK(decided_by IS NULL OR decided_by<>entered_by);
ALTER TABLE medicuria_hr.staff_credentials DROP COLUMN single_person_allowed;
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
  IF (n->>checker) = (n->>maker) THEN RAISE EXCEPTION 'm24_maker_checker: % cannot decide what % made on %', checker, maker, TG_TABLE_NAME USING ERRCODE='insufficient_privilege'; END IF;
 END IF;
 RETURN NEW;
END $t$;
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
DROP FUNCTION medicuria_hr.one_person_may_decide(uuid);
COMMIT;
