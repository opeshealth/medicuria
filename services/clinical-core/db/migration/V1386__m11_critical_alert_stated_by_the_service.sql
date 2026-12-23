-- MEDICURIA V1386 - M11 laboratory: the version before V1246 keeps working on this database (23 December 2026). Additive; no row is changed.
-- Since V1246 a critical value has its alert from its entry. The service version before it writes the alert when the value is validated, and it runs on
-- this database while a release is being installed, or after a return to it. Both ways must work, and no critical value is ever validated without its alert.
-- 1. The service that alerts at the entry says so on the result (critical_alert_at_entry). For such a row nothing changes: without its alert it is
--    refused. A row that says nothing comes from the earlier version: it may be entered, and its alert is still required at the validation, as in V093.
-- 2. The earlier version writes an alert at the validation even when the value has one from its entry. The first alert stays, with its calls and its
--    acknowledgement, and the second is not stored. The doctor then receives a second message that opens the same list of critical results.
-- Every other second alert is refused by the unique key of V093, as before. No grant is needed: INSERT on lab_results is table-wide (R092).
-- Rollback: drop the trigger and function of point 2 and restore lab_results_critical_notified from V1246; keep the column.
BEGIN;
ALTER TABLE lab_results ADD COLUMN critical_alert_at_entry boolean
 CONSTRAINT lab_results_critical_alert_at_entry_check CHECK (critical_alert_at_entry);
COMMENT ON COLUMN lab_results.critical_alert_at_entry IS 'true = written by a service that alerts at the entry, so a critical value is refused without its alert; empty = written by the version before V1246, which alerts at the validation';

CREATE OR REPLACE FUNCTION lab_results_critical_notified() RETURNS trigger LANGUAGE plpgsql AS $chk$
BEGIN
 IF NEW.status = 'VERIFIED' AND NEW.interpretation IN ('CRITICAL_LOW','CRITICAL_HIGH') AND NOT EXISTS (
    SELECT 1 FROM lab_critical_notifications n WHERE n.tenant_id = NEW.tenant_id AND n.facility_id = NEW.facility_id AND n.result_id = NEW.result_id) THEN
  RAISE EXCEPTION 'a verified critical result must have its critical-result notification (H05)' USING ERRCODE = '23514';
 END IF;
 IF TG_OP = 'INSERT' AND NEW.critical_alert_at_entry AND NEW.interpretation IN ('CRITICAL_LOW','CRITICAL_HIGH') AND NOT EXISTS (
    SELECT 1 FROM lab_critical_notifications n WHERE n.tenant_id = NEW.tenant_id AND n.facility_id = NEW.facility_id AND n.result_id = NEW.result_id) THEN
  RAISE EXCEPTION 'an entered critical value must have its critical-result notification (H05)' USING ERRCODE = '23514';
 END IF;
 RETURN NULL;
END
$chk$;

CREATE FUNCTION lab_critical_first_alert_stays() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF EXISTS (SELECT 1 FROM lab_critical_notifications n WHERE n.tenant_id = NEW.tenant_id AND n.facility_id = NEW.facility_id AND n.result_id = NEW.result_id)
  AND EXISTS (SELECT 1 FROM lab_results r WHERE r.tenant_id = NEW.tenant_id AND r.facility_id = NEW.facility_id AND r.result_id = NEW.result_id
   AND r.status = 'VERIFIED' AND r.interpretation = NEW.interpretation) THEN
  RETURN NULL;
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION lab_critical_first_alert_stays() FROM PUBLIC;
CREATE TRIGGER lab_critical_first_alert_stays BEFORE INSERT ON lab_critical_notifications FOR EACH ROW
 WHEN (NEW.interpretation IN ('CRITICAL_LOW','CRITICAL_HIGH')) EXECUTE FUNCTION lab_critical_first_alert_stays();
COMMIT;
