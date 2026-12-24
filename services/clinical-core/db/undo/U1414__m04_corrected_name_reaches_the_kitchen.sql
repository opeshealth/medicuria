-- MEDICURIA U1414 - takes V1414 back. Run by a person, never by the migrator. Events already written are facts and stay: the earlier check returns for
-- new rows only (NOT VALID). Remove V1414 from medicuria_migrator.applied by hand, or it will not be applied again.
BEGIN;
DROP TRIGGER IF EXISTS m04_nutrition_name_capture ON patient_registration_demographics;
DROP FUNCTION IF EXISTS public.m04_nutrition_name_capture();
ALTER TABLE public.m04_nutrition_context_events DROP CONSTRAINT m04_nutrition_context_events_reason_check;
ALTER TABLE public.m04_nutrition_context_events ADD CONSTRAINT m04_nutrition_context_events_reason_check
 CHECK (reason IN ('BED_ASSIGNED','STAY_ENDED','BACKFILL','WARD_DIET')) NOT VALID;
COMMIT;
