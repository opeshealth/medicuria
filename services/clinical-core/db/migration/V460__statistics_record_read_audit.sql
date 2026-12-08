-- MEDICURIA V460 - hospital statistician: audit of every read of the patient records behind a figure
-- (GET /api/v1/clinical/statistics/{area}/records, capability statistics:detail). Authority-free like V454: the runtime policy and grant
-- are in db/runtime-authority/R460.
-- Why a new table: clinical-core has no general audit table. clinical_read_audit (V004) accepts only 'patient:read' for ONE patient and has
-- no runtime grant; the other audit tables belong to one module each (registration, search, consultation, nursing, laboratory) and none can
-- hold an area, an indicator, a period, a stated reason and a row count.
-- One row per request that reached the route with a verified identity, released or refused. It records WHO asked, WHAT figure, WHICH period,
-- WHY (the reason the caller typed) and HOW MANY rows left the service. It never holds a row that was released: no patient identifier, no
-- name, no record identifier.
-- Append-only: UPDATE and DELETE are refused by trigger, and R460 grants INSERT only.
-- Rollback while empty: DROP TABLE public.statistics_record_read_audit; DROP FUNCTION public.statistics_record_read_audit_guard();
-- Additive only. Synthetic-fixture tested only; no hospital acceptance is implied.
BEGIN;
CREATE TABLE public.statistics_record_read_audit (
    tenant_id uuid NOT NULL,
    facility_id uuid NOT NULL,
    audit_id uuid NOT NULL,
    -- The X-Request-ID the caller received, so a complaint can be matched to its audit row.
    request_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    occurred_at timestamptz NOT NULL,
    -- RELEASED: rows left the service. DENIED: the caller lacks statistics:detail. INVALID: a field was refused. NOT_AVAILABLE: unknown area,
    -- no row-level source, or a restricted source. FAILED: the read could not be completed and nothing was released.
    outcome text NOT NULL CHECK (outcome IN ('RELEASED','DENIED','INVALID','NOT_AVAILABLE','FAILED')),
    -- The stable code of the answer ('ok' for a release), never a database message.
    answer_code text NOT NULL CHECK (answer_code ~ '^[a-z][a-z_]{1,39}$'),
    -- What was asked. NULL when the caller did not send it or sent something that is not of the expected shape.
    area text CHECK (area IS NULL OR area ~ '^[a-z][a-z0-9_]{1,31}$'),
    indicator text CHECK (indicator IS NULL OR indicator ~ '^[a-z][a-z0-9_]{1,31}\.[a-z][a-z0-9_]{0,79}$'),
    -- The breakdown as a JSON object with sorted keys, for example {"ward":"MED"}; '{}' is the facility total.
    breakdown text CHECK (breakdown IS NULL OR length(breakdown) BETWEEN 2 AND 1200),
    period_from date,
    period_to date,
    zone text CHECK (zone IS NULL OR zone ~ '^[A-Za-z][A-Za-z0-9_+/-]{0,63}$'),
    reason text CHECK (reason IS NULL OR (length(reason) BETWEEN 1 AND 200 AND reason !~ '[[:cntrl:]<>]')),
    -- True when the request carried a cursor: a further page of a read that was already audited once.
    continued boolean NOT NULL DEFAULT false,
    -- Records behind the figure (the same number as the aggregate), and rows returned in this answer.
    total_rows bigint CHECK (total_rows IS NULL OR total_rows >= 0),
    row_count integer NOT NULL CHECK (row_count BETWEEN 0 AND 200),
    PRIMARY KEY (tenant_id, facility_id, audit_id),
    FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
    CHECK ((period_from IS NULL) = (period_to IS NULL)),
    CHECK (period_to IS NULL OR period_to >= period_from),
    CHECK (outcome <> 'RELEASED' OR (answer_code = 'ok' AND area IS NOT NULL AND indicator IS NOT NULL AND breakdown IS NOT NULL
        AND period_from IS NOT NULL AND zone IS NOT NULL AND reason IS NOT NULL AND length(btrim(reason)) >= 10 AND total_rows IS NOT NULL
        AND row_count <= total_rows)),
    CHECK (outcome = 'RELEASED' OR (answer_code <> 'ok' AND row_count = 0 AND total_rows IS NULL))
);
CREATE INDEX statistics_record_read_audit_time ON public.statistics_record_read_audit(tenant_id, facility_id, occurred_at DESC);
CREATE INDEX statistics_record_read_audit_actor ON public.statistics_record_read_audit(tenant_id, facility_id, actor_id, occurred_at DESC);
CREATE FUNCTION public.statistics_record_read_audit_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'statistics record read audit is append-only' USING ERRCODE = '23514';
END
$guard$;
CREATE TRIGGER statistics_record_read_audit_guard BEFORE UPDATE OR DELETE ON public.statistics_record_read_audit
 FOR EACH ROW EXECUTE FUNCTION public.statistics_record_read_audit_guard();
ALTER TABLE public.statistics_record_read_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.statistics_record_read_audit FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.statistics_record_read_audit FROM PUBLIC;
COMMIT;
