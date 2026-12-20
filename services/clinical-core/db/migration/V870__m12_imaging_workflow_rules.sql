-- MEDICURIA V870 - M12 imaging workflow rules (drawing 8-imaging.html, Settings > Workflow rules).
-- The four drawn rules become columns of the append-only imaging_settings versions (V509), so each change is a new audited version.
-- Defaults are the facility catalogue (registers/facility-settings.d/imaging-workflow.json):
--   risky_screening_second_person   true  (four-eyes review of a high-risk contrast/MRI screening)
--   only_ordering_doctor_acknowledges false (an escalated verifier may acknowledge a critical finding, ACR practice)
--   payment_before_scan             false (shortest path; never applies to an emergency)
--   sonographer_preliminary_reports true  (SCoR/BMUS: sonographer reports, a radiologist verifies)
-- A row written before V870 takes the defaults. The database reads the same values through the functions below.
ALTER TABLE imaging_settings
 ADD COLUMN risky_screening_second_person boolean NOT NULL DEFAULT true,
 ADD COLUMN only_ordering_doctor_acknowledges boolean NOT NULL DEFAULT false,
 ADD COLUMN payment_before_scan boolean NOT NULL DEFAULT false,
 ADD COLUMN sonographer_preliminary_reports boolean NOT NULL DEFAULT true;

CREATE FUNCTION imaging_only_ordering_doctor_acknowledges(p_tenant uuid, p_facility uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT s.only_ordering_doctor_acknowledges FROM imaging_settings s WHERE s.tenant_id = p_tenant AND s.facility_id = p_facility ORDER BY s.version DESC LIMIT 1), false)
$f$;
CREATE FUNCTION imaging_payment_before_scan(p_tenant uuid, p_facility uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT s.payment_before_scan FROM imaging_settings s WHERE s.tenant_id = p_tenant AND s.facility_id = p_facility ORDER BY s.version DESC LIMIT 1), false)
$f$;
REVOKE ALL ON FUNCTION imaging_only_ordering_doctor_acknowledges(uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION imaging_payment_before_scan(uuid,uuid) FROM PUBLIC;

-- Database side of "only the ordering doctor may acknowledge": when the setting is on, an acknowledged alert must be acknowledged by
-- its recipient (the ordering doctor). The Java service refuses first; this guard stops any other path.
CREATE FUNCTION imaging_critical_ack_rule_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF NEW.status = 'ACKNOWLEDGED' AND OLD.status = 'OPEN' AND NEW.acknowledged_by IS DISTINCT FROM NEW.recipient_id
    AND imaging_only_ordering_doctor_acknowledges(NEW.tenant_id, NEW.facility_id) THEN
  RAISE EXCEPTION 'only the ordering doctor may acknowledge (facility setting)' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER imaging_critical_ack_rule_guard BEFORE UPDATE ON imaging_critical_alerts FOR EACH ROW EXECUTE FUNCTION imaging_critical_ack_rule_guard();
REVOKE ALL ON FUNCTION imaging_critical_ack_rule_guard() FROM PUBLIC;
