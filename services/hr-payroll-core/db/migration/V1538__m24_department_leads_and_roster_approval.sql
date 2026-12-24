-- M24 V1538 (additive): assistant heads of department, and a roster made by the department's own head (owner request, 22 December 2026).
--  * department_assistant_changes: who assists the head, with the same history and two-person pattern as department_head_changes (V1520).
--    APPOINT names or replaces the assistant, END leaves the post empty. The latest APPLIED row decides who is assistant.
--  * requested_only on both tables: the appointment was asked for by somebody who may not name a head (an HR officer registering a new
--    person). The service lets only a holder of m24:department_head_manage apply such a row, so registering a person never makes them head.
--  * department_leads(): one place that says who holds each post today and whether the head is away (approved leave, or marked absent).
--    A post counts only while the person still belongs to that department.
--  * rosters: who submitted the roster and in which capacity. The database refuses a review by anybody who prepared or submitted it.
--  * roster swaps: nobody decides a swap of their own shift, or one that gives them a shift.
-- These are safety rules, never settings. Nothing is deleted and no existing row changes. FORCE row-level security on the new table.
BEGIN;

-- ---------------------------------------------------------------- assistants: same shape as V1520
CREATE TABLE medicuria_hr.department_assistant_changes(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 department_id uuid NOT NULL, assistant_staff_id uuid NOT NULL,          -- for END: the person who leaves the post
 action varchar(8) NOT NULL CHECK(action IN ('APPOINT','END')),
 reason varchar(300),
 two_person boolean NOT NULL,
 requested_only boolean NOT NULL DEFAULT false,
 status varchar(10) NOT NULL CHECK(status IN ('PROPOSED','APPLIED','REFUSED')),
 proposed_by uuid NOT NULL, proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid, decided_at timestamptz, decision_note varchar(300),
 applied_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,department_id) REFERENCES medicuria_hr.departments(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,assistant_staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 CHECK(decided_by IS NULL OR decided_by<>proposed_by),
 CHECK(two_person OR (status='APPLIED' AND decided_by IS NULL)),
 CHECK(NOT two_person OR ((status='PROPOSED')=(decided_by IS NULL))),
 CHECK(two_person OR NOT requested_only),
 CHECK((status='APPLIED')=(applied_at IS NOT NULL)),
 CHECK(action='APPOINT' OR length(btrim(COALESCE(reason,'')))>0),
 CHECK(status<>'REFUSED' OR length(btrim(COALESCE(decision_note,'')))>0));
CREATE UNIQUE INDEX department_assistant_one_open ON medicuria_hr.department_assistant_changes(cell_id,facility_id,department_id) WHERE status='PROPOSED';
CREATE INDEX department_assistant_latest ON medicuria_hr.department_assistant_changes(cell_id,facility_id,department_id,applied_at DESC);
CREATE INDEX department_assistant_person ON medicuria_hr.department_assistant_changes(cell_id,facility_id,assistant_staff_id);
CREATE FUNCTION medicuria_hr.protect_department_assistant_change() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'm24_immutable_record: an assistant head change is never deleted' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF OLD.status<>'PROPOSED' OR NEW.status='PROPOSED' OR NEW.version<>OLD.version+1
    OR (NEW.id,NEW.cell_id,NEW.facility_id,NEW.department_id,NEW.assistant_staff_id,NEW.action,NEW.two_person,NEW.requested_only,NEW.proposed_by,NEW.proposed_at,NEW.reason)
       IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.department_id,OLD.assistant_staff_id,OLD.action,OLD.two_person,OLD.requested_only,OLD.proposed_by,OLD.proposed_at,OLD.reason) THEN
  RAISE EXCEPTION 'm24_immutable_record: an assistant head change is only decided once' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER department_assistant_change_protect BEFORE UPDATE OR DELETE ON medicuria_hr.department_assistant_changes
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_department_assistant_change();
REVOKE ALL ON FUNCTION medicuria_hr.protect_department_assistant_change() FROM PUBLIC;
ALTER TABLE medicuria_hr.department_assistant_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.department_assistant_changes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_hr.department_assistant_changes FROM PUBLIC;
CREATE POLICY hr_scoped_access ON medicuria_hr.department_assistant_changes FOR ALL TO medicuria_hr_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_hr.department_assistant_changes TO medicuria_hr_runtime;

ALTER TABLE medicuria_hr.department_head_changes ADD COLUMN requested_only boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT head_request_needs_second_person CHECK(two_person OR NOT requested_only);

-- ---------------------------------------------------------------- who holds each post on a day
-- SECURITY DEFINER for the same reason as self_staff (V365): a head whose own file is CONFIDENTIAL must still be recognised as head.
-- It returns staff ids and yes/no answers only, never a name, and only for the transaction's own cell and facility.
CREATE FUNCTION medicuria_hr.department_leads(p_actor uuid,p_day date)
 RETURNS TABLE(department_id uuid,code varchar,name varchar,closed boolean,
  head_staff_id uuid,head_active boolean,head_away boolean,head_is_actor boolean,
  assistant_staff_id uuid,assistant_active boolean,assistant_is_actor boolean,actor_is_member boolean)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $leads$
  SELECT d.id,d.code,d.name,d.closed,
   h.id,COALESCE(h.status='ACTIVE',false),
   h.id IS NOT NULL AND (h.status<>'ACTIVE'
    OR EXISTS(SELECT 1 FROM medicuria_hr.leave_requests l WHERE l.cell_id=d.cell_id AND l.facility_id=d.facility_id AND l.staff_id=h.id
        AND l.status='APPROVED' AND l.from_date<=p_day AND l.to_date>=p_day)
    OR EXISTS(SELECT 1 FROM medicuria_hr.staff_records r WHERE r.cell_id=d.cell_id AND r.facility_id=d.facility_id AND r.staff_id=h.id
        AND r.kind='absences' AND r.fields->>'date'=to_char(p_day,'YYYY-MM-DD') AND r.fields->>'kind' IN ('ABS','ABANDON'))),
   COALESCE(h.status='ACTIVE' AND h.user_ref=p_actor,false),
   n.id,COALESCE(n.status='ACTIVE',false),COALESCE(n.status='ACTIVE' AND n.user_ref=p_actor,false),
   EXISTS(SELECT 1 FROM medicuria_hr.staff m WHERE m.cell_id=d.cell_id AND m.facility_id=d.facility_id AND m.department_id=d.id AND m.status='ACTIVE' AND m.user_ref=p_actor)
  FROM medicuria_hr.departments d
  LEFT JOIN LATERAL (SELECT c.head_staff_id FROM medicuria_hr.department_head_changes c
    WHERE c.cell_id=d.cell_id AND c.facility_id=d.facility_id AND c.department_id=d.id AND c.status='APPLIED' ORDER BY c.applied_at DESC,c.id LIMIT 1) hc ON true
  LEFT JOIN medicuria_hr.staff h ON h.id=hc.head_staff_id AND h.cell_id=d.cell_id AND h.facility_id=d.facility_id AND h.department_id=d.id AND h.status<>'TERMINATED'
  LEFT JOIN LATERAL (SELECT c.assistant_staff_id,c.action FROM medicuria_hr.department_assistant_changes c
    WHERE c.cell_id=d.cell_id AND c.facility_id=d.facility_id AND c.department_id=d.id AND c.status='APPLIED' ORDER BY c.applied_at DESC,c.id LIMIT 1) ac ON true
  LEFT JOIN medicuria_hr.staff n ON ac.action='APPOINT' AND n.id=ac.assistant_staff_id AND n.cell_id=d.cell_id AND n.facility_id=d.facility_id AND n.department_id=d.id AND n.status<>'TERMINATED'
  WHERE d.cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
   AND d.facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid
 $leads$;
REVOKE ALL ON FUNCTION medicuria_hr.department_leads(uuid,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.department_leads(uuid,date) TO medicuria_hr_runtime;

-- ---------------------------------------------------------------- the rules of an appointment, repeated by the database
-- An ONBOARDING person may be recorded: the post gives no right until the employment is activated (department_leads asks for ACTIVE).
CREATE FUNCTION medicuria_hr.guard_department_lead() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE head boolean := TG_TABLE_NAME='department_head_changes'; person uuid; actor uuid; other uuid;
BEGIN
 IF current_user <> 'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 actor := medicuria_hr.session_actor();
 IF actor IS NULL THEN RAISE EXCEPTION 'm24_maker_checker: no authenticated actor in the session' USING ERRCODE='insufficient_privilege'; END IF;
 IF TG_OP='INSERT' AND NEW.proposed_by<>actor THEN
  RAISE EXCEPTION 'm24_maker_checker: proposed_by must be the authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.requested_only<>OLD.requested_only THEN RAISE EXCEPTION 'm24_immutable_record: requested_only is stamped once' USING ERRCODE='integrity_constraint_violation'; END IF;
  IF NEW.decided_by IS DISTINCT FROM actor THEN RAISE EXCEPTION 'm24_maker_checker: decided_by must be the authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
 END IF;
 IF NEW.status<>'APPLIED' THEN RETURN NEW; END IF;
 IF head THEN person := NEW.head_staff_id;
 ELSE
  IF NEW.action='END' THEN RETURN NEW; END IF;
  person := NEW.assistant_staff_id;
 END IF;
 IF EXISTS(SELECT 1 FROM medicuria_hr.self_staff() s WHERE s.id=person) THEN
  RAISE EXCEPTION 'm24_decider_is_subject: nobody makes themselves head or assistant' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_hr.staff s WHERE s.id=person AND s.department_id=NEW.department_id AND s.status IN ('ACTIVE','ONBOARDING')) THEN
  RAISE EXCEPTION 'm24_department_lead: the person must be staff of the department' USING ERRCODE='integrity_constraint_violation'; END IF;
 SELECT CASE WHEN head THEN l.assistant_staff_id ELSE l.head_staff_id END INTO other
  FROM medicuria_hr.department_leads(actor,current_date) l WHERE l.department_id=NEW.department_id;
 IF other=person THEN
  RAISE EXCEPTION 'm24_department_lead: the same person cannot be head and assistant' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.guard_department_lead() FROM PUBLIC;
CREATE TRIGGER department_head_change_guard BEFORE INSERT OR UPDATE ON medicuria_hr.department_head_changes
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.guard_department_lead();
CREATE TRIGGER department_assistant_change_guard BEFORE INSERT OR UPDATE ON medicuria_hr.department_assistant_changes
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.guard_department_lead();

-- ---------------------------------------------------------------- rosters: submitter, capacity, independent review
ALTER TABLE medicuria_hr.rosters
 ADD COLUMN submitted_by uuid, ADD COLUMN submitted_at timestamptz,
 ADD COLUMN created_as varchar(12) CHECK(created_as IN ('HR','HEAD','ASSISTANT','ACTING_HEAD')),
 ADD COLUMN submitted_as varchar(12) CHECK(submitted_as IN ('HR','HEAD','ASSISTANT','ACTING_HEAD')),
 ADD CONSTRAINT roster_reviewer_not_submitter CHECK(reviewed_by IS NULL OR submitted_by IS NULL OR reviewed_by<>submitted_by),
 ADD CONSTRAINT roster_submitter_dated CHECK((submitted_by IS NULL)=(submitted_at IS NULL));

-- Somebody acting as head or assistant must hold that post in the roster's own department at that moment.
CREATE FUNCTION medicuria_hr.guard_roster_lead() RETURNS trigger LANGUAGE plpgsql AS $t$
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
REVOKE ALL ON FUNCTION medicuria_hr.guard_roster_lead() FROM PUBLIC;
CREATE TRIGGER rosters_02_department_lead BEFORE INSERT OR UPDATE ON medicuria_hr.rosters FOR EACH ROW EXECUTE FUNCTION medicuria_hr.guard_roster_lead();

-- ---------------------------------------------------------------- swaps: never one's own
CREATE FUNCTION medicuria_hr.refuse_swap_decider_is_party() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF current_user <> 'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 IF OLD.decided_by IS NULL AND NEW.decided_by IS NOT NULL
    AND EXISTS(SELECT 1 FROM medicuria_hr.self_staff() s WHERE s.id IN (NEW.staff_id,NEW.colleague_staff_id)) THEN
  RAISE EXCEPTION 'm24_decider_is_subject: nobody decides a swap they take part in' USING ERRCODE='insufficient_privilege'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.refuse_swap_decider_is_party() FROM PUBLIC;
CREATE TRIGGER roster_swap_decider_not_party BEFORE UPDATE ON medicuria_hr.roster_swap_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.refuse_swap_decider_is_party();

-- the cell write fence covers every table; attaching again skips the fenced ones
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_hr_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_hr_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
