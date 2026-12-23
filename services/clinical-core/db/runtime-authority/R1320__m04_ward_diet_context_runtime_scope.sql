-- MEDICURIA R1320 (runtime-authority overlay) - the ward's words for the diet on the M04 to M26 context events. Apply after V1320 and R450.
-- The clinical runtime writes the two new columns through the triggers of V1320 and still cannot read or change an event. Where the nutrition delivery
-- is commissioned, its login may read them too (the same grant is in deploy/production/commissioning/m04_nutrition_context_delivery.sql).
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1320';
 END IF;
END $guard$;
GRANT INSERT (ward_diet,ward_diet_at) ON public.m04_nutrition_context_events TO medicuria_clinical_runtime;
DO $delivery$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_nutrition_delivery') THEN
  GRANT SELECT (ward_diet,ward_diet_at) ON public.m04_nutrition_context_events TO medicuria_nutrition_delivery;
 END IF;
END $delivery$;
COMMIT;
