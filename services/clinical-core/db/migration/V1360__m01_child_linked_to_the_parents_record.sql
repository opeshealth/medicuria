-- MEDICURIA V1360 - M01 patient attributes: a patient's record names the record of a parent (REG-16), so brothers and sisters are found together.
-- Additive: the attribute kind PARENT and the column related_patient_id. It is an administrative link made at the desk between two records of this
-- hospital; it gives nobody a right to read, decide or sign for the patient (guardianship stays with the consent and its own gate).
-- Never edited: a wrong link is retired with its reason, like every other attribute. Existing rows are unchanged; R031 already covers the table.
-- Rollback (only when no PARENT row exists): drop the index, the two checks, the foreign key and the column, and restore the V489 kind list and the V031 guard.
ALTER TABLE patient_identity_attributes ADD COLUMN related_patient_id uuid;
ALTER TABLE patient_identity_attributes ADD CONSTRAINT patient_identity_attributes_related_fk
 FOREIGN KEY (tenant_id, related_patient_id) REFERENCES patient_master_index(tenant_id, patient_id);
ALTER TABLE patient_identity_attributes DROP CONSTRAINT patient_identity_attributes_attribute_kind_check;
ALTER TABLE patient_identity_attributes ADD CONSTRAINT patient_identity_attributes_attribute_kind_check
 CHECK (attribute_kind IN ('IDENTIFIER','CONTACT','ADDRESS','ALIAS','OCCUPATION','PARENT'));
ALTER TABLE patient_identity_attributes ADD CONSTRAINT patient_identity_attributes_parent_check
 CHECK ((attribute_kind = 'PARENT') = (related_patient_id IS NOT NULL) AND related_patient_id IS DISTINCT FROM patient_id);
CREATE UNIQUE INDEX patient_identity_attributes_parent_uq ON patient_identity_attributes(tenant_id, facility_id, related_patient_id, patient_id)
 WHERE status = 'ACTIVE' AND related_patient_id IS NOT NULL;
CREATE INDEX patient_identity_attributes_related_fk_idx ON patient_identity_attributes (tenant_id, related_patient_id) WHERE related_patient_id IS NOT NULL;
-- The related record is part of the content no update may change.
CREATE OR REPLACE FUNCTION m01_identity_attribute_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'patient attributes are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.tenant_id, NEW.facility_id, NEW.attribute_id, NEW.patient_id, NEW.attribute_kind, NEW.code, NEW.identifier_token, NEW.envelope_key_id, NEW.envelope, NEW.created_by, NEW.created_at, NEW.related_patient_id)
  IS DISTINCT FROM (OLD.tenant_id, OLD.facility_id, OLD.attribute_id, OLD.patient_id, OLD.attribute_kind, OLD.code, OLD.identifier_token, OLD.envelope_key_id, OLD.envelope, OLD.created_by, OLD.created_at, OLD.related_patient_id)
  THEN RAISE EXCEPTION 'patient attribute content is immutable' USING ERRCODE = '42501'; END IF;
 IF NOT (OLD.status = 'ACTIVE' AND NEW.status = 'RETIRED') THEN RAISE EXCEPTION 'illegal attribute transition' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $f$;
