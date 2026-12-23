-- M11: a positive culture, a malaria film or any other result in words is never compared with a critical limit, so no alert followed it. Laboratory
-- staff can now mark such a result (or any value without a limit) as critical, with the reason. It is the same alert as for a value outside a critical
-- limit: the ordering doctor is told at once, it stays open until a person acknowledges it, and it escalates after the same time.
-- The alert says who marked it and why; both are written once. The result itself is not changed.
BEGIN;
ALTER TABLE lab_critical_notifications DROP CONSTRAINT lab_critical_notifications_interpretation_check;
ALTER TABLE lab_critical_notifications
 ADD COLUMN marked_by uuid,
 ADD COLUMN mark_reason text,
 ADD CONSTRAINT lab_critical_notifications_interpretation_check CHECK (interpretation IN ('CRITICAL_LOW','CRITICAL_HIGH','CRITICAL_MARKED')),
 ADD CONSTRAINT lab_critical_notifications_mark_check CHECK (
  (interpretation='CRITICAL_MARKED')=(marked_by IS NOT NULL) AND (marked_by IS NULL)=(mark_reason IS NULL)
  AND (mark_reason IS NULL OR length(btrim(mark_reason)) BETWEEN 2 AND 300));
CREATE FUNCTION lab_critical_mark_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF ROW(NEW.marked_by,NEW.mark_reason) IS DISTINCT FROM ROW(OLD.marked_by,OLD.mark_reason) THEN
   RAISE EXCEPTION 'who marked a result critical, and why, is final' USING ERRCODE='23514';
  END IF;
 ELSIF NEW.interpretation='CRITICAL_MARKED' AND NOT EXISTS (SELECT 1 FROM lab_results r WHERE r.tenant_id=NEW.tenant_id AND r.facility_id=NEW.facility_id
   AND r.result_id=NEW.result_id AND r.status IN ('ENTERED','VERIFIED') AND r.value_kind<>'NOT_PERFORMED') THEN
  RAISE EXCEPTION 'only a current result with a value can be marked critical' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_critical_mark_guard BEFORE INSERT OR UPDATE ON lab_critical_notifications FOR EACH ROW EXECUTE FUNCTION lab_critical_mark_guard();
COMMIT;
