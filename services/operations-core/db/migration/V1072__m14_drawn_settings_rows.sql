-- MEDICURIA V1072 (M14, additive): the drawn theatre settings rows become real (drawing 13-theatre.html, Settings).
--  * "Time between two cases": setting theatre_turnover_minutes (default 30) is stamped on the booked case (turnover_minutes) and a room
--    clash now includes that gap. The database repeats the Java check from the stamped value.
--  * "Usual minutes" / "Usual duration, used to find room clashes.": PROCEDURE configuration entries carry usual_minutes, fixed once proposed.
--  * "Recovery score needed to leave": setting theatre_recovery_score_to_leave (default 9 of 10). A recovery assessment may carry the
--    Aldrete score; a handover request stamps the minimum and the database refuses it when the latest score is missing or lower.
--  * "Emergency consent exception confirmed within": setting theatre_consent_exception_confirm_hours (default 24). A CONSENT exception
--    gets confirm_due_at at recording; the second person's approval is its confirmation ("Confirm the exception", "Your confirmation"),
--    with a note. A confirmation after the due time is still recorded and shown as late; neither column can be changed afterwards.
BEGIN;

ALTER TABLE medicuria_operations.m14_cases ADD COLUMN turnover_minutes smallint CHECK(turnover_minutes BETWEEN 0 AND 240);
CREATE FUNCTION medicuria_operations.m14_case_turnover_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE gap interval;
BEGIN
 IF NEW.state IN('BOOKED','PRE_OP_VERIFIED','IN_PROCEDURE') AND COALESCE(NEW.turnover_minutes,0)>0 AND NEW.room_code IS NOT NULL THEN
  gap:=make_interval(mins=>NEW.turnover_minutes);
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.cell_id::text||NEW.facility_id::text||NEW.room_code,14));
  IF EXISTS(SELECT 1 FROM medicuria_operations.m14_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.room_code=NEW.room_code
     AND c.case_id<>NEW.case_id AND c.state IN('BOOKED','PRE_OP_VERIFIED','IN_PROCEDURE')
     AND c.scheduled_start<NEW.scheduled_end+gap AND NEW.scheduled_start<c.scheduled_end+gap) THEN
   RAISE EXCEPTION 'm14_room_turnover_conflict'; END IF;
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_case_turnover_guard BEFORE INSERT OR UPDATE ON medicuria_operations.m14_cases FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_case_turnover_guard();
REVOKE ALL ON FUNCTION medicuria_operations.m14_case_turnover_guard() FROM PUBLIC;

ALTER TABLE medicuria_operations.m14_config_entries ADD COLUMN usual_minutes smallint CHECK(usual_minutes BETWEEN 1 AND 1440);
ALTER TABLE medicuria_operations.m14_config_entries ADD CONSTRAINT m14_cfg_usual_minutes_procedure CHECK(usual_minutes IS NULL OR kind='PROCEDURE');

ALTER TABLE medicuria_operations.m14_recovery_assessments ADD COLUMN aldrete_score smallint CHECK(aldrete_score BETWEEN 0 AND 10);
ALTER TABLE medicuria_operations.m14_handover_requests ADD COLUMN min_aldrete smallint CHECK(min_aldrete BETWEEN 0 AND 10);
CREATE FUNCTION medicuria_operations.m14_handover_score_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE latest smallint;
BEGIN
 IF NEW.min_aldrete IS NOT NULL THEN
  SELECT r.aldrete_score INTO latest FROM medicuria_operations.m14_recovery_assessments r WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id
   AND r.case_id=NEW.case_id AND r.aldrete_score IS NOT NULL ORDER BY r.assessed_at DESC,r.assessment_id DESC LIMIT 1;
  IF latest IS NULL THEN RAISE EXCEPTION 'm14_recovery_score_missing'; END IF;
  IF latest<NEW.min_aldrete THEN RAISE EXCEPTION 'm14_recovery_score_too_low'; END IF;
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_handover_score_guard BEFORE INSERT ON medicuria_operations.m14_handover_requests FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_handover_score_guard();
REVOKE ALL ON FUNCTION medicuria_operations.m14_handover_score_guard() FROM PUBLIC;

ALTER TABLE medicuria_operations.m14_emergency_exceptions ADD COLUMN confirm_due_at timestamptz, ADD COLUMN approval_note varchar(500);
ALTER TABLE medicuria_operations.m14_emergency_exceptions ADD CONSTRAINT m14_exc_confirm_due_consent CHECK(confirm_due_at IS NULL OR scope='CONSENT');
ALTER TABLE medicuria_operations.m14_emergency_exceptions ADD CONSTRAINT m14_exc_consent_note CHECK(scope<>'CONSENT' OR approved_by IS NULL OR approval_note IS NULL OR length(btrim(approval_note))>=3);

-- Fixed-once columns: the stamped values never change after insert (the V081/V080/V082 guards do not list these new columns).
CREATE FUNCTION medicuria_operations.m14_v1072_fixed() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_TABLE_NAME='m14_config_entries' AND NEW.usual_minutes IS DISTINCT FROM OLD.usual_minutes THEN RAISE EXCEPTION 'm14_config_frozen'; END IF;
 IF TG_TABLE_NAME='m14_emergency_exceptions' AND (NEW.confirm_due_at IS DISTINCT FROM OLD.confirm_due_at
    OR (OLD.approved_by IS NOT NULL AND NEW.approval_note IS DISTINCT FROM OLD.approval_note)) THEN RAISE EXCEPTION 'm14_exception_frozen'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_config_usual_minutes_fixed BEFORE UPDATE ON medicuria_operations.m14_config_entries FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_v1072_fixed();
CREATE TRIGGER m14_exception_due_fixed BEFORE UPDATE ON medicuria_operations.m14_emergency_exceptions FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_v1072_fixed();
REVOKE ALL ON FUNCTION medicuria_operations.m14_v1072_fixed() FROM PUBLIC;
COMMIT;
