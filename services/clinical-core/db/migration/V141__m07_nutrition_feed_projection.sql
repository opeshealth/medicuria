-- Recipient-specific projection, committed with the M07 list version and its shared outbox event.
BEGIN;
CREATE TABLE public.m07_nutrition_feed_events (
    tenant_id uuid NOT NULL,
    facility_id uuid NOT NULL,
    outbox_event_id uuid NOT NULL,
    patient_id uuid NOT NULL,
    list_version bigint NOT NULL CHECK (list_version > 0),
    projected_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
    projection jsonb NOT NULL,
    PRIMARY KEY (tenant_id, facility_id, outbox_event_id),
    UNIQUE (tenant_id, facility_id, patient_id, list_version),
    FOREIGN KEY (tenant_id, facility_id, outbox_event_id)
        REFERENCES public.clinical_outbox (tenant_id, facility_id, event_id),
    CHECK (COALESCE((
        jsonb_typeof(projection) = 'object' AND CASE projection->>'feedStatus'
        WHEN 'READY' THEN
            (projection - 'feedStatus' - 'feed') = '{}'::jsonb
            AND jsonb_typeof(projection->'feed') = 'object'
            AND (projection->'feed') ?& ARRAY['sourceEventId','sourceVersion','verifiedAt','allergenCodes']
            AND ((projection->'feed') - ARRAY['sourceEventId','sourceVersion','verifiedAt','allergenCodes','state']) = '{}'::jsonb
            AND jsonb_typeof(projection#>'{feed,sourceEventId}') = 'string'
            AND projection#>'{feed,sourceVersion}' = to_jsonb(list_version)
            AND jsonb_typeof(projection#>'{feed,verifiedAt}') = 'string'
            AND jsonb_typeof(projection#>'{feed,allergenCodes}') = 'array'
            AND (NOT ((projection->'feed') ? 'state') OR
                 (projection#>>'{feed,state}' = 'UNKNOWN' AND projection#>'{feed,allergenCodes}' = '[]'::jsonb))
        WHEN 'NOT_FEEDABLE' THEN
            (projection - 'feedStatus' - 'reason') = '{}'::jsonb
            AND projection->>'reason' IN ('NOT_ASSESSED','FEED_UNCONFIGURED','UNMAPPED_ENTRY',
                                          'REASSESSMENT_REQUIRED','INVALID_STATE','TOO_MANY_ENTRIES')
        ELSE false END
    ), false))
);
ALTER TABLE public.m07_nutrition_feed_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.m07_nutrition_feed_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.m07_nutrition_feed_events FROM PUBLIC;
CREATE FUNCTION public.m07_nutrition_projection_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'M07 nutrition projection is immutable' USING ERRCODE = '55000';
END;
$$;
CREATE TRIGGER m07_nutrition_feed_immutable BEFORE UPDATE OR DELETE ON public.m07_nutrition_feed_events
    FOR EACH ROW EXECUTE FUNCTION public.m07_nutrition_projection_immutable();
COMMIT;
