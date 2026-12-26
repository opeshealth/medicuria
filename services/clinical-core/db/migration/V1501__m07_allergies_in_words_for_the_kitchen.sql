-- MEDICURIA V1501 (M07 to M26, additive): a list the kitchen has no codes for may carry the words of the record (feed field allergyWords).
-- Until now the kitchen heard only "withdrawn": a patient with such an allergy got no diet and nobody there could read why. The words travel only with a
-- withdrawn list; nothing is assumed safe, and a person in the kitchen's service confirms the diet against them (nutrition-core V015).
-- Must run before the new clinical-core: without it an allergy with words could not be saved. The earlier service keeps working, it never writes the field.
-- Existing lists stay as they are; the words of a patient reach the kitchen with the next change or confirmation of the allergies. Needs V141.
BEGIN;
DO $$
DECLARE c text;
BEGIN
 -- The check of V141 has no name of its own, so it is found by what it checks. Exactly one, or nothing is changed.
 SELECT conname INTO STRICT c FROM pg_constraint WHERE conrelid = 'public.m07_nutrition_feed_events'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%feedStatus%';
 EXECUTE format('ALTER TABLE public.m07_nutrition_feed_events DROP CONSTRAINT %I', c);
END $$;
ALTER TABLE public.m07_nutrition_feed_events ADD CONSTRAINT m07_nutrition_feed_shape
 CHECK (COALESCE((
        jsonb_typeof(projection) = 'object' AND projection->>'feedStatus' = 'READY'
            AND (projection - 'feedStatus' - 'feed' - 'reason') = '{}'::jsonb
            AND jsonb_typeof(projection->'feed') = 'object'
            AND (projection->'feed') ?& ARRAY['sourceEventId','sourceVersion','verifiedAt','allergenCodes']
            AND ((projection->'feed') - ARRAY['sourceEventId','sourceVersion','verifiedAt','allergenCodes','state','allergyWords']) = '{}'::jsonb
            -- Words only with a withdrawn list: one to 64 entries of the record, as text.
            AND (NOT ((projection->'feed') ? 'allergyWords') OR (projection#>>'{feed,state}' = 'WITHDRAWN'
                AND CASE WHEN jsonb_typeof(projection#>'{feed,allergyWords}') = 'array' THEN jsonb_array_length(projection#>'{feed,allergyWords}') BETWEEN 1 AND 64
                     AND NOT jsonb_path_exists(projection#>'{feed,allergyWords}', '$[*] ? (@.type() != "string")') ELSE false END))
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
    ), false));
COMMIT;
