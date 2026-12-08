-- MEDICURIA V454 - M04 bed service history for the hospital statistician (available bed-days). Authority-free like V024 and V450: the
-- runtime policies and grants are in db/runtime-authority/R454.
-- ward_beds.status is the CURRENT status only, so "how many beds were in service on each day of last month" could not be answered. This
-- append-only table keeps one row per change: the bed is in the stated status from effective_from until the next row of the same bed.
-- It is fed by a trigger on ward_beds, in the SAME transaction as the change, so no write path can forget it and no Java code changes.
-- Available bed-days of a ward in a period = sum over its beds of the time spent IN_SERVICE inside the period, in days.
-- Additive only. No patient data. Synthetic-fixture tested only; no hospital acceptance is implied.
BEGIN;
CREATE TABLE public.ward_bed_service_history (
    tenant_id uuid NOT NULL,
    facility_id uuid NOT NULL,
    -- Insertion order; breaks ties between two rows of one bed with the same effective_from.
    history_id bigint GENERATED ALWAYS AS IDENTITY,
    bed_id uuid NOT NULL,
    ward_id uuid NOT NULL,
    status text NOT NULL CHECK (status IN ('IN_SERVICE','OUT_OF_SERVICE')),
    effective_from timestamptz NOT NULL,
    -- BACKFILL rows were written by this migration, not observed: see the backfill below.
    source text NOT NULL DEFAULT 'TRIGGER' CHECK (source IN ('TRIGGER','BACKFILL')),
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (tenant_id, facility_id, history_id),
    FOREIGN KEY (tenant_id, facility_id, bed_id) REFERENCES ward_beds(tenant_id, facility_id, bed_id),
    FOREIGN KEY (tenant_id, facility_id, ward_id) REFERENCES ward_units(tenant_id, facility_id, ward_id)
);
CREATE INDEX ward_bed_service_history_bed ON public.ward_bed_service_history(tenant_id, facility_id, bed_id, effective_from, history_id);
REVOKE ALL ON public.ward_bed_service_history FROM PUBLIC;

-- One-time backfill: one row per existing bed, taking its CURRENT status as effective from the bed's created_at.
-- ASSUMPTION: the history before this migration is not recorded anywhere reliable, so it is assumed constant. A bed that was out of
-- service for part of the time before V454 is counted with today's status for that whole time. Rows are marked source='BACKFILL' so the
-- statistics can say when a period reaches back before real history began.
-- row_security=off makes this statement FAIL instead of silently copying nothing when the role applying the migration is subject to row
-- security on ward_beds (V024 forces it, also on the owner). Apply as a superuser or BYPASSRLS DBA, like the other M04 backfills.
SET LOCAL row_security = off;
INSERT INTO public.ward_bed_service_history(tenant_id, facility_id, bed_id, ward_id, status, effective_from, source)
SELECT b.tenant_id, b.facility_id, b.bed_id, b.ward_id, b.status, b.created_at, 'BACKFILL' FROM public.ward_beds b;
SET LOCAL row_security = on;

ALTER TABLE public.ward_bed_service_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ward_bed_service_history FORCE ROW LEVEL SECURITY;

CREATE FUNCTION public.ward_bed_service_history_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'bed service history is append-only' USING ERRCODE = '55000';
END;
$$;
CREATE TRIGGER ward_bed_service_history_immutable BEFORE UPDATE OR DELETE ON public.ward_bed_service_history
    FOR EACH ROW EXECUTE FUNCTION public.ward_bed_service_history_immutable();

-- Runs as the invoking (scoped, restricted) role, like V450's capture: R454 lets the runtime role insert only for its own tenant and
-- facility, so a history row is never written for another facility. BedOccupancyJdbc sets status on every revision bump, so the function
-- itself ignores updates that change neither the status nor the ward.
-- A new bed is in its status from its created_at (the same clock the backfill uses); a later change takes effect when it is made.
CREATE FUNCTION public.ward_bed_service_history_capture() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.status = OLD.status AND NEW.ward_id = OLD.ward_id THEN RETURN NEW; END IF;
    INSERT INTO public.ward_bed_service_history(tenant_id, facility_id, bed_id, ward_id, status, effective_from)
    VALUES (NEW.tenant_id, NEW.facility_id, NEW.bed_id, NEW.ward_id, NEW.status,
            CASE WHEN TG_OP = 'INSERT' THEN NEW.created_at ELSE clock_timestamp() END);
    RETURN NEW;
END;
$$;
CREATE TRIGGER ward_bed_service_history_capture AFTER INSERT OR UPDATE OF status, ward_id ON public.ward_beds
    FOR EACH ROW EXECUTE FUNCTION public.ward_bed_service_history_capture();
COMMIT;
