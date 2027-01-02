-- M24 V1571 (additive): the hospital picks which leaders decide staff changes, and who stands in for the director (owner, 28 December 2026).
--  * staff_change_approvers (setting, default DIRECTOR,HR): one or more of DIRECTOR, HR, ADMINISTRATOR, MEDICAL_DIRECTOR. It holds for the dated
--    changes of a staff file (start of work, transfer, suspension, leaving ...), the confirmation of a new staff record (checklist), the removal
--    of a record made by mistake, and a resignation or transfer the person asked for. The database reads the setting itself at the decision, so a
--    hospital that changes its leaders also frees what already waits.
--  * The service says which leader jobs the caller holds (medicuria.hr_leader_jobs) and for which side they decide leave (medicuria.hr_leave_side),
--    both transaction-local. Missing means none: the decision is refused.
--  * decided_as: for which job the decision was taken, stamped by the database at the decision and never changed. Empty on older rows.
--  * director_stand_ins: who stands in for the director in this service, from when to when and for which decisions (STAFF_CHANGES, LEAVE).
--    The right is worked out at every decision, so it ends with the period or when somebody ends it. Rows are never deleted.
-- Never a setting: nobody names themselves, and every earlier rule stays (not one's own request, not one's own file, not one's own leave).
-- Apply together with the HR service of the same release: the earlier service does not say which job the caller holds, so its decisions on
-- staff changes and leave are refused. Undo: U1571.
BEGIN;
SET LOCAL lock_timeout='15s';

CREATE TABLE medicuria_hr.director_stand_ins(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, staff_id uuid NOT NULL, user_ref uuid NOT NULL,
 starts_on date NOT NULL, ends_on date NOT NULL,
 -- the same days as moments of the hospital's own clock: from the first midnight to the one after the last day
 begins_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
 decisions text[] NOT NULL CHECK(cardinality(decisions)>=1 AND decisions <@ ARRAY['STAFF_CHANGES','LEAVE']::text[]),
 reason varchar(300) NOT NULL CHECK(length(btrim(reason))>=5),
 named_by uuid NOT NULL, named_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 ended_by uuid, ended_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 CONSTRAINT stand_in_not_self CHECK(user_ref<>named_by),
 CONSTRAINT stand_in_period CHECK(ends_on>=starts_on AND ends_on-starts_on<366 AND ends_at>begins_at),
 CONSTRAINT stand_in_ended_whole CHECK((ended_at IS NULL)=(ended_by IS NULL)));
CREATE INDEX director_stand_ins_person ON medicuria_hr.director_stand_ins(cell_id,facility_id,user_ref,ends_at);
COMMENT ON TABLE medicuria_hr.director_stand_ins IS 'Who stands in for the hospital director in this service, for which days and which decisions';

ALTER TABLE medicuria_hr.director_stand_ins ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.director_stand_ins FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_hr.director_stand_ins FROM PUBLIC;
CREATE POLICY hr_scoped_access ON medicuria_hr.director_stand_ins FOR ALL TO medicuria_hr_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_hr.director_stand_ins TO medicuria_hr_runtime;

-- A list kept in one transaction-local value ("DIRECTOR,HR") holds this word.
CREATE FUNCTION medicuria_hr.session_holds(p_name text,p_word text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $f$
 SELECT p_word=ANY(string_to_array(COALESCE(current_setting(p_name,true),''),','))
$f$;
-- The caller stands in for the director at this moment for this kind of decision.
CREATE FUNCTION medicuria_hr.stands_in_for_director(p_decision text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $f$
 SELECT EXISTS(SELECT 1 FROM medicuria_hr.director_stand_ins d WHERE d.user_ref=medicuria_hr.session_actor() AND d.ended_at IS NULL
  AND clock_timestamp()>=d.begins_at AND clock_timestamp()<d.ends_at AND p_decision=ANY(d.decisions)
  AND d.cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND d.facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
$f$;
-- For which job the caller decides a staff change, or null when the hospital did not pick any job they hold.
CREATE FUNCTION medicuria_hr.staff_change_capacity() RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog AS $f$
 SELECT x.job FROM (
  SELECT CASE WHEN medicuria_hr.session_holds('medicuria.hr_leader_jobs',p.job) THEN p.job
   WHEN p.job='DIRECTOR' AND medicuria_hr.stands_in_for_director('STAFF_CHANGES') THEN 'STAND_IN' END AS job,p.n
  FROM unnest(string_to_array(COALESCE((SELECT s.value #>> '{}' FROM medicuria_hr.facility_settings s WHERE s.setting_key='staff_change_approvers'
    AND s.cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND s.facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid),'DIRECTOR,HR'),','))
   WITH ORDINALITY AS p(job,n)) x
 WHERE x.job IS NOT NULL ORDER BY (x.job='STAND_IN'),x.n LIMIT 1
$f$;
-- For which side the caller decides the leave of this person. Whose leave the director's side covers stays with the service; this is the floor
-- under it. HEAD: the caller leads the department of this person, who holds no post there, and the hospital leaves leave to the heads.
CREATE FUNCTION medicuria_hr.leave_capacity(p_staff uuid) RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog AS $f$
 SELECT CASE WHEN medicuria_hr.session_holds('medicuria.hr_leave_side','HR') THEN 'HR'
  WHEN medicuria_hr.session_holds('medicuria.hr_leave_side','DIRECTOR') THEN 'DIRECTOR'
  WHEN COALESCE((SELECT s.value #>> '{}' FROM medicuria_hr.facility_settings s WHERE s.setting_key='staff_leave_approver'
     AND s.cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND s.facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid),'HEAD')='HEAD'
   AND EXISTS(SELECT 1 FROM medicuria_hr.staff p JOIN medicuria_hr.department_leads(medicuria_hr.session_actor(),CURRENT_DATE) l ON l.department_id=p.department_id
    WHERE p.id=p_staff AND (l.head_is_actor OR l.assistant_is_actor) AND p_staff IS DISTINCT FROM l.head_staff_id AND p_staff IS DISTINCT FROM l.assistant_staff_id) THEN 'HEAD'
  WHEN medicuria_hr.stands_in_for_director('LEAVE') THEN 'STAND_IN' END
$f$;

ALTER TABLE medicuria_hr.staff_changes ADD COLUMN decided_as varchar(20);
ALTER TABLE medicuria_hr.staff_removal_requests ADD COLUMN decided_as varchar(20);
ALTER TABLE medicuria_hr.staff_self_requests ADD COLUMN decided_as varchar(20);
ALTER TABLE medicuria_hr.onboarding_checklists ADD COLUMN decided_as varchar(20);
ALTER TABLE medicuria_hr.leave_requests ADD COLUMN decided_as varchar(20);
COMMENT ON COLUMN medicuria_hr.staff_changes.decided_as IS 'The leader job the decision was taken for (DIRECTOR, HR, ADMINISTRATOR, MEDICAL_DIRECTOR or STAND_IN), stamped by the database';

-- Runs last of the BEFORE triggers (by its name), so the older rules answer first with their own words.
-- Argument 1: the column that says who decided. Argument 2: STAFF_CHANGES or LEAVE.
CREATE FUNCTION medicuria_hr.stamp_decided_as() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE before_by text := to_jsonb(OLD)->>TG_ARGV[0]; after_by text := to_jsonb(NEW)->>TG_ARGV[0]; job text;
BEGIN
 IF current_user<>'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 -- What staff ask about a badge, clock times or pay is not a staff change: it keeps its own right and gets no stamp.
 IF before_by IS NOT NULL OR after_by IS NULL OR (TG_TABLE_NAME='staff_self_requests' AND to_jsonb(NEW)->>'kind' NOT IN ('RESIGNATION','TRANSFER')) THEN
  IF NEW.decided_as IS DISTINCT FROM OLD.decided_as THEN
   RAISE EXCEPTION 'm24_immutable_record: decided_as is stamped once by the database' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 job := CASE TG_ARGV[1] WHEN 'LEAVE' THEN medicuria_hr.leave_capacity(NEW.staff_id) ELSE medicuria_hr.staff_change_capacity() END;
 IF job IS NULL THEN
  RAISE EXCEPTION 'm24_not_an_approver: this hospital did not pick a job of this person for %',TG_ARGV[1] USING ERRCODE='insufficient_privilege'; END IF;
 NEW.decided_as := job;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.stamp_decided_as() FROM PUBLIC;
CREATE TRIGGER z_decided_as BEFORE UPDATE ON medicuria_hr.staff_changes FOR EACH ROW EXECUTE FUNCTION medicuria_hr.stamp_decided_as('decided_by','STAFF_CHANGES');
CREATE TRIGGER z_decided_as BEFORE UPDATE ON medicuria_hr.staff_removal_requests FOR EACH ROW EXECUTE FUNCTION medicuria_hr.stamp_decided_as('decided_by','STAFF_CHANGES');
CREATE TRIGGER z_decided_as BEFORE UPDATE ON medicuria_hr.staff_self_requests FOR EACH ROW EXECUTE FUNCTION medicuria_hr.stamp_decided_as('decided_by','STAFF_CHANGES');
CREATE TRIGGER z_decided_as BEFORE UPDATE ON medicuria_hr.onboarding_checklists FOR EACH ROW EXECUTE FUNCTION medicuria_hr.stamp_decided_as('confirmed_by','STAFF_CHANGES');
CREATE TRIGGER z_decided_as BEFORE UPDATE ON medicuria_hr.leave_requests FOR EACH ROW EXECUTE FUNCTION medicuria_hr.stamp_decided_as('decided_by','LEAVE');

-- Taking back an approved leaving, and ending approved leave early, belong to the same people.
CREATE FUNCTION medicuria_hr.require_decider() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF current_user<>'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND NOT (to_jsonb(OLD)->>TG_ARGV[0] IS NULL AND to_jsonb(NEW)->>TG_ARGV[0] IS NOT NULL) THEN RETURN NEW; END IF;
 IF (CASE TG_ARGV[1] WHEN 'LEAVE' THEN medicuria_hr.leave_capacity(NEW.staff_id) ELSE medicuria_hr.staff_change_capacity() END) IS NULL THEN
  RAISE EXCEPTION 'm24_not_an_approver: this hospital did not pick a job of this person for %',TG_ARGV[1] USING ERRCODE='insufficient_privilege'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.require_decider() FROM PUBLIC;
CREATE TRIGGER z_decider BEFORE UPDATE ON medicuria_hr.leaving_cases FOR EACH ROW EXECUTE FUNCTION medicuria_hr.require_decider('cancelled_by','STAFF_CHANGES');
CREATE TRIGGER z_decider BEFORE INSERT ON medicuria_hr.leave_endings FOR EACH ROW EXECUTE FUNCTION medicuria_hr.require_decider('ended_by','LEAVE');

CREATE FUNCTION medicuria_hr.stand_in_guard() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: a stand-in is ended, never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF current_user<>'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 IF NOT (medicuria_hr.session_holds('medicuria.hr_leader_jobs','DIRECTOR') OR medicuria_hr.session_holds('medicuria.hr_leader_jobs','ADMINISTRATOR')) THEN
  RAISE EXCEPTION 'm24_not_an_approver: only the director or the administrator names or ends a stand-in' USING ERRCODE='insufficient_privilege'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.named_by IS DISTINCT FROM medicuria_hr.session_actor() OR NEW.ended_by IS NOT NULL THEN
   RAISE EXCEPTION 'm24_maker_checker: named_by must be the authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
  IF NEW.user_ref=NEW.named_by OR medicuria_hr.leaving_is_own(NEW.staff_id) THEN
   RAISE EXCEPTION 'm24_decider_is_subject: nobody names themselves as stand-in' USING ERRCODE='insufficient_privilege'; END IF;
  IF NOT EXISTS(SELECT 1 FROM medicuria_hr.staff s WHERE s.id=NEW.staff_id AND s.status='ACTIVE' AND s.user_ref=NEW.user_ref) THEN
   RAISE EXCEPTION 'm24_stand_in: the person must be at work here and have a sign-in' USING ERRCODE='integrity_constraint_violation'; END IF;
  -- Two requests at the same moment are put one after the other, so that a day never has two stand-ins for the same decision.
  PERFORM pg_advisory_xact_lock(hashtextextended('hr-stand-in|'||NEW.facility_id::text,0));
  IF EXISTS(SELECT 1 FROM medicuria_hr.director_stand_ins d WHERE d.cell_id=NEW.cell_id AND d.facility_id=NEW.facility_id AND d.ended_at IS NULL
     AND d.starts_on<=NEW.ends_on AND d.ends_on>=NEW.starts_on AND d.decisions && NEW.decisions) THEN
   RAISE EXCEPTION 'm24_stand_in_overlap: somebody already stands in on these days' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.ended_at IS NOT NULL OR NEW.ended_by IS DISTINCT FROM medicuria_hr.session_actor() OR NEW.version<>OLD.version+1
    OR to_jsonb(NEW)-'ended_by'-'ended_at'-'version' IS DISTINCT FROM to_jsonb(OLD)-'ended_by'-'ended_at'-'version' THEN
  RAISE EXCEPTION 'm24_immutable_record: a stand-in is only ended, once' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.stand_in_guard() FROM PUBLIC;
CREATE TRIGGER director_stand_ins_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.director_stand_ins FOR EACH ROW EXECUTE FUNCTION medicuria_hr.stand_in_guard();

-- Whoever does not decide staff changes now cannot make themselves one of the leaders who do; somebody else changes the list for them.
CREATE FUNCTION medicuria_hr.picked_leaders_guard() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF current_user<>'medicuria_hr_runtime' OR NEW.setting_key<>'staff_change_approvers' THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM unnest(string_to_array(NEW.value #>> '{}',',')) AS p(job) WHERE medicuria_hr.session_holds('medicuria.hr_leader_jobs',p.job))
    AND medicuria_hr.staff_change_capacity() IS NULL THEN
  RAISE EXCEPTION 'm24_not_an_approver: nobody gives themselves the approval of staff changes' USING ERRCODE='insufficient_privilege'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.picked_leaders_guard() FROM PUBLIC;
CREATE TRIGGER picked_leaders BEFORE INSERT OR UPDATE ON medicuria_hr.facility_settings FOR EACH ROW EXECUTE FUNCTION medicuria_hr.picked_leaders_guard();

REVOKE ALL ON FUNCTION medicuria_hr.session_holds(text,text),medicuria_hr.stands_in_for_director(text),medicuria_hr.staff_change_capacity(),medicuria_hr.leave_capacity(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.session_holds(text,text),medicuria_hr.stands_in_for_director(text),medicuria_hr.staff_change_capacity(),medicuria_hr.leave_capacity(uuid) TO medicuria_hr_runtime;

DO $fence$
BEGIN
 IF to_regprocedure('medicuria_hr_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_hr_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
