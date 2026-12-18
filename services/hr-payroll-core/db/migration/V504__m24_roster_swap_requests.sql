-- M24 V504 (additive): roster shift swap requests. A staff member (or HR for them) asks a colleague to take one of
-- their published/draft shifts; a second, independent person (roster reviewer) approves or refuses. On approval the
-- service re-points the shift to the colleague and re-checks the roster; a refused or unapplied request changes nothing.
-- Version note: V504 is the next free number in hr-payroll-core (this service's highest is V503); numbers are unique
-- per service. Apply with the DATABASE MIGRATION role after V503.
BEGIN;
CREATE TABLE medicuria_hr.roster_swap_requests(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 roster_id uuid NOT NULL, shift_id uuid NOT NULL,
 staff_id uuid NOT NULL,                                    -- whose shift it is (the asker)
 colleague_staff_id uuid NOT NULL,                          -- the colleague who would take it
 reason varchar(300) NOT NULL CHECK(length(btrim(reason)) BETWEEN 5 AND 300),
 status varchar(10) NOT NULL CHECK(status IN ('REQUESTED','APPROVED','REJECTED')),
 requested_by uuid NOT NULL, decided_by uuid, decided_at timestamptz, decision_note varchar(300),
 version bigint NOT NULL CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,roster_id) REFERENCES medicuria_hr.rosters(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,shift_id) REFERENCES medicuria_hr.roster_shifts(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,colleague_staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 CHECK(colleague_staff_id<>staff_id),
 CONSTRAINT swap_checker_independent CHECK(decided_by IS NULL OR decided_by<>requested_by),
 CONSTRAINT swap_decided CHECK((status='REQUESTED')=(decided_by IS NULL)));
CREATE UNIQUE INDEX one_open_swap_per_shift ON medicuria_hr.roster_swap_requests(cell_id,facility_id,shift_id) WHERE status='REQUESTED';
CREATE INDEX roster_swaps_staff ON medicuria_hr.roster_swap_requests(cell_id,facility_id,staff_id,status);
CREATE INDEX roster_swaps_colleague ON medicuria_hr.roster_swap_requests(cell_id,facility_id,colleague_staff_id,status);
CREATE INDEX roster_swaps_roster ON medicuria_hr.roster_swap_requests(cell_id,facility_id,roster_id);
CREATE INDEX roster_swaps_shift ON medicuria_hr.roster_swap_requests(cell_id,facility_id,shift_id);
-- session-bound maker-checker as in V002: the requester is the session actor, the decider is the session actor and never the requester
CREATE TRIGGER roster_swap_maker_checker BEFORE INSERT OR UPDATE ON medicuria_hr.roster_swap_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.bind_maker_checker('requested_by','decided_by');
-- Lifecycle guard (as protect_staff_credential, V365): a request starts REQUESTED, its content is immutable, it only moves
-- REQUESTED -> APPROVED or REJECTED once, and it is never deleted.
CREATE FUNCTION medicuria_hr.protect_roster_swap() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: swap requests are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'REQUESTED' THEN RAISE EXCEPTION 'm24_invalid_transition: a swap request starts REQUESTED' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF (NEW.id,NEW.cell_id,NEW.facility_id,NEW.roster_id,NEW.shift_id,NEW.staff_id,NEW.colleague_staff_id,NEW.reason,NEW.requested_by,NEW.created_at)
    IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.roster_id,OLD.shift_id,OLD.staff_id,OLD.colleague_staff_id,OLD.reason,OLD.requested_by,OLD.created_at)
 THEN RAISE EXCEPTION 'm24_immutable_record: a swap request''s content is immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status<>OLD.status AND NOT (OLD.status='REQUESTED' AND NEW.status IN ('APPROVED','REJECTED'))
 THEN RAISE EXCEPTION 'm24_invalid_transition: swap request % -> %',OLD.status,NEW.status USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status<>'REQUESTED' AND NEW IS DISTINCT FROM OLD
 THEN RAISE EXCEPTION 'm24_immutable_record: a decided swap request is final' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER roster_swap_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.roster_swap_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_roster_swap();
REVOKE ALL ON FUNCTION medicuria_hr.protect_roster_swap() FROM PUBLIC;
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['roster_swap_requests'] LOOP
  EXECUTE format('ALTER TABLE medicuria_hr.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_hr.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_hr.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY hr_scoped_access ON medicuria_hr.%I FOR ALL TO medicuria_hr_runtime '||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON medicuria_hr.%I TO medicuria_hr_runtime',rel);
 END LOOP;
END $rls$;
SELECT medicuria_hr_fence.m39_attach_cell_write_fence();
COMMIT;
