-- MEDICURIA V1530 (M24, additive): a death-in-service file (staff_records kind 'deaths', 9-hr.html) starts RECORDED and then moves
-- through its drawn steps (compute dues, approve, pay; StaffRecordService.SPECS). V510 made every RECORDED row final, which suited the
-- plain staff-file entries (note, attachment, fam, edu, skill, past, course) but blocked the deaths workflow at its first step.
-- RECORDED stays final for every other kind. Nothing else changes: rows are never deleted, kind, person and maker are immutable,
-- versions step by one, the last actor is the authenticated actor and recorded fields are only ever added to.
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_hr.protect_staff_record() RETURNS trigger LANGUAGE plpgsql AS $t$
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
 IF OLD.status='RECORDED' AND OLD.kind<>'deaths' THEN RAISE EXCEPTION 'm24_immutable_record: a recorded staff-file entry is final' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm24_stale_version' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF actor IS NOT NULL AND NEW.last_actor IS DISTINCT FROM actor THEN RAISE EXCEPTION 'm24_maker_checker: last_actor must be the authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT (NEW.fields @> OLD.fields) THEN RAISE EXCEPTION 'm24_immutable_record: recorded fields are only ever added to' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.protect_staff_record() FROM PUBLIC;
COMMIT;
