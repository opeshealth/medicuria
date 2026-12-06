-- MEDICURIA V450 - M04 to M26 patient context projection. Authority-free like V141: grants and policies are in db/runtime-authority/R450 and
-- deploy/production/commissioning/m04_nutrition_context_delivery.sql.
-- Every committed bed placement or end of stay appends one immutable context event in the SAME transaction as the occupancy change (a trigger on
-- bed_assignments, so no write path can forget it). The M26 delivery worker (separate restricted login) reads these events and keeps its own receipts;
-- it never mutates this table or the shared outbox. M26 requires ward and bed codes, so a discharge keeps the last location with admitted=false.
BEGIN;
CREATE TABLE public.m04_nutrition_context_events (
    tenant_id uuid NOT NULL,
    facility_id uuid NOT NULL,
    event_id uuid NOT NULL DEFAULT gen_random_uuid(),
    patient_id uuid NOT NULL,
    -- Strictly increasing source version M26 uses as identityVersion; a sequence value is never reused.
    context_version bigint GENERATED ALWAYS AS IDENTITY,
    reason text NOT NULL CHECK (reason IN ('BED_ASSIGNED','STAY_ENDED','BACKFILL')),
    assignment_id uuid NOT NULL,
    patient_label text NOT NULL CHECK (length(btrim(patient_label)) BETWEEN 1 AND 120),
    ward_code text NOT NULL CHECK (ward_code ~ '^[A-Z0-9_-]{1,32}$'),
    bed_code text NOT NULL CHECK (bed_code ~ '^[A-Z0-9_-]{1,32}$'),
    admitted boolean NOT NULL,
    occurred_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
    PRIMARY KEY (tenant_id, facility_id, event_id),
    UNIQUE (tenant_id, facility_id, patient_id, context_version),
    FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
    FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
    FOREIGN KEY (tenant_id, facility_id, assignment_id) REFERENCES bed_assignments(tenant_id, facility_id, assignment_id)
);
CREATE INDEX m04_nutrition_context_patient ON public.m04_nutrition_context_events(tenant_id, facility_id, patient_id, context_version DESC);
ALTER TABLE public.m04_nutrition_context_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.m04_nutrition_context_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.m04_nutrition_context_events FROM PUBLIC;

CREATE FUNCTION public.m04_nutrition_context_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'M04 nutrition context events are immutable' USING ERRCODE = '55000';
END;
$$;
CREATE TRIGGER m04_nutrition_context_events_immutable BEFORE UPDATE OR DELETE ON public.m04_nutrition_context_events
    FOR EACH ROW EXECUTE FUNCTION public.m04_nutrition_context_immutable();

-- Runs as the invoking (scoped, restricted) role: it can only see its own facility's rows, so an event is never written for another facility.
CREATE FUNCTION public.m04_nutrition_context_capture() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    v_reason text;
    v_admitted boolean;
    v_ward text;
    v_bed text;
    v_label text;
BEGIN
    IF TG_OP = 'INSERT' THEN
        v_reason := 'BED_ASSIGNED'; v_admitted := true;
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
    INSERT INTO public.m04_nutrition_context_events(tenant_id, facility_id, patient_id, reason, assignment_id, patient_label, ward_code, bed_code, admitted)
    VALUES (NEW.tenant_id, NEW.facility_id, NEW.patient_id, v_reason, NEW.assignment_id, v_label, v_ward, v_bed, v_admitted);
    RETURN NEW;
END;
$$;
CREATE TRIGGER m04_nutrition_context_capture AFTER INSERT OR UPDATE OF released_at ON public.bed_assignments
    FOR EACH ROW EXECUTE FUNCTION public.m04_nutrition_context_capture();

-- Consumer-specific receipts; the events above stay immutable. Same shape and guard as m07_nutrition_delivery.receipts (V142).
CREATE TABLE m07_nutrition_delivery.context_receipts (
    tenant_id uuid NOT NULL, facility_id uuid NOT NULL, event_id uuid NOT NULL,
    patient_id uuid NOT NULL, context_version bigint NOT NULL CHECK (context_version > 0),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0), next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    last_error text, completed_at timestamptz, disposition text CHECK (disposition IN ('DELIVERED','SUPERSEDED')),
    CHECK ((completed_at IS NULL) = (disposition IS NULL)),
    PRIMARY KEY (tenant_id, facility_id, event_id),
    FOREIGN KEY (tenant_id, facility_id, event_id) REFERENCES public.m04_nutrition_context_events(tenant_id, facility_id, event_id)
);
CREATE INDEX m04_context_due ON m07_nutrition_delivery.context_receipts(tenant_id, facility_id, next_attempt_at, event_id) WHERE completed_at IS NULL;
CREATE INDEX m04_context_patient ON m07_nutrition_delivery.context_receipts(tenant_id, facility_id, patient_id, context_version);
ALTER TABLE m07_nutrition_delivery.context_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE m07_nutrition_delivery.context_receipts FORCE ROW LEVEL SECURITY;
COMMIT;
