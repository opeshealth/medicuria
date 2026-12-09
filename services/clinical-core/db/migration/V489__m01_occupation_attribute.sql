-- MEDICURIA V489 - M01 patient attributes: occupation (profession) as a sealed attribute (owner flow 2026-12-09, step 5: the doctor sees the
-- patient's profession). Additive: the attribute-kind list gains OCCUPATION. Like ADDRESS and ALIAS it carries no governed code and no
-- identifier token; its value is sealed in the envelope before it reaches SQL, read only through the audited attribute read, and retired,
-- never edited. Existing rows and the other kinds are unchanged. No runtime grant changes: R031 already covers every attribute kind.
-- Rollback (only when no OCCUPATION row exists): restore the V031 check without 'OCCUPATION'.
ALTER TABLE patient_identity_attributes DROP CONSTRAINT patient_identity_attributes_attribute_kind_check;
ALTER TABLE patient_identity_attributes ADD CONSTRAINT patient_identity_attributes_attribute_kind_check
 CHECK (attribute_kind IN ('IDENTIFIER','CONTACT','ADDRESS','ALIAS','OCCUPATION'));
