-- M24 V1539 (additive): one leaving case per person who leaves the hospital (owner request, 22 December 2026).
--  * leaving_cases: opened by every request to end an employment (staff_changes TERMINATE), whichever screen made it, and kept in step with
--    the decision on that request. Holds the last working day, an urgent removal, and the end of the checklist.
--  * leaving_steps: who confirmed which step, and when. Rows are only added; the latest row of a step counts.
--  * leaving_access_orders: the hand-off to the sign-in service (suspend, close, ask to open again). The row id is the command id of every
--    try, so a repeated try never acts twice. Until the sign-in service has answered, the order stays WAITING and the screens say so.
--  * single_person_allowed on staff_changes: the hospital's own choice (leaving_second_person_required = 0), stamped when the request is made.
-- Never settings: nobody records, approves or confirms anything about their own leaving; rows are never deleted.
-- Nothing about the person is removed: the staff record, its history, signatures and audit stay.
BEGIN;

CREATE TABLE medicuria_hr.leaving_cases(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, staff_id uuid NOT NULL, change_id uuid NOT NULL,
 reason_kind varchar(16) NOT NULL DEFAULT 'OTHER' CHECK(reason_kind IN ('RESIGNATION','END_OF_CONTRACT','RETIREMENT','DISMISSAL','DEATH','TRANSFER_OUT','OTHER')),
 reason varchar(300) NOT NULL CHECK(length(btrim(reason))>0),
 last_day date NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN ('REQUESTED','APPROVED','REFUSED','CANCELLED','COMPLETED')),
 recorded_by uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 second_person_required boolean NOT NULL DEFAULT true,
 decided_by uuid, decided_at timestamptz,
 -- An urgent removal takes the sign-in away at once; it never waits for the checklist or for the second person.
 urgent_at timestamptz, urgent_by uuid, urgent_reason varchar(300),
 -- Worked out when the case is approved: the last day at the hospital's hour. An urgent removal closes the access earlier.
 employment_ends_at timestamptz, access_ends_at timestamptz,
 cancelled_by uuid, cancelled_at timestamptz, cancel_reason varchar(300),
 required_steps varchar(200), completed_by uuid, completed_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,id), UNIQUE(cell_id,facility_id,change_id),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,change_id) REFERENCES medicuria_hr.staff_changes(cell_id,facility_id,id),
 CONSTRAINT leaving_decider_independent CHECK(decided_by IS NULL OR decided_by<>recorded_by),
 CONSTRAINT leaving_second_person CHECK(status NOT IN ('APPROVED','COMPLETED') OR NOT second_person_required OR decided_by IS NOT NULL),
 CONSTRAINT leaving_urgent_whole CHECK((urgent_at IS NULL)=(urgent_by IS NULL) AND (urgent_at IS NULL OR length(btrim(COALESCE(urgent_reason,'')))>=5)),
 CONSTRAINT leaving_cancel_whole CHECK((status='CANCELLED')=(cancelled_at IS NOT NULL) AND (cancelled_at IS NULL)=(cancelled_by IS NULL)
  AND (cancelled_at IS NULL OR length(btrim(COALESCE(cancel_reason,'')))>=5)),
 CONSTRAINT leaving_complete_whole CHECK((status='COMPLETED')=(completed_at IS NOT NULL) AND (completed_at IS NULL)=(completed_by IS NULL)
  AND (completed_at IS NULL OR required_steps IS NOT NULL)));
CREATE UNIQUE INDEX leaving_one_open ON medicuria_hr.leaving_cases(cell_id,facility_id,staff_id) WHERE status IN ('REQUESTED','APPROVED');
CREATE INDEX leaving_cases_staff ON medicuria_hr.leaving_cases(cell_id,facility_id,staff_id,recorded_at DESC);
CREATE INDEX leaving_cases_day ON medicuria_hr.leaving_cases(cell_id,facility_id,status,last_day);

CREATE TABLE medicuria_hr.leaving_steps(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, case_id uuid NOT NULL,
 step varchar(16) NOT NULL CHECK(step IN ('TASKS','ROSTER','HEAD_ROLE','CLINICAL_WORK','FINAL_PAY','EQUIPMENT','DOCUMENTS')),
 state varchar(10) NOT NULL CHECK(state IN ('DONE','NOT_NEEDED','OPEN')),
 note varchar(500), confirmed_by uuid NOT NULL, confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_hr.leaving_cases(cell_id,facility_id,id),
 -- "Not needed", a step opened again, and the hand-over of clinical work always say why or to whom.
 CONSTRAINT leaving_step_note CHECK((state='DONE' AND step<>'CLINICAL_WORK') OR length(btrim(COALESCE(note,'')))>=5));
CREATE INDEX leaving_steps_case ON medicuria_hr.leaving_steps(cell_id,facility_id,case_id,step,confirmed_at DESC);

CREATE TABLE medicuria_hr.leaving_access_orders(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, case_id uuid NOT NULL,
 action varchar(8) NOT NULL CHECK(action IN ('SUSPEND','CLOSE','REOPEN')),
 authorised_by uuid NOT NULL, ordered_at timestamptz NOT NULL DEFAULT clock_timestamp(), due_at timestamptz NOT NULL,
 state varchar(10) NOT NULL DEFAULT 'WAITING' CHECK(state IN ('WAITING','CONFIRMED','WITHDRAWN')),
 attempts int NOT NULL DEFAULT 0 CHECK(attempts>=0), next_attempt_at timestamptz NOT NULL,
 last_error varchar(60), result varchar(20), confirmed_at timestamptz,
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_hr.leaving_cases(cell_id,facility_id,id),
 CONSTRAINT leaving_order_confirmed CHECK((state='CONFIRMED')=(confirmed_at IS NOT NULL) AND (confirmed_at IS NULL)=(result IS NULL)));
CREATE UNIQUE INDEX leaving_order_once ON medicuria_hr.leaving_access_orders(cell_id,facility_id,case_id,action) WHERE state<>'WITHDRAWN';
CREATE INDEX leaving_order_waiting ON medicuria_hr.leaving_access_orders(next_attempt_at) WHERE state='WAITING';

-- ---------------------------------------------------------------- one person may end an employment only where the hospital chose so
ALTER TABLE medicuria_hr.staff_changes ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_hr.staff_changes DROP CONSTRAINT change_decided;
ALTER TABLE medicuria_hr.staff_changes ADD CONSTRAINT change_decided
 CHECK((status='REQUESTED')=(decided_by IS NULL) OR (single_person_allowed AND kind='TERMINATE' AND decided_by IS NULL));

-- True when the signed-in person is the one the record is about. SECURITY DEFINER: a confidential file must still be recognised.
CREATE FUNCTION medicuria_hr.leaving_is_own(p_staff uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $f$
 SELECT EXISTS(SELECT 1 FROM medicuria_hr.staff s WHERE s.id=p_staff AND s.user_ref=medicuria_hr.session_actor()
  AND s.cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND s.facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
$f$;
REVOKE ALL ON FUNCTION medicuria_hr.leaving_is_own(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.leaving_is_own(uuid) TO medicuria_hr_runtime;

-- ---------------------------------------------------------------- every request to end an employment opens a case and keeps it in step
CREATE FUNCTION medicuria_hr.leaving_guard_change() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE needs text;
BEGIN
 IF NEW.kind<>'TERMINATE' THEN
  IF NEW.single_person_allowed THEN RAISE EXCEPTION 'm24_leaving: only a leaving may be decided by one person' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF current_user<>'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 IF medicuria_hr.leaving_is_own(NEW.staff_id) THEN
  RAISE EXCEPTION 'm24_decider_is_subject: nobody records or decides their own leaving' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT f.value::text INTO needs FROM medicuria_hr.facility_settings f WHERE f.setting_key='leaving_second_person_required';
  NEW.single_person_allowed := COALESCE(needs,'1')='0';
 ELSIF NEW.single_person_allowed IS DISTINCT FROM OLD.single_person_allowed THEN
  RAISE EXCEPTION 'm24_immutable_record: the approval rule is stamped once' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.leaving_guard_change() FROM PUBLIC;
CREATE TRIGGER staff_changes_02_leaving BEFORE INSERT OR UPDATE ON medicuria_hr.staff_changes FOR EACH ROW EXECUTE FUNCTION medicuria_hr.leaving_guard_change();

CREATE FUNCTION medicuria_hr.leaving_follow_change() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='INSERT' THEN
  INSERT INTO medicuria_hr.leaving_cases(id,cell_id,facility_id,staff_id,change_id,reason,last_day,status,recorded_by,second_person_required)
   VALUES(NEW.id,NEW.cell_id,NEW.facility_id,NEW.staff_id,NEW.id,NEW.reason,NEW.effective_date,'REQUESTED',NEW.requested_by,NOT NEW.single_person_allowed);
 ELSIF OLD.status='REQUESTED' AND NEW.status IN ('SCHEDULED','APPLIED','REJECTED') THEN
  UPDATE medicuria_hr.leaving_cases SET status=CASE WHEN NEW.status='REJECTED' THEN 'REFUSED' ELSE 'APPROVED' END,
   decided_by=NEW.decided_by,decided_at=clock_timestamp(),version=version+1
   WHERE change_id=NEW.id AND cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND status='REQUESTED';
 END IF;
 RETURN NULL;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.leaving_follow_change() FROM PUBLIC;
CREATE TRIGGER staff_changes_leaving_case AFTER INSERT OR UPDATE ON medicuria_hr.staff_changes
 FOR EACH ROW WHEN (NEW.kind='TERMINATE') EXECUTE FUNCTION medicuria_hr.leaving_follow_change();

-- ---------------------------------------------------------------- the rules of a case, repeated by the database
CREATE FUNCTION medicuria_hr.leaving_guard_case() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE actor uuid; missing text;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: a leaving case is never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF current_user<>'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 actor := medicuria_hr.session_actor();
 IF actor IS NULL THEN RAISE EXCEPTION 'm24_maker_checker: no authenticated actor in the session' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF medicuria_hr.leaving_is_own(NEW.staff_id) THEN
  RAISE EXCEPTION 'm24_decider_is_subject: nobody acts on their own leaving' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.recorded_by<>actor OR NEW.status<>'REQUESTED' THEN RAISE EXCEPTION 'm24_maker_checker: recorded_by must be the authenticated actor' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF (NEW.id,NEW.cell_id,NEW.facility_id,NEW.staff_id,NEW.change_id,NEW.reason,NEW.last_day,NEW.recorded_by,NEW.recorded_at,NEW.second_person_required)
   IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.staff_id,OLD.change_id,OLD.reason,OLD.last_day,OLD.recorded_by,OLD.recorded_at,OLD.second_person_required)
   OR NEW.version<>OLD.version+1 OR OLD.status IN ('REFUSED','CANCELLED','COMPLETED') THEN
  RAISE EXCEPTION 'm24_immutable_record: this part of a leaving case does not change' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (NEW.decided_by IS DISTINCT FROM OLD.decided_by AND (OLD.decided_by IS NOT NULL OR NEW.decided_by IS DISTINCT FROM actor))
   OR (NEW.urgent_by IS DISTINCT FROM OLD.urgent_by AND (OLD.urgent_by IS NOT NULL OR NEW.urgent_by IS DISTINCT FROM actor))
   OR (NEW.cancelled_by IS NOT NULL AND NEW.cancelled_by<>actor) OR (NEW.completed_by IS NOT NULL AND NEW.completed_by<>actor) THEN
  RAISE EXCEPTION 'm24_maker_checker: a decision carries the authenticated actor' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status<>OLD.status AND NOT ((OLD.status='REQUESTED' AND NEW.status IN ('APPROVED','REFUSED')) OR (OLD.status='APPROVED' AND NEW.status IN ('CANCELLED','COMPLETED'))) THEN
  RAISE EXCEPTION 'm24_invalid_transition: leaving % -> %',OLD.status,NEW.status USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status='COMPLETED' THEN
  -- Complete only when every required step is confirmed and the sign-in service has answered that the access is closed.
  SELECT string_agg(r.step,',') INTO missing FROM unnest(string_to_array(NEW.required_steps,',')) r(step)
   WHERE COALESCE((SELECT s.state FROM medicuria_hr.leaving_steps s WHERE s.case_id=NEW.id AND s.step=r.step ORDER BY s.confirmed_at DESC,s.id LIMIT 1),'OPEN')='OPEN';
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'm24_leaving_steps_open: %',missing USING ERRCODE='integrity_constraint_violation'; END IF;
  IF NOT EXISTS(SELECT 1 FROM medicuria_hr.leaving_access_orders o WHERE o.case_id=NEW.id AND o.action='CLOSE' AND o.state='CONFIRMED') THEN
   RAISE EXCEPTION 'm24_leaving_access_open: the sign-in service has not confirmed the closure' USING ERRCODE='integrity_constraint_violation'; END IF;
 END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.leaving_guard_case() FROM PUBLIC;
CREATE TRIGGER leaving_cases_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.leaving_cases FOR EACH ROW EXECUTE FUNCTION medicuria_hr.leaving_guard_case();

CREATE FUNCTION medicuria_hr.leaving_guard_part() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE c medicuria_hr.leaving_cases;
BEGIN
 IF TG_OP='DELETE' OR (TG_TABLE_NAME='leaving_steps' AND TG_OP='UPDATE') THEN
  RAISE EXCEPTION 'm24_immutable_record: % are only added to',TG_TABLE_NAME USING ERRCODE='integrity_constraint_violation'; END IF;
 IF current_user<>'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 SELECT * INTO c FROM medicuria_hr.leaving_cases WHERE id=NEW.case_id;
 IF NOT FOUND OR medicuria_hr.leaving_is_own(c.staff_id) THEN
  RAISE EXCEPTION 'm24_decider_is_subject: nobody acts on their own leaving' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_TABLE_NAME='leaving_steps' THEN
  IF NEW.confirmed_by IS DISTINCT FROM medicuria_hr.session_actor() THEN RAISE EXCEPTION 'm24_maker_checker: confirmed_by must be the authenticated actor' USING ERRCODE='integrity_constraint_violation'; END IF;
  IF c.status NOT IN ('REQUESTED','APPROVED') THEN RAISE EXCEPTION 'm24_invalid_transition: the case is finished' USING ERRCODE='integrity_constraint_violation'; END IF;
 ELSIF TG_OP='INSERT' THEN
  IF NEW.authorised_by IS DISTINCT FROM medicuria_hr.session_actor() THEN RAISE EXCEPTION 'm24_maker_checker: authorised_by must be the authenticated actor' USING ERRCODE='integrity_constraint_violation'; END IF;
 ELSIF OLD.state<>'WAITING' OR (NEW.id,NEW.case_id,NEW.action,NEW.authorised_by,NEW.due_at,NEW.ordered_at) IS DISTINCT FROM (OLD.id,OLD.case_id,OLD.action,OLD.authorised_by,OLD.due_at,OLD.ordered_at) THEN
  RAISE EXCEPTION 'm24_immutable_record: an answered access order does not change' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.leaving_guard_part() FROM PUBLIC;
CREATE TRIGGER leaving_steps_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.leaving_steps FOR EACH ROW EXECUTE FUNCTION medicuria_hr.leaving_guard_part();
CREATE TRIGGER leaving_orders_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.leaving_access_orders FOR EACH ROW EXECUTE FUNCTION medicuria_hr.leaving_guard_part();

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['leaving_cases','leaving_steps','leaving_access_orders'] LOOP
  EXECUTE format('ALTER TABLE medicuria_hr.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_hr.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_hr.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY hr_scoped_access ON medicuria_hr.%I FOR ALL TO medicuria_hr_runtime '||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON medicuria_hr.%I TO medicuria_hr_runtime',rel);
 END LOOP;
END $rls$;

-- What the background step has to do now, over all facilities: identifiers only, no name and no reason.
--  PLAN: an approved case whose access end is not worked out yet (it was approved on another screen).
--  END:  the last day is over and the employment still has to be ended.   SEND: an access order is due.
CREATE FUNCTION medicuria_hr.leaving_work(p_limit int) RETURNS TABLE(cell_id uuid,facility_id uuid,work text,id uuid,on_behalf_of uuid)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $f$
 (SELECT c.cell_id,c.facility_id,'PLAN',c.id,COALESCE(c.decided_by,c.recorded_by) FROM medicuria_hr.leaving_cases c
   WHERE c.status='APPROVED' AND c.access_ends_at IS NULL ORDER BY c.recorded_at LIMIT p_limit)
 UNION ALL
 (SELECT c.cell_id,c.facility_id,'END',c.id,COALESCE(c.decided_by,c.recorded_by) FROM medicuria_hr.leaving_cases c JOIN medicuria_hr.staff_changes h ON h.id=c.change_id
   WHERE c.status='APPROVED' AND h.status='SCHEDULED' AND c.employment_ends_at<=clock_timestamp() ORDER BY c.employment_ends_at LIMIT p_limit)
 UNION ALL
 (SELECT o.cell_id,o.facility_id,'SEND',o.id,o.authorised_by FROM medicuria_hr.leaving_access_orders o
   WHERE o.state='WAITING' AND o.due_at<=clock_timestamp() AND o.next_attempt_at<=clock_timestamp() ORDER BY (o.action='REOPEN'),o.next_attempt_at LIMIT p_limit)
$f$;
REVOKE ALL ON FUNCTION medicuria_hr.leaving_work(int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.leaving_work(int) TO medicuria_hr_runtime;

-- Requests to end an employment that are open today get their case, so nobody already leaving is missing from the list.
INSERT INTO medicuria_hr.leaving_cases(id,cell_id,facility_id,staff_id,change_id,reason,last_day,status,recorded_by,recorded_at,decided_by,decided_at)
 SELECT c.id,c.cell_id,c.facility_id,c.staff_id,c.id,c.reason,c.effective_date,CASE c.status WHEN 'REQUESTED' THEN 'REQUESTED' ELSE 'APPROVED' END,
  c.requested_by,c.created_at,c.decided_by,c.decided_at
 FROM medicuria_hr.staff_changes c WHERE c.kind='TERMINATE' AND c.status IN ('REQUESTED','SCHEDULED') ON CONFLICT DO NOTHING;

DO $fence$
BEGIN
 IF to_regprocedure('medicuria_hr_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_hr_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
