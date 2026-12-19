-- MEDICURIA V871 - M12: the V870 workflow rules enforced by the database as well as the Java service.
-- 1. "A risky screening is reviewed by someone other than the requester" (default on): the V101 screening-review guard keeps every
--    other check and refuses the requester as reviewer only while the facility setting is on (an administrator's audited choice).
-- 2. "Payment before the scan (never for emergencies)" (default off): when on, an arrival of a non-STAT order needs the cashier
--    receipt reference recorded at check-in (payment_receipt_ref). Imaging never takes money; reception copies the receipt number.
-- 3. "Sonographer writes preliminary echography reports" is a capability rule (the database does not hold capabilities): Java only.
CREATE FUNCTION imaging_risky_screening_second_person(p_tenant uuid, p_facility uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT s.risky_screening_second_person FROM imaging_settings s WHERE s.tenant_id = p_tenant AND s.facility_id = p_facility ORDER BY s.version DESC LIMIT 1), true)
$f$;
REVOKE ALL ON FUNCTION imaging_risky_screening_second_person(uuid,uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION imaging_screening_reviews_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE r imaging_requests%ROWTYPE;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'screening reviews are append-only' USING ERRCODE = '23514'; END IF;
 SELECT * INTO r FROM imaging_requests WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND request_id = NEW.request_id;
 IF NOT FOUND OR r.screening_state <> 'PENDING_REVIEW' OR r.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'only a pending screening of a live request is reviewed' USING ERRCODE = '23514'; END IF;
 IF NEW.reviewer_id = r.requester_id AND imaging_risky_screening_second_person(NEW.tenant_id, NEW.facility_id) THEN
  RAISE EXCEPTION 'separation of duties: the screening reviewer must differ from the requester' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;

ALTER TABLE imaging_requests ADD COLUMN payment_receipt_ref text CHECK (payment_receipt_ref IS NULL OR payment_receipt_ref ~ '^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,63}$');
CREATE FUNCTION imaging_payment_before_scan_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF OLD.arrived_at IS NULL AND NEW.arrived_at IS NOT NULL AND NEW.priority <> 'STAT' AND NEW.payment_receipt_ref IS NULL
    AND imaging_payment_before_scan(NEW.tenant_id, NEW.facility_id) THEN
  RAISE EXCEPTION 'payment before the scan: record the cashier receipt (facility setting)' USING ERRCODE = '23514';
 END IF;
 IF OLD.payment_receipt_ref IS NOT NULL AND NEW.payment_receipt_ref IS DISTINCT FROM OLD.payment_receipt_ref THEN
  RAISE EXCEPTION 'a recorded receipt reference is never changed' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER imaging_payment_before_scan_guard BEFORE UPDATE ON imaging_requests FOR EACH ROW EXECUTE FUNCTION imaging_payment_before_scan_guard();
REVOKE ALL ON FUNCTION imaging_payment_before_scan_guard() FROM PUBLIC;
