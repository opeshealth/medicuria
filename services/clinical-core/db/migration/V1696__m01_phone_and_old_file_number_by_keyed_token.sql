-- MEDICURIA V1696 - M01 registration: a phone number and the number of the hospital's earlier file are found by a keyed token (2 January 2027). Additive.
-- Until now the service opened the newest 20,000 phone numbers, or 50,000 file numbers, one by one at each search. In a hospital with more patients the
-- older ones were not found. search_token is HMAC-SHA-256 under the key of the registration service, over the last nine digits of a phone number or over
-- the letters and digits of the old file number. It is no value and no name, and cannot be made or read without the key. The service still opens the few
-- records the token finds and compares the whole number.
-- NULL: a row written by an earlier service version, or a value too short to have a token. Those rows are still opened one by one, as before.
-- The content of a row stays fixed: the guard below now covers the new column as well. No grant is needed: INSERT and SELECT are table-wide (R031).
-- Rollback: db/undo/U1696.
BEGIN;
ALTER TABLE patient_identity_attributes ADD COLUMN search_token bytea
 CONSTRAINT patient_identity_attributes_search_token_check CHECK (search_token IS NULL OR (octet_length(search_token) = 32 AND attribute_kind IN ('IDENTIFIER','CONTACT')));
COMMENT ON COLUMN patient_identity_attributes.search_token IS 'Keyed token of the last nine digits of a phone number or of the old file number, for search; NULL when the row was written before V1696 or the value is too short';
CREATE INDEX patient_identity_attributes_search ON patient_identity_attributes (tenant_id, facility_id, attribute_kind, search_token)
 WHERE status = 'ACTIVE' AND attribute_kind IN ('IDENTIFIER','CONTACT');
CREATE OR REPLACE FUNCTION m01_identity_attribute_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'patient attributes are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.tenant_id, NEW.facility_id, NEW.attribute_id, NEW.patient_id, NEW.attribute_kind, NEW.code, NEW.identifier_token, NEW.envelope_key_id, NEW.envelope, NEW.created_by, NEW.created_at, NEW.related_patient_id, NEW.search_token)
  IS DISTINCT FROM (OLD.tenant_id, OLD.facility_id, OLD.attribute_id, OLD.patient_id, OLD.attribute_kind, OLD.code, OLD.identifier_token, OLD.envelope_key_id, OLD.envelope, OLD.created_by, OLD.created_at, OLD.related_patient_id, OLD.search_token)
  THEN RAISE EXCEPTION 'patient attribute content is immutable' USING ERRCODE = '42501'; END IF;
 IF NOT (OLD.status = 'ACTIVE' AND NEW.status = 'RETIRED') THEN RAISE EXCEPTION 'illegal attribute transition' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $$;
COMMIT;
