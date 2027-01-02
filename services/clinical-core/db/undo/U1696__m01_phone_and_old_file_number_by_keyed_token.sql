-- MEDICURIA U1696 - takes V1696 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again (it does not know the column).
-- Nothing of the patient is lost: the token is worked out from the sealed value. The earlier service then opens the numbers one by one again.
-- The migrator's list (medicuria_migrator.applied) still names V1696 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
CREATE OR REPLACE FUNCTION m01_identity_attribute_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'patient attributes are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.tenant_id, NEW.facility_id, NEW.attribute_id, NEW.patient_id, NEW.attribute_kind, NEW.code, NEW.identifier_token, NEW.envelope_key_id, NEW.envelope, NEW.created_by, NEW.created_at, NEW.related_patient_id)
  IS DISTINCT FROM (OLD.tenant_id, OLD.facility_id, OLD.attribute_id, OLD.patient_id, OLD.attribute_kind, OLD.code, OLD.identifier_token, OLD.envelope_key_id, OLD.envelope, OLD.created_by, OLD.created_at, OLD.related_patient_id)
  THEN RAISE EXCEPTION 'patient attribute content is immutable' USING ERRCODE = '42501'; END IF;
 IF NOT (OLD.status = 'ACTIVE' AND NEW.status = 'RETIRED') THEN RAISE EXCEPTION 'illegal attribute transition' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $$;
DROP INDEX patient_identity_attributes_search;
ALTER TABLE patient_identity_attributes DROP COLUMN search_token;
COMMIT;
