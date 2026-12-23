-- MEDICURIA V1252 - M11: who may record the telephone call about a critical result of a paper request (V1250).
-- The outside doctor has no account, so the call is kept against the person who entered the request (recipient_id of the alert). Until now that person could
-- not record the call, and somebody alone on duty at night could not tell the doctor.
--   paper_call_second_person  lab.paperRequestCallSecondPerson: another person must record that call. Default OFF: the same person may.
-- As V1221: the database stamps the choice in force on the call and on the acknowledgement, never the caller, and a CHECK compares it with the two people on
-- the row, so both stay readable for ever. It applies only to a paper request and only to its own outside doctor: nobody records telling themselves otherwise.
-- No grant: lab_settings_versions and lab_critical_attempts have table-wide INSERT for the runtime role, and it has no UPDATE right on the stamps (R093).
-- Rollback: DROP both triggers and functions, restore the V1167 channel check, DROP the three columns.
BEGIN;
ALTER TABLE lab_settings_versions ADD COLUMN paper_call_second_person boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN lab_settings_versions.paper_call_second_person IS 'lab.paperRequestCallSecondPerson: true = another person than the one who entered a paper request records the call to its doctor; false = the same person may';
ALTER TABLE lab_critical_attempts ADD COLUMN same_person_call_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE lab_critical_notifications ADD COLUMN same_person_call_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN lab_critical_attempts.same_person_call_allowed IS 'the person who entered the paper request was allowed to record this call to its outside doctor; written by the database';
COMMENT ON COLUMN lab_critical_notifications.same_person_call_allowed IS 'the person who entered the paper request was allowed to record this telephoned acknowledgement; written by the database';

CREATE FUNCTION lab_critical_attempt_same_person_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 NEW.same_person_call_allowed := EXISTS (SELECT 1 FROM lab_critical_notifications n
   JOIN lab_orders o ON o.tenant_id = n.tenant_id AND o.facility_id = n.facility_id AND o.order_id = n.order_id
   WHERE n.tenant_id = NEW.tenant_id AND n.facility_id = NEW.facility_id AND n.notification_id = NEW.notification_id
    AND n.recipient_id = NEW.reached_staff_id AND o.outside_doctor_name IS NOT NULL)
  AND NOT coalesce((SELECT s.paper_call_second_person FROM lab_settings_versions s
   WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id ORDER BY s.version DESC LIMIT 1), false);
 RETURN NEW;
END
$stamp$;
REVOKE ALL ON FUNCTION lab_critical_attempt_same_person_stamp() FROM PUBLIC;
CREATE TRIGGER lab_critical_attempt_same_person_stamp BEFORE INSERT ON lab_critical_attempts FOR EACH ROW EXECUTE FUNCTION lab_critical_attempt_same_person_stamp();
-- NOT VALID: until now only the service refused this, so an old row is not judged by a rule the database did not have. Every new call is checked.
ALTER TABLE lab_critical_attempts ADD CONSTRAINT lab_critical_attempts_two_people
 CHECK (reached_staff_id IS NULL OR reached_staff_id <> attempted_by OR same_person_call_allowed) NOT VALID;

CREATE FUNCTION lab_critical_ack_same_person_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN
  NEW.same_person_call_allowed := false;
 ELSIF OLD.status <> 'ACKNOWLEDGED' AND NEW.status = 'ACKNOWLEDGED' THEN
  NEW.same_person_call_allowed := coalesce(NEW.told_staff_id = NEW.recipient_id, false)
   AND EXISTS (SELECT 1 FROM lab_orders o WHERE o.tenant_id = NEW.tenant_id AND o.facility_id = NEW.facility_id AND o.order_id = NEW.order_id AND o.outside_doctor_name IS NOT NULL)
   AND NOT coalesce((SELECT s.paper_call_second_person FROM lab_settings_versions s
    WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id ORDER BY s.version DESC LIMIT 1), false);
 ELSE
  NEW.same_person_call_allowed := OLD.same_person_call_allowed;
 END IF;
 RETURN NEW;
END
$stamp$;
REVOKE ALL ON FUNCTION lab_critical_ack_same_person_stamp() FROM PUBLIC;
CREATE TRIGGER lab_critical_ack_same_person_stamp BEFORE INSERT OR UPDATE ON lab_critical_notifications FOR EACH ROW EXECUTE FUNCTION lab_critical_ack_same_person_stamp();
-- The V1167 check, except that the two people may be one person where the stamp says so.
ALTER TABLE lab_critical_notifications DROP CONSTRAINT lab_critical_notifications_channel_check;
ALTER TABLE lab_critical_notifications ADD CONSTRAINT lab_critical_notifications_channel_check CHECK (
 (ack_channel IS NULL OR status = 'ACKNOWLEDGED')
 AND (ack_channel IS NOT DISTINCT FROM 'PHONE_READ_BACK') = (told_staff_id IS NOT NULL)
 AND (told_staff_id IS NULL OR told_staff_id <> acknowledged_by OR same_person_call_allowed));
COMMIT;
