-- Optional. Apply AFTER m07_nutrition_delivery.sql and clinical V450/R450 and V1320, as the schema/table owner. Same restricted medicuria_nutrition_delivery role and
-- the same per-facility binding as the allergy delivery: no new login, no wider reach. It can read the context events of its bound facility and keep its
-- own receipts; it cannot change an event, the shared outbox, or any clinical table.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='medicuria_nutrition_delivery' AND NOT rolcanlogin AND NOT rolinherit
  AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)) THEN
  RAISE EXCEPTION 'restricted delivery group required';
 END IF;
END $guard$;
GRANT SELECT ON m07_nutrition_delivery.context_receipts TO medicuria_nutrition_delivery;
GRANT INSERT(tenant_id,facility_id,event_id,patient_id,context_version),
 UPDATE(attempts,next_attempt_at,last_error,completed_at,disposition)
 ON m07_nutrition_delivery.context_receipts TO medicuria_nutrition_delivery;
GRANT SELECT(tenant_id,facility_id,event_id,patient_id,context_version,patient_label,ward_code,bed_code,admitted,occurred_at,ward_diet,ward_diet_at)
 ON public.m04_nutrition_context_events TO medicuria_nutrition_delivery;
DROP POLICY IF EXISTS nutrition_delivery_context ON public.m04_nutrition_context_events;
CREATE POLICY nutrition_delivery_context ON public.m04_nutrition_context_events FOR SELECT TO medicuria_nutrition_delivery
 USING(EXISTS(SELECT FROM m07_nutrition_delivery.bindings b WHERE b.database_login=session_user
  AND b.tenant_id=m04_nutrition_context_events.tenant_id AND b.facility_id=m04_nutrition_context_events.facility_id
  AND m04_nutrition_context_events.occurred_at>=b.authorized_from));
COMMIT;
