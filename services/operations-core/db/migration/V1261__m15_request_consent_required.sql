-- MEDICURIA V1261: transfusion consent before a blood request is a facility setting (M15 blood_request_consent_required, default 1).
-- The setting applied is stamped on the request; the database refuses a request without recorded consent while it was required.
-- Existing rows are stamped false (the rule did not apply when they were written).
BEGIN;
ALTER TABLE medicuria_operations.blood_requests ADD COLUMN consent_required boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_operations.blood_requests ADD CONSTRAINT blood_request_consent_when_required CHECK (consent_recorded OR NOT consent_required);
-- The stamp is written once at request time and never changed (the V600 guard does not list the new column).
CREATE FUNCTION medicuria_operations.blood_request_consent_stamp_fixed() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF NEW.consent_required IS DISTINCT FROM OLD.consent_required THEN RAISE EXCEPTION 'blood_request_immutable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER blood_request_consent_stamp_fixed BEFORE UPDATE ON medicuria_operations.blood_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_request_consent_stamp_fixed();
REVOKE ALL ON FUNCTION medicuria_operations.blood_request_consent_stamp_fixed() FROM PUBLIC;
COMMIT;
