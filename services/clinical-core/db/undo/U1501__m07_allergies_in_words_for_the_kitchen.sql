-- MEDICURIA U1501 (clinical-core) - takes V1501 back: the check of V141 again. Run by a person, never by the migrator, and only after the earlier
-- clinical-core runs again. Lists already sent with words stay (append-only), so the check holds for new rows only.
BEGIN;
DO $$
DECLARE c text;
BEGIN
 -- The check of V141 has no name of its own, so it is found by what it checks. Exactly one, or nothing is changed.
 SELECT conname INTO STRICT c FROM pg_constraint WHERE conrelid = 'public.m07_nutrition_feed_events'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%feedStatus%';
 EXECUTE format('ALTER TABLE public.m07_nutrition_feed_events DROP CONSTRAINT %I', c);
END $$;
ALTER TABLE public.m07_nutrition_feed_events ADD CONSTRAINT m07_nutrition_feed_events_check
 CHECK (COALESCE((
        jsonb_typeof(projection) = 'object' AND projection->>'feedStatus' = 'READY'
            AND (projection - 'feedStatus' - 'feed' - 'reason') = '{}'::jsonb
            AND jsonb_typeof(projection->'feed') = 'object'
            AND (projection->'feed') ?& ARRAY['sourceEventId','sourceVersion','verifiedAt','allergenCodes']
            AND ((projection->'feed') - ARRAY['sourceEventId','sourceVersion','verifiedAt','allergenCodes','state']) = '{}'::jsonb
            AND jsonb_typeof(projection#>'{feed,sourceEventId}') = 'string'
            AND projection#>'{feed,sourceVersion}' = to_jsonb(list_version)
            AND jsonb_typeof(projection#>'{feed,verifiedAt}') = 'string'
            AND jsonb_typeof(projection#>'{feed,allergenCodes}') = 'array'
            AND CASE
                WHEN NOT ((projection->'feed') ? 'state') THEN NOT (projection ? 'reason')
                WHEN projection#>>'{feed,state}' = 'UNKNOWN' THEN
                    NOT (projection ? 'reason') AND projection#>'{feed,allergenCodes}' = '[]'::jsonb
                WHEN projection#>>'{feed,state}' = 'WITHDRAWN' THEN
                    projection#>'{feed,allergenCodes}' = '[]'::jsonb
                    AND projection->>'reason' IN ('FEED_UNCONFIGURED','UNMAPPED_ENTRY','REASSESSMENT_REQUIRED','TOO_MANY_ENTRIES')
                ELSE false END
    ), false)) NOT VALID;
COMMIT;
