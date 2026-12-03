-- Medicuria V147 - the M30 content version each M08 assessment, M09 dose check and M09 dose record used (architecture v2.1; hazard H04). [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- Holds references only: no drug, dose, limit or rule is stored here. Append-only, so an M30 withdrawal or rollback never rewrites what an earlier decision relied on. Additive; authority-free (see R147).
CREATE TABLE medication_content_pins (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 decision_kind text NOT NULL CHECK (decision_kind IN ('SAFETY_ASSESSMENT','DOSE_CHECK','DOSE_RECORD')),
 decision_id uuid NOT NULL,
 subject_type text NOT NULL CHECK (subject_type IN ('RULE_PACKAGE','FORMULARY')),
 subject_key text NOT NULL CHECK (subject_key ~ '^[A-Za-z0-9._\-]{1,64}$'),
 subject_id uuid NOT NULL,
 subject_version integer NOT NULL CHECK (subject_version >= 1),
 activation_id uuid NOT NULL,
 previous_activation_id uuid,
 definition_hash text CHECK (definition_hash IS NULL OR definition_hash ~ '^[0-9a-f]{64}$'),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 PRIMARY KEY (tenant_id, decision_kind, decision_id, subject_type),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 CHECK ((subject_type = 'RULE_PACKAGE') = (definition_hash IS NOT NULL)),
 CHECK (previous_activation_id IS DISTINCT FROM activation_id)
);
CREATE INDEX medication_content_pins_subject ON medication_content_pins (tenant_id, facility_id, subject_type, subject_id, recorded_at);
ALTER TABLE medication_content_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_content_pins FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_content_pins FROM PUBLIC;
CREATE TRIGGER medication_content_pins_append_only BEFORE UPDATE OR DELETE ON medication_content_pins FOR EACH ROW EXECUTE FUNCTION medication_append_only();

-- A pin belongs to a decision of the same tenant and facility, recorded by the same actor. It cannot be attached to somebody else's decision afterwards.
CREATE FUNCTION medication_content_pin_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE ok boolean;
BEGIN
 CASE NEW.decision_kind
  WHEN 'SAFETY_ASSESSMENT' THEN
   ok := EXISTS (SELECT 1 FROM medication_safety_assessments d WHERE d.tenant_id = NEW.tenant_id AND d.facility_id = NEW.facility_id AND d.assessment_id = NEW.decision_id AND d.recorded_by = NEW.recorded_by AND d.recorded_at = NEW.recorded_at);
  WHEN 'DOSE_CHECK' THEN
   ok := EXISTS (SELECT 1 FROM medication_dose_checks d WHERE d.tenant_id = NEW.tenant_id AND d.facility_id = NEW.facility_id AND d.check_id = NEW.decision_id AND d.checked_by = NEW.recorded_by AND d.checked_at = NEW.recorded_at);
  ELSE
   ok := EXISTS (SELECT 1 FROM medication_dose_records d WHERE d.tenant_id = NEW.tenant_id AND d.facility_id = NEW.facility_id AND d.dose_id = NEW.decision_id AND d.actor_id = NEW.recorded_by AND d.recorded_at = NEW.recorded_at);
 END CASE;
 IF NOT ok THEN
  RAISE EXCEPTION 'a content pin is written with the decision it belongs to' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER medication_content_pin_guard BEFORE INSERT ON medication_content_pins FOR EACH ROW EXECUTE FUNCTION medication_content_pin_guard();

-- V145 (M39 cell write fence) may or may not be present. When it is, this later table must be covered by it.
DO $fence$
BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END
$fence$;
