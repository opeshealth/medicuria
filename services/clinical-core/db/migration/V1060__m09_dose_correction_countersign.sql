-- MEDICURIA V1060 - M09 administration corrections waiting for a countersignature (drawing 21, Administration correction).
-- A correction recorded without a witness (the hospital's medication administration policy decides whether a witness is needed at the time,
-- correctionWitnessRequired; default on) is "pending countersign" until a different person countersigns it. The correction itself
-- (medication_dose_corrections, V070) never changes; the countersignature is a separate row, added once, never edited or deleted.
-- Rules that are never settings: the corrector never countersigns their own correction; a witnessed correction needs no countersignature.
CREATE TABLE medication_dose_correction_countersigns (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 countersign_id uuid NOT NULL,
 command_id uuid NOT NULL,
 correction_id uuid NOT NULL,
 dose_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 corrected_by uuid NOT NULL,
 countersigned_by uuid NOT NULL,
 countersigned_at timestamptz NOT NULL,
 note text CHECK (note IS NULL OR length(btrim(note)) BETWEEN 1 AND 512),
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 PRIMARY KEY (tenant_id, facility_id, countersign_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, correction_id),
 FOREIGN KEY (tenant_id, facility_id, correction_id) REFERENCES medication_dose_corrections(tenant_id, facility_id, correction_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK (countersigned_by <> corrected_by)
);
CREATE INDEX medication_dose_correction_countersigns_patient ON medication_dose_correction_countersigns (tenant_id, patient_id, countersigned_at);
-- The facility list of corrections still waiting: unwitnessed corrections, newest last.
CREATE INDEX IF NOT EXISTS medication_dose_corrections_unwitnessed ON medication_dose_corrections (tenant_id, facility_id, recorded_at) WHERE witness_id IS NULL;
ALTER TABLE medication_dose_correction_countersigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_dose_correction_countersigns FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_dose_correction_countersigns FROM PUBLIC;

-- The row must match the correction it countersigns (dose, patient, corrector), the correction must be unwitnessed, and the
-- countersigner must not be the corrector. Rows are add-only.
CREATE FUNCTION medication_dose_correction_countersigns_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE k record;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'correction countersignatures are add-only' USING ERRCODE = '23514'; END IF;
 SELECT dose_id, patient_id, actor_id, witness_id INTO k FROM medication_dose_corrections
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND correction_id = NEW.correction_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown correction' USING ERRCODE = '23503'; END IF;
 IF k.witness_id IS NOT NULL THEN RAISE EXCEPTION 'a witnessed correction needs no countersignature' USING ERRCODE = '23514'; END IF;
 IF k.dose_id <> NEW.dose_id OR k.patient_id <> NEW.patient_id OR k.actor_id <> NEW.corrected_by THEN
  RAISE EXCEPTION 'countersignature does not match its correction' USING ERRCODE = '23514';
 END IF;
 IF NEW.countersigned_by = k.actor_id THEN RAISE EXCEPTION 'nobody countersigns their own correction' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER medication_dose_correction_countersigns_guard BEFORE INSERT OR UPDATE OR DELETE ON medication_dose_correction_countersigns FOR EACH ROW EXECUTE FUNCTION medication_dose_correction_countersigns_guard();
CREATE TRIGGER medication_dose_correction_countersigns_no_truncate BEFORE TRUNCATE ON medication_dose_correction_countersigns FOR EACH STATEMENT EXECUTE FUNCTION medication_dose_correction_countersigns_guard();
REVOKE ALL ON FUNCTION medication_dose_correction_countersigns_guard() FROM PUBLIC;
