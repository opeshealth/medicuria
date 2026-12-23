-- MEDICURIA V1320 (M04 to M26, additive): the diet a ward writes on the stay (V820) reaches the kitchen.
-- The patient context events of V450 already carry name, ward and bed to the nutrition service. They now also carry the ward's words for the diet and
-- when they were written. A changed diet appends its own event (WARD_DIET) in the transaction that saves it; a bed move repeats the words of the stay;
-- the end of a stay carries none. The kitchen shows the words as a ward request: only a diet order decides what a patient is served.
-- The previous version keeps running: it reads and writes neither column. Grants: runtime-authority R1320 and m04_nutrition_context_delivery.sql.
BEGIN;
ALTER TABLE public.m04_nutrition_context_events
 ADD COLUMN ward_diet text CHECK (ward_diet IS NULL OR length(btrim(ward_diet)) BETWEEN 1 AND 200),
 ADD COLUMN ward_diet_at timestamptz,
 ADD CONSTRAINT m04_nutrition_context_ward_diet_dated CHECK ((ward_diet IS NULL) = (ward_diet_at IS NULL) AND (admitted OR ward_diet IS NULL));
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'public.m04_nutrition_context_events'::regclass AND contype = 'c'
  AND position('BACKFILL' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE public.m04_nutrition_context_events DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE public.m04_nutrition_context_events ADD CONSTRAINT m04_nutrition_context_events_reason_check
 CHECK (reason IN ('BED_ASSIGNED','STAY_ENDED','BACKFILL','WARD_DIET'));

-- Same function as V450, plus the ward's words of the stay. Runs as the invoking (scoped, restricted) role.
CREATE OR REPLACE FUNCTION public.m04_nutrition_context_capture() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    v_reason text;
    v_admitted boolean;
    v_ward text;
    v_bed text;
    v_label text;
    v_diet text;
    v_diet_at timestamptz;
BEGIN
    IF TG_OP = 'INSERT' THEN
        v_reason := 'BED_ASSIGNED'; v_admitted := true;
        SELECT NULLIF(btrim(s.diet), ''), s.recorded_at INTO v_diet, v_diet_at FROM adt_stay_details s
         WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id AND s.encounter_id = NEW.encounter_id AND s.patient_id = NEW.patient_id
         ORDER BY s.revision DESC LIMIT 1;
        IF v_diet IS NULL THEN v_diet_at := NULL; END IF;
    ELSIF OLD.released_at IS NULL AND NEW.released_at IS NOT NULL THEN
        -- A move releases the old stay and places the new one in the same transaction: only the placement is projected.
        IF NEW.release_reason IN ('TRANSFERRED','BED_CHANGE') THEN RETURN NEW; END IF;
        v_reason := 'STAY_ENDED'; v_admitted := false;
    ELSE
        RETURN NEW;
    END IF;
    SELECT w.ward_code, b.bed_code INTO v_ward, v_bed
      FROM ward_beds b JOIN ward_units w ON w.tenant_id = b.tenant_id AND w.facility_id = b.facility_id AND w.ward_id = b.ward_id
     WHERE b.tenant_id = NEW.tenant_id AND b.facility_id = NEW.facility_id AND b.bed_id = NEW.bed_id;
    SELECT left(btrim(d.legal_name), 120) INTO v_label
      FROM patient_registration_demographics d WHERE d.tenant_id = NEW.tenant_id AND d.patient_id = NEW.patient_id
     ORDER BY d.recorded_at DESC LIMIT 1;
    IF v_label IS NULL OR v_label = '' THEN v_label := 'Patient ' || left(NEW.patient_id::text, 8); END IF;
    INSERT INTO public.m04_nutrition_context_events(tenant_id, facility_id, patient_id, reason, assignment_id, patient_label, ward_code, bed_code, admitted, ward_diet, ward_diet_at)
    VALUES (NEW.tenant_id, NEW.facility_id, NEW.patient_id, v_reason, NEW.assignment_id, v_label, v_ward, v_bed, v_admitted, v_diet, v_diet_at);
    RETURN NEW;
END;
$$;

-- A new revision of the stay details whose diet differs from the one before. A patient without a bed is projected with the bed, later.
CREATE FUNCTION public.m04_nutrition_ward_diet_capture() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    v_before text;
    v_diet text := NULLIF(btrim(NEW.diet), '');
    v_label text;
BEGIN
    SELECT NULLIF(btrim(s.diet), '') INTO v_before FROM adt_stay_details s
     WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id AND s.encounter_id = NEW.encounter_id AND s.revision < NEW.revision
     ORDER BY s.revision DESC LIMIT 1;
    IF v_diet IS NOT DISTINCT FROM v_before THEN RETURN NULL; END IF;
    SELECT left(btrim(d.legal_name), 120) INTO v_label
      FROM patient_registration_demographics d WHERE d.tenant_id = NEW.tenant_id AND d.patient_id = NEW.patient_id
     ORDER BY d.recorded_at DESC LIMIT 1;
    IF v_label IS NULL OR v_label = '' THEN v_label := 'Patient ' || left(NEW.patient_id::text, 8); END IF;
    INSERT INTO public.m04_nutrition_context_events(tenant_id, facility_id, patient_id, reason, assignment_id, patient_label, ward_code, bed_code, admitted, ward_diet, ward_diet_at)
    SELECT x.tenant_id, x.facility_id, x.patient_id, 'WARD_DIET', x.assignment_id, v_label, w.ward_code, b.bed_code, true, v_diet, CASE WHEN v_diet IS NULL THEN NULL ELSE NEW.recorded_at END
      FROM bed_assignments x
      JOIN ward_beds b ON b.tenant_id = x.tenant_id AND b.facility_id = x.facility_id AND b.bed_id = x.bed_id
      JOIN ward_units w ON w.tenant_id = b.tenant_id AND w.facility_id = b.facility_id AND w.ward_id = b.ward_id
     WHERE x.tenant_id = NEW.tenant_id AND x.facility_id = NEW.facility_id AND x.encounter_id = NEW.encounter_id AND x.patient_id = NEW.patient_id AND x.released_at IS NULL;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.m04_nutrition_ward_diet_capture() FROM PUBLIC;
CREATE TRIGGER m04_nutrition_ward_diet_capture AFTER INSERT ON adt_stay_details
 FOR EACH ROW EXECUTE FUNCTION public.m04_nutrition_ward_diet_capture();
COMMIT;
