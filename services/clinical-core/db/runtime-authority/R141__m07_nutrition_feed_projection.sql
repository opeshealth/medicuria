-- M07 can append its own scoped projection. Delivery privileges are commissioned separately.
BEGIN;
CREATE POLICY m07_nutrition_projection_insert ON public.m07_nutrition_feed_events
    FOR INSERT TO medicuria_clinical_runtime
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id',true),'')::uuid
                AND facility_id = NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT INSERT (tenant_id,facility_id,outbox_event_id,patient_id,list_version,projection)
    ON public.m07_nutrition_feed_events TO medicuria_clinical_runtime;
COMMIT;
