-- MEDICURIA V1414 (M01 to M04 to M26, additive): a corrected name reaches the kitchen at once.
-- The context events of V450 and V1320 are written on a bed or diet change only, so meal trays kept the old name until the patient moved. A changed name
-- now appends its own event (NAME_CHANGED), in the transaction that corrects it, for each bed the patient is in. It repeats the ward's words for the
-- diet, because the kitchen replaces everything it holds about the patient with the newest event.
-- The previous version keeps running. No new grant: the clinical runtime already writes these columns and reads these tables (R450, R1320).
BEGIN;
ALTER TABLE public.m04_nutrition_context_events DROP CONSTRAINT m04_nutrition_context_events_reason_check;
ALTER TABLE public.m04_nutrition_context_events ADD CONSTRAINT m04_nutrition_context_events_reason_check
 CHECK (reason IN ('BED_ASSIGNED','STAY_ENDED','BACKFILL','WARD_DIET','NAME_CHANGED'));

-- Runs as the invoking (scoped, restricted) role, like the two functions beside it.
CREATE FUNCTION public.m04_nutrition_name_capture() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    v_label text := left(btrim(NEW.legal_name), 120);
BEGIN
    IF v_label IS NULL OR v_label = '' OR v_label IS NOT DISTINCT FROM left(btrim(OLD.legal_name), 120) THEN RETURN NULL; END IF;
    INSERT INTO public.m04_nutrition_context_events(tenant_id, facility_id, patient_id, reason, assignment_id, patient_label, ward_code, bed_code, admitted, ward_diet, ward_diet_at)
    SELECT x.tenant_id, x.facility_id, x.patient_id, 'NAME_CHANGED', x.assignment_id, v_label, w.ward_code, b.bed_code, true,
           NULLIF(btrim(s.diet), ''), CASE WHEN NULLIF(btrim(s.diet), '') IS NULL THEN NULL ELSE s.recorded_at END
      FROM bed_assignments x
      JOIN ward_beds b ON b.tenant_id = x.tenant_id AND b.facility_id = x.facility_id AND b.bed_id = x.bed_id
      JOIN ward_units w ON w.tenant_id = b.tenant_id AND w.facility_id = b.facility_id AND w.ward_id = b.ward_id
      LEFT JOIN LATERAL (SELECT d.diet, d.recorded_at FROM adt_stay_details d
         WHERE d.tenant_id = x.tenant_id AND d.facility_id = x.facility_id AND d.encounter_id = x.encounter_id AND d.patient_id = x.patient_id
         ORDER BY d.revision DESC LIMIT 1) s ON true
     WHERE x.tenant_id = NEW.tenant_id AND x.patient_id = NEW.patient_id AND x.released_at IS NULL;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.m04_nutrition_name_capture() FROM PUBLIC;
CREATE TRIGGER m04_nutrition_name_capture AFTER UPDATE OF legal_name ON patient_registration_demographics
 FOR EACH ROW EXECUTE FUNCTION public.m04_nutrition_name_capture();
COMMIT;
