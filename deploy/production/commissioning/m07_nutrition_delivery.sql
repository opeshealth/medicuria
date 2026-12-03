-- Optional. Apply to the clinical database after clinical V141, V142, R141 and R142, as the schema/table owner.
-- A DBA first creates medicuria_nutrition_delivery NOLOGIN, NOINHERIT, NO elevated attributes.
-- The per-facility NOINHERIT login has only that role WITH ADMIN FALSE, INHERIT FALSE, SET TRUE.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='medicuria_nutrition_delivery' AND NOT rolcanlogin AND NOT rolinherit
  AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)) THEN
  RAISE EXCEPTION 'restricted delivery group required';
 END IF;
 IF EXISTS(SELECT FROM pg_auth_members WHERE member='medicuria_nutrition_delivery'::regrole) THEN
  RAISE EXCEPTION 'delivery group must have no other memberships';
 END IF;
END $guard$;
GRANT USAGE ON SCHEMA public,m07_nutrition_delivery TO medicuria_nutrition_delivery;
GRANT SELECT ON m07_nutrition_delivery.bindings,m07_nutrition_delivery.receipts TO medicuria_nutrition_delivery;
GRANT INSERT(tenant_id,facility_id,source_event_id,patient_id,list_version),
 UPDATE(attempts,next_attempt_at,last_error,completed_at,disposition)
 ON m07_nutrition_delivery.receipts TO medicuria_nutrition_delivery;
GRANT SELECT(tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,created_at)
 ON public.clinical_outbox TO medicuria_nutrition_delivery;
GRANT SELECT(tenant_id,facility_id,outbox_event_id,patient_id,list_version,projection)
 ON public.m07_nutrition_feed_events TO medicuria_nutrition_delivery;
DROP POLICY IF EXISTS nutrition_delivery_events ON public.clinical_outbox;
CREATE POLICY nutrition_delivery_events ON public.clinical_outbox FOR SELECT TO medicuria_nutrition_delivery
 USING(aggregate_type='allergy_list' AND event_type='allergy.list_changed' AND EXISTS(
  SELECT FROM m07_nutrition_delivery.bindings b WHERE b.database_login=session_user
    AND b.tenant_id=clinical_outbox.tenant_id AND b.facility_id=clinical_outbox.facility_id
    AND clinical_outbox.created_at>=b.authorized_from));
DROP POLICY IF EXISTS nutrition_delivery_projection ON public.m07_nutrition_feed_events;
CREATE POLICY nutrition_delivery_projection ON public.m07_nutrition_feed_events FOR SELECT TO medicuria_nutrition_delivery
 USING(EXISTS(SELECT FROM m07_nutrition_delivery.bindings b WHERE b.database_login=session_user
  AND b.tenant_id=m07_nutrition_feed_events.tenant_id AND b.facility_id=m07_nutrition_feed_events.facility_id
  AND m07_nutrition_feed_events.projected_at>=b.authorized_from));
COMMIT;
