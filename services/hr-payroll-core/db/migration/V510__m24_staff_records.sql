-- M24 V510 (additive): staff records register for the drawn HR lists that had no table yet, grouped by family:
--  (1) leave family: annual leave plan, short permissions, time off in lieu, lateness and absence follow-up
--  (2) on-call and callbacks
--  (3) contract events: fixed-term renewals, probation reviews, promotions, secondments, acting appointments
--  (4) documents, work permits, clinical privileges, temporary privileges, competencies
--  (5) civil-status changes, dependants, staff-file notes, attachments (reference only) and added records
--  (6) premiums
-- One table, one lifecycle guard: each row is one record of one kind; its drawn fields are a flat JSON object of strings
-- whose keys the service checks per kind; its status moves only along the drawn actions (checked by the service).
-- Session-bound maker-checker (as V002): the creator is the session actor, and every later step is taken by the session
-- actor, who is never the creator: nobody approves, confirms or decides what they recorded themselves.
-- Version note: V510 is the next free number reserved for this change (hr-payroll-core's highest merged is V505).
BEGIN;
CREATE TABLE medicuria_hr.staff_records(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 kind varchar(24) NOT NULL CHECK(kind IN (
  'leave-plan','permissions','time-off','absences',
  'oncall','callbacks',
  'renewals','probation','promotions','secondments','acting',
  'documents','permits','privileges','temporary-privileges','competencies',
  'civil-changes','dependants','note','attachment','fam','edu','skill','past','course',
  'premiums')),
 staff_id uuid,
 status varchar(16) NOT NULL CHECK(status ~ '^[A-Z_]{2,16}$'),
 fields jsonb NOT NULL CHECK(jsonb_typeof(fields)='object' AND length(fields::text)<=8000),
 requested_by uuid NOT NULL,
 last_actor uuid, last_action varchar(24), last_note varchar(300), last_at timestamptz,
 version bigint NOT NULL CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 CHECK(kind IN ('premiums','note','attachment') OR staff_id IS NOT NULL),
 CONSTRAINT staff_record_step_independent CHECK(last_actor IS NULL OR last_actor<>requested_by));
CREATE INDEX staff_records_kind ON medicuria_hr.staff_records(cell_id,facility_id,kind,status,created_at);
CREATE INDEX staff_records_staff ON medicuria_hr.staff_records(cell_id,facility_id,staff_id,kind);

CREATE FUNCTION medicuria_hr.protect_staff_record() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE actor uuid;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: staff records are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF current_user = 'medicuria_hr_runtime' THEN
  actor := medicuria_hr.session_actor();
  IF actor IS NULL THEN RAISE EXCEPTION 'm24_maker_checker: no authenticated actor in the session' USING ERRCODE='insufficient_privilege'; END IF;
 END IF;
 IF TG_OP='INSERT' THEN
  IF actor IS NOT NULL AND NEW.requested_by<>actor THEN RAISE EXCEPTION 'm24_maker_checker: requested_by must be the authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
  IF NEW.last_actor IS NOT NULL OR NEW.version<>1 THEN RAISE EXCEPTION 'm24_invalid_transition: a staff record starts undecided at version 1' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF (NEW.id,NEW.cell_id,NEW.facility_id,NEW.kind,NEW.staff_id,NEW.requested_by,NEW.created_at)
    IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.kind,OLD.staff_id,OLD.requested_by,OLD.created_at)
 THEN RAISE EXCEPTION 'm24_immutable_record: a staff record''s kind, person and maker are immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='RECORDED' THEN RAISE EXCEPTION 'm24_immutable_record: a recorded staff-file entry is final' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm24_stale_version' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF actor IS NOT NULL AND NEW.last_actor IS DISTINCT FROM actor THEN RAISE EXCEPTION 'm24_maker_checker: last_actor must be the authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
 -- earlier field values are kept: a step may add fields, never remove or change one already recorded
 IF NOT (NEW.fields @> OLD.fields) THEN RAISE EXCEPTION 'm24_immutable_record: recorded fields are only ever added to' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER staff_record_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.staff_records
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_staff_record();
REVOKE ALL ON FUNCTION medicuria_hr.protect_staff_record() FROM PUBLIC;
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['staff_records'] LOOP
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
